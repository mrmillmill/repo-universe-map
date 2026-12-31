/* Repo map pipeline: text -> TF-IDF vectors -> cosine similarity -> kNN graph -> type clusters -> hybrid search.
   Pure functions, no DOM. Loaded as a classic script in the page and with require() in Node tests.
   The vectorizer is lexical (TF-IDF plus a small related-term table). Swap vectorize() for a
   sentence-embedding model when a backend or model host is available; everything downstream is unchanged. */
(function (root) {
  'use strict';

  var STOP = ('a an and are as at be by for from has have i in into is it its my now of on or that the this to ' +
    'use uses using with your you all no not can will than then so easy available contains').split(' ');
  var STOPSET = {}; STOP.forEach(function (w) { STOPSET[w] = 1; });

  // Variant spellings and inflections mapped to one canonical term.
  var CANON = {
    apis: 'api', simulators: 'simulator', simulation: 'simulator', simulations: 'simulator', simulate: 'simulator',
    sim: 'simulator', guass: 'gauss', maths: 'math', mathematics: 'math', website: 'web', site: 'web', sites: 'web',
    portal: 'web', webpage: 'web', medications: 'medication', medicine: 'medication', medicines: 'medication',
    meds: 'medication', prescriptions: 'prescription', memories: 'memory', tests: 'test', testing: 'test',
    coding: 'code', circuits: 'circuit', drones: 'drone', iphone: 'ios', apps: 'app', application: 'app',
    applications: 'app', tutorials: 'tutorial', blocks: 'block', repos: 'repository', repo: 'repository',
    repositories: 'repository', crazy: 'crazyflie', fly: 'crazyflie', flie: 'crazyflie', js: 'javascript',
    learn: 'learning', teaching: 'learning', education: 'learning', educational: 'learning', course: 'learning',
    training: 'learning', electronics: 'circuit', electrical: 'circuit', crypto: 'blockchain', llm: 'chatgpt',
    gpt: 'chatgpt', openai: 'chatgpt', ai: 'chatgpt', health: 'medication', pharmacy: 'medication',
    backend: 'api', endpoint: 'api', endpoints: 'api', rest: 'api', server: 'api', frontend: 'web',
    quadcopter: 'drone', uav: 'drone', robotics: 'robot', resume: 'cv', algebra: 'math', calculus: 'precalculus'
  };

  // Related terms: a term also contributes its broader concept at reduced weight.
  var RELATED = {
    precalculus: ['math'], gauss: ['math'], swift: ['ios'], ios: ['mobile'], mobile: ['app'],
    simulator: ['interactive', 'learning'], tutorial: ['learning'], html: ['web'], medrx: ['medication'],
    prescription: ['medication'], crazyflie: ['drone'], drone: ['robot'], chatgpt: ['api'], circuit: ['simulator']
  };
  var RELATED_WEIGHT = 0.5;

  function tokenize(text) {
    var raw = String(text || '').toLowerCase().split(/[^a-z0-9]+/);
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var t = raw[i];
      if (!t || t.length < 2 && t !== 'c') continue;
      if (STOPSET[t]) continue;
      out.push(CANON[t] || t);
    }
    return out;
  }

  // Weighted term counts for one repo record. Name words count most, then description, then README.
  function termWeights(fields) {
    var w = {};
    function add(tokens, weight) {
      tokens.forEach(function (t) {
        w[t] = (w[t] || 0) + weight;
        (RELATED[t] || []).forEach(function (r) { w[r] = (w[r] || 0) + weight * RELATED_WEIGHT; });
      });
    }
    add(tokenize(fields.words), 3);
    add(tokenize(fields.description), 2);
    add(tokenize(fields.readme), 1);
    var c = fields.classification;
    if (c) {                       // uniform classification: what the repository is for outweighs what it is written in
      add(tokenize(c.domain), 3); add(tokenize(c.purpose), 2); add(tokenize(c.kind), 1.5);
    } else if (fields.language) add(tokenize(fields.language), 0.75);
    return w;
  }

  function buildIndex(repos) {
    var N = repos.length, docs = [], df = {};
    repos.forEach(function (r) {
      var w = termWeights(r);
      docs.push(w);
      Object.keys(w).forEach(function (t) { df[t] = (df[t] || 0) + 1; });
    });
    var idf = {};
    Object.keys(df).forEach(function (t) { idf[t] = Math.log((N + 1) / (df[t] + 1)) + 1; });
    var vectors = docs.map(function (w) { return normalize(weigh(w, idf)); });
    var lengths = docs.map(function (w) { var s = 0; for (var t in w) s += w[t]; return s; });
    var avgLen = lengths.reduce(function (a, b) { return a + b; }, 0) / Math.max(1, N);
    return { N: N, docs: docs, df: df, idf: idf, vectors: vectors, lengths: lengths, avgLen: avgLen };
  }

  function weigh(w, idf) {
    var v = {};
    for (var t in w) if (idf[t]) v[t] = (1 + Math.log(w[t])) * idf[t];
    return v;
  }
  function normalize(v) {
    var s = 0, t; for (t in v) s += v[t] * v[t];
    s = Math.sqrt(s) || 1;
    var o = {}; for (t in v) o[t] = v[t] / s;
    return o;
  }
  function cosine(a, b) {
    var s = 0; for (var t in a) if (b[t]) s += a[t] * b[t];
    return s;
  }

  // The terms two vectors have in common, ordered by their contribution to the cosine similarity.
  function sharedTerms(a, b, n) {
    var out = [];
    for (var t in a) if (b[t]) out.push([t, a[t] * b[t]]);
    out.sort(function (x, y) { return y[1] - x[1]; });
    return out.slice(0, n || 3).map(function (x) { return x[0]; });
  }

  // k-nearest-neighbour graph: each node proposes its k most similar nodes; edges below minSim are dropped.
  // opts.sim (optional): a precomputed similarity matrix, e.g. from dense embeddings. Default: TF-IDF cosine.
  function buildGraph(index, opts) {
    var k = opts.k, minSim = opts.minSim, N = index.N, sim = opts.sim, i, j;
    if (!sim) {
      sim = [];
      for (i = 0; i < N; i++) { sim.push(new Array(N).fill(0)); }
      for (i = 0; i < N; i++) for (j = i + 1; j < N; j++) {
        sim[i][j] = sim[j][i] = cosine(index.vectors[i], index.vectors[j]);
      }
    }
    var seen = {}, links = [];
    for (i = 0; i < N; i++) {
      var order = [];
      for (j = 0; j < N; j++) if (j !== i && sim[i][j] >= minSim) order.push(j);
      order.sort(function (a, b) { return sim[i][b] - sim[i][a] || a - b; });
      order.slice(0, k).forEach(function (n) {
        var a = Math.min(i, n), b = Math.max(i, n), key = a + '-' + b;
        if (!seen[key]) { seen[key] = 1; links.push({ source: a, target: b, weight: sim[a][b], sim: sim[a][b] }); }
      });
    }
    links.sort(function (x, y) { return y.weight - x.weight; });
    return { sim: sim, links: links };
  }

  // ---------- dense embeddings (sentence-embedding model) ----------
  // The text given to the embedding model for one repository. Shared by the browser and scripts/embed.mjs.
  // With a classification, the text is its uniform fields: every repository is described in the same shape, so the
  // model compares purpose and domain. The programming language is left out on purpose: shared technology is a
  // structural relationship, not a similarity of meaning. Without a classification, the raw fields are used.
  function embedText(r) {
    var c = r.classification, parts;
    if (c) parts = [r.words || r.name, c.purpose, 'Domain: ' + c.domain, 'Kind: ' + c.kind, r.description];
    else parts = [r.words || r.name, r.description, r.readme, r.language ? 'Language: ' + r.language + '.' : ''];
    return parts.filter(Boolean).join('. ').replace(/\.\./g, '.').replace(/\s+/g, ' ').trim();
  }
  // Short stable hash of a string (FNV-1a, 32-bit), used to detect that a stored vector is out of date.
  function hashText(t) {
    var h = 0x811c9dc5;
    for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16);
  }
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  // Cosine similarity matrix for unit-length dense vectors. Negative values are treated as "unrelated" (0).
  function denseSim(vectors) {
    var N = vectors.length, sim = [], i, j;
    for (i = 0; i < N; i++) sim.push(new Array(N).fill(0));
    for (i = 0; i < N; i++) for (j = i + 1; j < N; j++) sim[i][j] = sim[j][i] = Math.max(0, dot(vectors[i], vectors[j]));
    return sim;
  }
  // Dense similarities sit on a different scale from TF-IDF ones (unrelated texts still score well above zero),
  // so thresholds are set relative to the distribution: mean + z standard deviations of all pairwise values.
  // The z values reproduce where the tuned TF-IDF thresholds (0.12, 0.16, 0.07) sit in the TF-IDF distribution.
  var Z = { link: 0.69, type: 1.06, area: 0.22 };
  function relativeThresholds(sim, z) {
    var v = [], i, j; z = z || Z;
    for (i = 0; i < sim.length; i++) for (j = i + 1; j < sim.length; j++) v.push(sim[i][j]);
    var mean = v.reduce(function (a, b) { return a + b; }, 0) / Math.max(1, v.length);
    var sd = Math.sqrt(v.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / Math.max(1, v.length));
    return { mean: mean, sd: sd, minSim: mean + z.link * sd, cutoff: mean + z.type * sd, areaCutoff: mean + z.area * sd };
  }
  // Rank repositories against a query vector. Keeps results that are clearly above the unrelated baseline.
  function denseSearch(queryVec, vectors, limit) {
    var scored = vectors.map(function (v, i) { return { index: i, s: dot(queryVec, v) }; }).sort(function (a, b) { return b.s - a.s || a.index - b.index; });
    var all = scored.map(function (x) { return x.s; }), mean = all.reduce(function (a, b) { return a + b; }, 0) / Math.max(1, all.length);
    var sd = Math.sqrt(all.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / Math.max(1, all.length));
    var floor = Math.max(0.18, mean + 0.75 * sd);
    return scored.filter(function (x) { return x.s >= floor; }).slice(0, limit || 5)
      .map(function (x) { return { index: x.index, why: 'similar in meaning (' + x.s.toFixed(2) + ')', score: x.s }; });
  }

  // Agglomerative clustering, average linkage, stops when the best merge falls below cutoff.
  function cluster(sim, cutoff) {
    var groups = sim.map(function (_, i) { return [i]; });
    function avg(a, b) {
      var s = 0; a.forEach(function (x) { b.forEach(function (y) { s += sim[x][y]; }); });
      return s / (a.length * b.length);
    }
    for (;;) {
      var best = -1, bi = -1, bj = -1;
      for (var i = 0; i < groups.length; i++) for (var j = i + 1; j < groups.length; j++) {
        var s = avg(groups[i], groups[j]);
        if (s > best) { best = s; bi = i; bj = j; }
      }
      if (best < cutoff || bi < 0) break;
      groups[bi] = groups[bi].concat(groups[bj]);
      groups.splice(bj, 1);
    }
    return groups;
  }

  // Name each multi-member group by its highest mean-weight shared terms. Singletons form one "Unclustered" type.
  function labelTypes(groups, index) {
    var multi = groups.filter(function (g) { return g.length > 1; })
      .sort(function (a, b) { return b.length - a.length || a[0] - b[0]; });
    var singles = groups.filter(function (g) { return g.length === 1; }).map(function (g) { return g[0]; });
    var types = multi.map(function (g) {
      var score = {};
      g.forEach(function (i) {
        var v = index.vectors[i];
        for (var t in v) { score[t] = score[t] || { sum: 0, n: 0 }; score[t].sum += v[t]; score[t].n++; }
      });
      var terms = Object.keys(score).filter(function (t) { return score[t].n >= Math.min(2, g.length); })
        .sort(function (a, b) { return score[b].n - score[a].n || score[b].sum - score[a].sum; });
      return { members: g, terms: terms.slice(0, 2), label: terms.slice(0, 2).join(' + ') || 'group' };
    });
    if (singles.length) types.push({ members: singles, terms: [], label: 'Unclustered', unclustered: true });
    return types;
  }

  // Hybrid search: vector cosine rank and BM25 keyword rank fused with reciprocal rank fusion.
  // extra (optional): a third ranked list from a meaning-based ranker, [{index, why}], best first. It counts double.
  function search(query, index, limit, extra) {
    var qw = {}, tokens = tokenize(query);
    tokens.forEach(function (t) {
      qw[t] = (qw[t] || 0) + 1;
      (RELATED[t] || []).forEach(function (r) { qw[r] = (qw[r] || 0) + RELATED_WEIGHT; });
    });
    var qv = normalize(weigh(qw, index.idf));
    var vec = [], bm = [], k1 = 1.2, b = 0.75, i;
    for (i = 0; i < index.N; i++) {
      var c = cosine(qv, index.vectors[i]);
      if (c > 0) vec.push({ i: i, s: c });
      var s = 0, d = index.docs[i];
      tokens.forEach(function (t) {
        if (!d[t]) return;
        var idf = Math.log(1 + (index.N - index.df[t] + 0.5) / (index.df[t] + 0.5));
        s += idf * (d[t] * (k1 + 1)) / (d[t] + k1 * (1 - b + b * index.lengths[i] / index.avgLen));
      });
      if (s > 0) bm.push({ i: i, s: s });
    }
    var by = function (x, y) { return y.s - x.s || x.i - y.i; };
    vec.sort(by); bm.sort(by);
    var K = 60, fused = {}, cos = {};
    vec.forEach(function (r, rank) { fused[r.i] = (fused[r.i] || 0) + 1 / (K + rank + 1); cos[r.i] = r.s; });
    bm.forEach(function (r, rank) { fused[r.i] = (fused[r.i] || 0) + 1 / (K + rank + 1); });
    var why = {};
    (extra || []).forEach(function (r, rank) { fused[r.index] = (fused[r.index] || 0) + 2 / (K + rank + 1); why[r.index] = r.why || 'related in meaning'; });
    return Object.keys(fused).map(function (key) {
      return { index: +key, score: fused[key], cosine: cos[key] || 0, terms: sharedTerms(qv, index.vectors[+key], 3), why: why[key] || '' };
    }).sort(function (x, y) { return y.score - x.score || y.cosine - x.cosine || x.index - y.index; })
      .slice(0, limit || 5);
  }


  // Deterministic 3D force-directed layout inside a sphere of radius R.
  // Springs pull linked nodes together (shorter and stiffer for higher weight), all nodes repel,
  // clustered nodes are drawn toward their type centroid, and every position is clamped inside the sphere.
  function layout(N, links, typeOf, clustered, R, seed) {
    var a = seed >>> 0;
    function rnd() { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
    var pos = [], i, j, k;
    for (i = 0; i < N; i++) {
      var u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = R * 0.5 * Math.cbrt(rnd()), q = Math.sqrt(1 - u * u);
      pos.push([r * q * Math.cos(th), r * u, r * q * Math.sin(th)]);
    }
    var spacing = 1.6 * R / Math.cbrt(Math.max(N, 2)), REP = 0.4 * spacing * spacing, STEPS = 600;
    for (var it = 0; it < STEPS; it++) {
      var alpha = 1 - it / STEPS, d = pos.map(function () { return [0, 0, 0]; });
      for (i = 0; i < N; i++) for (j = i + 1; j < N; j++) {
        var dx = pos[i][0] - pos[j][0], dy = pos[i][1] - pos[j][1], dz = pos[i][2] - pos[j][2];
        var dist = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), 1), f = REP / (dist * dist) / dist;
        d[i][0] += dx * f; d[i][1] += dy * f; d[i][2] += dz * f;
        d[j][0] -= dx * f; d[j][1] -= dy * f; d[j][2] -= dz * f;
      }
      links.forEach(function (l) {
        var s = l.source, t = l.target;
        var dx = pos[t][0] - pos[s][0], dy = pos[t][1] - pos[s][1], dz = pos[t][2] - pos[s][2];
        var dist = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), 1);
        var rest = spacing * (0.95 - 0.6 * l.weight), f = (dist - rest) * 0.03 * (0.4 + 2 * l.weight) / dist;
        d[s][0] += dx * f; d[s][1] += dy * f; d[s][2] += dz * f;
        d[t][0] -= dx * f; d[t][1] -= dy * f; d[t][2] -= dz * f;
      });
      var cen = {}, cnt = {};
      for (i = 0; i < N; i++) if (clustered[i]) {
        var ty = typeOf[i]; cen[ty] = cen[ty] || [0, 0, 0]; cnt[ty] = (cnt[ty] || 0) + 1;
        for (k = 0; k < 3; k++) cen[ty][k] += pos[i][k];
      }
      for (i = 0; i < N; i++) {
        if (clustered[i]) for (k = 0; k < 3; k++) d[i][k] += (cen[typeOf[i]][k] / cnt[typeOf[i]] - pos[i][k]) * 0.03;
        for (k = 0; k < 3; k++) d[i][k] -= pos[i][k] * 0.006;
        var len = Math.sqrt(d[i][0] * d[i][0] + d[i][1] * d[i][1] + d[i][2] * d[i][2]) || 1, max = 6 * alpha + 0.05;
        var sc = len > max ? max / len : 1;
        for (k = 0; k < 3; k++) pos[i][k] += d[i][k] * sc;
        var rr = Math.sqrt(pos[i][0] * pos[i][0] + pos[i][1] * pos[i][1] + pos[i][2] * pos[i][2]), lim = R * 0.9;
        if (rr > lim) for (k = 0; k < 3; k++) pos[i][k] *= lim / rr;
      }
    }
    return pos;
  }

  // Areas: a level above types. Items (each type, and each unclustered repository) are clustered again at a
  // looser cutoff, so related types and stray repositories fall into one named region of the sphere.
  function buildAreas(types, sim, index, strength, cutoff) {
    var items = [];
    types.forEach(function (t, ti) {
      if (t.unclustered) t.members.forEach(function (m) { items.push({ members: [m], type: ti }); });
      else items.push({ members: t.members.slice().sort(function (a, b) { return strength[b] - strength[a] || a - b; }), type: ti });
    });
    var groups = items.map(function (_, i) { return [i]; });
    function avg(a, b) {
      var s = 0, n = 0;
      a.forEach(function (x) { items[x].members.forEach(function (p) { b.forEach(function (y) { items[y].members.forEach(function (q) { s += sim[p][q]; n++; }); }); }); });
      return s / n;
    }
    for (;;) {
      var best = -1, bi = -1, bj = -1;
      for (var i = 0; i < groups.length; i++) for (var j = i + 1; j < groups.length; j++) { var v = avg(groups[i], groups[j]); if (v > best) { best = v; bi = i; bj = j; } }
      if (best < cutoff || bi < 0) break;
      groups[bi] = groups[bi].concat(groups[bj]); groups.splice(bj, 1);
    }
    // Single repositories that joined nothing share one "standalone" area.
    var loose = [], kept = [];
    groups.forEach(function (g) { if (g.length === 1 && items[g[0]].members.length === 1) loose.push(g[0]); else kept.push(g); });
    kept.sort(function (a, b) { return b.length - a.length || a[0] - b[0]; });
    var areas = kept.map(function (g) { return { items: g }; });
    if (loose.length) areas.push({ items: loose, loose: true });
    var areaOfItem = new Array(items.length);
    areas.forEach(function (a, ai) {
      a.members = []; a.items.forEach(function (it) { areaOfItem[it] = ai; a.members = a.members.concat(items[it].members); });
      var score = {};
      a.members.forEach(function (m) { var v = index.vectors[m]; for (var t in v) { score[t] = score[t] || { sum: 0, n: 0 }; score[t].sum += v[t]; score[t].n++; } });
      a.terms = Object.keys(score).filter(function (t) { return score[t].n >= 2; })
        .sort(function (x, y) { return score[y].n - score[x].n || score[y].sum - score[x].sum; }).slice(0, 4);
    });
    return { items: items, areas: areas, areaOfItem: areaOfItem };
  }

  // Structured layout, built on how people perceive groups:
  //  - every area gets one evenly spaced direction on a sphere (Fibonacci lattice), with empty space between areas,
  //    and areas that share similarity links are given neighbouring directions (proximity);
  //  - inside an area, its types and stray repositories sit on a regular ring around the area's centre;
  //  - the repositories of a type form a regular polygon: pair, triangle, square, ... (symmetry),
  //    with at most six on a ring so a group can be counted at a glance.
  function ringPlace(m, spacing) {     // m points: one in the centre if alone, a ring up to six, then centre plus rings of six
    var out = [], k;
    if (m === 1) return [[0, 0]];
    if (m <= 6) {
      var rho = Math.max(spacing / 2, m * spacing / (2 * Math.PI));
      for (k = 0; k < m; k++) { var a = k * 2 * Math.PI / m; out.push([rho * Math.sin(a), rho * Math.cos(a)]); }
      return out;
    }
    out.push([0, 0]);
    for (var ring = 1; out.length < m; ring++) {
      var per = Math.min(ring * 6, m - out.length);
      for (k = 0; k < per; k++) { var b = k * 2 * Math.PI / per; out.push([ring * spacing * Math.sin(b), ring * spacing * Math.cos(b)]); }
    }
    return out;
  }
  // Radius of a type's shape such that neighbouring repositories are always STEP apart, whatever the group size:
  // a regular polygon with m vertices and side STEP has circumradius STEP / (2 sin(pi / m)).
  var STEP = 32;      // multiplied by `spread`; with spread 2 no two repositories of a type are closer than 64 units
  function polyRadius(m) { return m === 1 ? 0 : m <= 6 ? STEP / (2 * Math.sin(Math.PI / m)) : STEP * Math.ceil((Math.sqrt(12 * (m - 1) + 9) - 3) / 6); }
  // spread multiplies every distance inside an area (1 = original spacing, 2 = twice as far apart).
  // gap multiplies the distance between the types (and stray repositories) that share an area.
  function structuredLayout(N, links, items, areas, areaOfItem, R, spread, gap) {
    spread = spread || 1; gap = gap || 1;
    var owner = new Array(N), n = areas.length, i, j;
    items.forEach(function (it, k) { it.members.forEach(function (m) { owner[m] = areaOfItem[k]; }); });
    var aff = areas.map(function () { return new Array(n).fill(0); });
    links.forEach(function (l) { var a = owner[l.source], b = owner[l.target]; if (a !== b) { aff[a][b] += l.weight; aff[b][a] += l.weight; } });
    var slots = [], GA = Math.PI * (3 - Math.sqrt(5));
    for (i = 0; i < n; i++) { var y = n === 1 ? 0 : 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y); slots.push([r * Math.cos(i * GA), y, r * Math.sin(i * GA)]); }
    function ang(a, b) { return Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))); }
    var total = aff.map(function (row) { return row.reduce(function (x, y) { return x + y; }, 0); });
    var slotOf = new Array(n).fill(-1), used = new Array(n).fill(false), placed = [];
    for (var step = 0; step < n; step++) {
      var pick = -1, best = -1;
      for (i = 0; i < n; i++) if (slotOf[i] < 0) {
        var pull = 0; placed.forEach(function (p) { pull += aff[i][p]; });
        var score = pull * 1000 + total[i] * 10 + areas[i].members.length;
        if (score > best) { best = score; pick = i; }
      }
      var slot = -1, cost = Infinity;
      for (j = 0; j < n; j++) if (!used[j]) {
        var c = 0; placed.forEach(function (p) { c += aff[pick][p] * ang(slots[j], slots[slotOf[p]]); });
        if (c < cost - 1e-9) { cost = c; slot = j; }
      }
      slotOf[pick] = slot; used[slot] = true; placed.push(pick);
    }
    // Pass 1: lay every area out flat, in its own local coordinates, and measure it.
    function hash(n) { var x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); }
    var local = areas.map(function (area, ai) {
      var its = area.items.slice().sort(function (a, b) { return items[b].members.length - items[a].members.length || a - b; });
      var foot = 0; its.forEach(function (k) { foot = Math.max(foot, polyRadius(items[k].members.length) * spread + 10); });
      var centres = ringPlace(its.length, 2 * foot + 45 * gap);
      var ringR = 0; centres.forEach(function (c) { ringR = Math.max(ringR, Math.hypot(c[0], c[1])); });
      var deep = its.length > 1 ? Math.min(70, 0.6 * ringR + 14 * spread) : 0, shallow = 13 * spread, pts = [], radius = 0;
      its.forEach(function (k, idx) {
        var m = items[k].members.length, pr = polyRadius(m) * spread, shape;
        if (m === 1) shape = [[0, 0]];
        else if (m === 2) shape = [[0, pr], [0, -pr]];                       // pair: one above the other
        else if (m <= 6) shape = items[k].members.map(function (_, q) { var a = q * 2 * Math.PI / m; return [pr * Math.sin(a), pr * Math.cos(a)]; });
        else shape = ringPlace(m, STEP * spread);
        items[k].members.forEach(function (node, q) {
          var x = centres[idx][0] + shape[q][0], y = centres[idx][1] + shape[q][1];
          // Depth scatter: each group, and each repository in it, sits at its own distance from the sphere's centre,
          // so an area is a loose 3D cloud and never lines up on one flat plane. Deterministic: the same on every load.
          var z = deep * (hash(ai * 31 + idx * 7 + 1) - 0.5) + (m > 1 ? shallow * (hash(node * 17 + 5) - 0.5) : 0);
          pts.push({ node: node, x: x, y: y, z: z }); radius = Math.max(radius, Math.hypot(x, y));
        });
      });
      return { pts: pts, radius: radius };
    });
    // Pass 2: size the sphere so that no two areas touch. R is a minimum; the sphere grows when the data needs room.
    var S = R * 0.78;
    for (i = 0; i < n; i++) {
      S = Math.max(S, local[i].radius * 1.25);
      for (j = i + 1; j < n; j++) {
        var a = slots[slotOf[i]], b = slots[slotOf[j]], chord = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        S = Math.max(S, (local[i].radius + local[j].radius + 60) / chord);
      }
    }
    // Pass 3: wrap each flat area onto the sphere. Distance from the area's centre is kept as arc length
    // (azimuthal equidistant projection), so spacing is not squeezed toward the rim of a large area.
    var pos = new Array(N);
    areas.forEach(function (area, ai) {
      var d = slots[slotOf[ai]];
      var up = Math.abs(d[1]) > 0.97 ? [1, 0, 0] : [0, 1, 0], dot = up[0] * d[0] + up[1] * d[1] + up[2] * d[2];
      var u = [up[0] - dot * d[0], up[1] - dot * d[1], up[2] - dot * d[2]], ul = Math.hypot(u[0], u[1], u[2]);
      u = [u[0] / ul, u[1] / ul, u[2] / ul];
      var v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
      local[ai].pts.forEach(function (p) {
        var r = Math.hypot(p.x, p.y), th = r / S, c = Math.cos(th), sn = r ? Math.sin(th) / r : 0, rad = S + p.z;   // x along v, y along u (up)
        pos[p.node] = [rad * (c * d[0] + sn * (p.x * v[0] + p.y * u[0])), rad * (c * d[1] + sn * (p.x * v[1] + p.y * u[1])), rad * (c * d[2] + sn * (p.x * v[2] + p.y * u[2]))];
      });
    });
    pos.R = S / 0.78;
    return pos;
  }

  // ---------- knowledge graph: structural links ----------
  // Features of one repository from site/structure.json: the things two repositories can have in common structurally.
  // Documentation formats are not counted as shared technology.
  var GENERIC_FORMATS = ['Markdown', 'Plain text', 'HTML', 'CSS', 'Interface Builder'];
  // The kinds of structural comparison, in the order the page steps through them.
  var FACETS = [
    { id: 'language', label: 'Languages', one: 'a programming language' },
    { id: 'dependency', label: 'Dependencies', one: 'a dependency (a library the code installs)' },
    { id: 'service', label: 'Services', one: 'an external service the code calls' },
    { id: 'deploy', label: 'Deployment', one: 'a deployment target' },
    { id: 'reference', label: 'Named in files', one: '' }
  ];
  // facet (optional): keep only features of that kind.
  function structureFeatures(s, facet) {
    var f = [];
    if (!s) return f;
    // Markup and documentation formats are too common to mean anything: nearly every web project has HTML and CSS.
    if (!facet || facet === 'language') Object.keys(s.languages || {}).forEach(function (l) { if (GENERIC_FORMATS.indexOf(l) < 0) f.push(l); });
    if (!facet || facet === 'dependency') (s.dependencies || []).forEach(function (d) { f.push(d.replace(/^[a-z]+:/, '')); });
    if (!facet || facet === 'service') (s.services || []).forEach(function (h) { f.push(h); });
    if (!facet || facet === 'deploy') (s.deploy || []).forEach(function (d) { f.push(d); });
    return f;
  }
  // Structural links: two repositories are linked when they share technology (weighted so that rare shared items
  // count for more than common ones) or when one names the other in its files. Same shape as similarity links.
  // facet (optional): compare one kind of feature only. A single-kind view shows every pair that shares
  // something of that kind (no strongest-three limit), so the absence of a line means nothing is shared.
  function buildStructureLinks(repos, structure, opts, facet) {
    var N = repos.length, feats = repos.map(function (r) { return structureFeatures(structure[r.id], facet); }), df = {}, i, j;
    feats.forEach(function (f) { f.forEach(function (t) { df[t] = (df[t] || 0) + 1; }); });
    function idf(t) { return Math.log((N + 1) / (df[t] + 1)) + 1; }
    var norm = feats.map(function (f) { return Math.sqrt(f.reduce(function (s, t) { return s + idf(t) * idf(t); }, 0)); });
    var idOf = {}; repos.forEach(function (r, k) { idOf[r.id] = k; });
    var refs = {};
    if (!facet || facet === 'reference') repos.forEach(function (r, k) { ((structure[r.id] || {}).references || []).forEach(function (id) { if (idOf[id] !== undefined) refs[Math.min(k, idOf[id]) + '-' + Math.max(k, idOf[id])] = true; }); });
    var score = [], shared = {};
    for (i = 0; i < N; i++) score.push(new Array(N).fill(0));
    for (i = 0; i < N; i++) for (j = i + 1; j < N; j++) {
      var common = feats[i].filter(function (t) { return feats[j].indexOf(t) >= 0; });
      var s = norm[i] && norm[j] ? common.reduce(function (a, t) { return a + idf(t) * idf(t); }, 0) / (norm[i] * norm[j]) : 0;
      var isRef = !!refs[i + '-' + j]; if (isRef) s = Math.max(s, 0.8);
      score[i][j] = score[j][i] = s;
      shared[i + '-' + j] = { terms: common.sort(function (a, b) { return idf(b) - idf(a) || (a < b ? -1 : 1); }).slice(0, 3), reference: isRef };
    }
    var g = buildGraph({ N: N }, facet ? { k: N, minSim: 1e-9, sim: score } : { k: opts.k, minSim: opts.minStructure || 0.2, sim: score });
    g.links.forEach(function (l) { var x = shared[l.source + '-' + l.target]; l.shared = x.terms; l.reference = x.reference; });
    return applyHeat(g.links);
  }
  // Heat scale for structure links, weakest to strongest. Lightness rises at every stop, so the order still
  // reads without colour vision; line thickness carries the same value.
  var HEAT = ['#4B46C8', '#B13FB0', '#FF5E4D', '#FFB020', '#FFF3B0'];
  function heatColor(t) {
    t = Math.max(0, Math.min(1, t)) * (HEAT.length - 1);
    var i = Math.min(HEAT.length - 2, Math.floor(t)), f = t - i, c = '#';
    for (var k = 1; k < 7; k += 2) { var a = parseInt(HEAT[i].substr(k, 2), 16), b = parseInt(HEAT[i + 1].substr(k, 2), 16); c += ('0' + Math.round(a + (b - a) * f).toString(16)).slice(-2); }
    return c;
  }
  // Gives each link heat (0 to 1) relative to the weakest and strongest link in the same set, and its colour.
  function applyHeat(links) {
    var lo = Infinity, hi = -Infinity;
    links.forEach(function (l) { lo = Math.min(lo, l.sim); hi = Math.max(hi, l.sim); });
    links.forEach(function (l) { l.heat = hi - lo > 1e-9 ? (l.sim - lo) / (hi - lo) : 1; l.heatColor = heatColor(l.heat); });
    return links;
  }
  // Per-node neighbour lists and strengths for a set of links.
  function neighbourSets(N, links, sharedOf) {
    var nb = [], strength = new Array(N).fill(0), i;
    for (i = 0; i < N; i++) nb.push([]);
    links.forEach(function (l, li) {
      strength[l.source] += l.weight; strength[l.target] += l.weight;
      var sh = sharedOf(l);
      nb[l.source].push({ index: l.target, weight: l.weight, sim: l.sim, link: li, shared: sh, reference: !!l.reference });
      nb[l.target].push({ index: l.source, weight: l.weight, sim: l.sim, link: li, shared: sh, reference: !!l.reference });
    });
    nb.forEach(function (n) { n.sort(function (x, y) { return y.weight - x.weight; }); });
    return { neighbours: nb, strength: strength };
  }
  // Switches which relationship the map's links show: 'meaning' (similarity) or 'structure' (shared technology and
  // cross-references). Positions, sizes, types and areas do not change; links and neighbours do.
  function useLinks(model, mode) {
    // mode: 'meaning', 'structure' (all kinds combined) or 'structure:<facet id>' (one kind of comparison).
    var set = model.linkSets[mode] || model.linkSets.meaning, parts = (model.linkSets[mode] ? mode : 'meaning').split(':');
    model.linkMode = parts[0]; model.linkFacet = parts[1] || null;
    model.links = set.links;
    // Node size is left alone, so that switching changes the lines and nothing else.
    model.nodes.forEach(function (n, i) { n.neighbours = set.neighbours[i]; n.strength = set.strength[i]; });
    return model;
  }

  // Full model for the page: nodes with type, position and encodings; links; types.
  // opts.dense (optional): one unit-length embedding vector per repository, in the same order as repos.
  // With it, similarity, links, types and areas come from meaning; without it, from TF-IDF keywords.
  function buildModel(repos, opts) {
    var index = buildIndex(repos), th = null;
    if (opts.dense) {
      var dsim = denseSim(opts.dense); th = relativeThresholds(dsim, opts.z);
      opts = Object.assign({}, opts, { sim: dsim, minSim: th.minSim, cutoff: th.cutoff, areaCutoff: th.areaCutoff });
    }
    var g = buildGraph(index, opts);
    if (th) {   // rescale link weights to the range the drawing code expects; l.sim keeps the true cosine value
      var top = g.links.reduce(function (m, l) { return Math.max(m, l.sim); }, th.minSim + 1e-6);
      g.links.forEach(function (l) { l.weight = 0.12 + 0.6 * (l.sim - th.minSim) / (top - th.minSim); });
    }
    var types = labelTypes(cluster(g.sim, opts.cutoff), index);
    var N = repos.length, typeOf = new Array(N), clustered = new Array(N), i;
    types.forEach(function (t, ti) { t.members.forEach(function (m) { typeOf[m] = ti; clustered[m] = !t.unclustered; }); });
    var strength = new Array(N).fill(0);
    g.links.forEach(function (l) { strength[l.source] += l.weight; strength[l.target] += l.weight; });
    var built = buildAreas(types, g.sim, index, strength, opts.areaCutoff || 0.07);
    var pos = opts.layout === 'force' ? layout(N, g.links, typeOf, clustered, opts.R, opts.seed || 7)
      : structuredLayout(N, g.links, built.items, built.areas, built.areaOfItem, opts.R, opts.spread, opts.gap);
    if (pos.R) opts = Object.assign({}, opts, { R: pos.R });   // the layout may have enlarged the sphere
    strength.fill(0);
    var neighbours = repos.map(function () { return []; });
    g.links.forEach(function (l, li) {
      strength[l.source] += l.weight; strength[l.target] += l.weight;
      var shared = sharedTerms(index.vectors[l.source], index.vectors[l.target], 3);
      neighbours[l.source].push({ index: l.target, weight: l.weight, sim: l.sim, link: li, shared: shared });
      neighbours[l.target].push({ index: l.source, weight: l.weight, sim: l.sim, link: li, shared: shared });
    });
    neighbours.forEach(function (n) { n.sort(function (x, y) { return y.weight - x.weight; }); });
    var times = repos.map(function (r) { return Date.parse(r.updated); });
    var tMin = Math.min.apply(null, times), tMax = Math.max.apply(null, times), sMax = Math.max.apply(null, strength) || 1;
    var nodes = repos.map(function (r, i) {
      var p = pos[i], rad = Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
      return { index: i, repo: r, type: typeOf[i], pos: p, strength: strength[i], neighbours: neighbours[i],
        size: Math.sqrt(strength[i] / sMax), recency: tMax > tMin ? (times[i] - tMin) / (tMax - tMin) : 1,
        polar: { r: rad / opts.R, theta: rad ? Math.acos(p[1] / rad) * 180 / Math.PI : 0,
          phi: (Math.atan2(p[2], p[0]) * 180 / Math.PI + 360) % 360 } };
    });
    types.forEach(function (t) {
      var c = [0, 0, 0]; t.members.forEach(function (m) { for (var k = 0; k < 3; k++) c[k] += pos[m][k] / t.members.length; });
      var far = 0; t.members.forEach(function (m) {
        far = Math.max(far, Math.hypot(pos[m][0] - c[0], pos[m][1] - c[1], pos[m][2] - c[2])); });
      t.centroid = c; t.radius = far;
    });
    var areas = built.areas.map(function (a) {
      var c = [0, 0, 0]; a.members.forEach(function (m) { for (var k = 0; k < 3; k++) c[k] += pos[m][k] / a.members.length; });
      var far = 0; a.members.forEach(function (m) { far = Math.max(far, Math.hypot(pos[m][0] - c[0], pos[m][1] - c[1], pos[m][2] - c[2])); });
      a.members.forEach(function (m) { nodes[m].area = built.areas.indexOf(a); });
      return { members: a.members, terms: a.terms, loose: !!a.loose, centroid: c, radius: far + 14 };
    });
    var meaningSet = neighbourSets(N, g.links, function (l) { return sharedTerms(index.vectors[l.source], index.vectors[l.target], 3); });
    var linkSets = { meaning: { links: g.links, neighbours: meaningSet.neighbours, strength: meaningSet.strength } };
    if (opts.structure) {
      var sl = buildStructureLinks(repos, opts.structure, opts), st = neighbourSets(N, sl, function (l) { return l.shared; });
      linkSets.structure = { links: sl, neighbours: st.neighbours, strength: st.strength };
      FACETS.forEach(function (f) {
        var fl = buildStructureLinks(repos, opts.structure, opts, f.id), fs = neighbourSets(N, fl, function (l) { return l.shared; });
        linkSets['structure:' + f.id] = { links: fl, neighbours: fs.neighbours, strength: fs.strength };
      });
      nodes.forEach(function (n) { n.structure = opts.structure[n.repo.id] || null; });
    }
    return { index: index, nodes: nodes, links: g.links, types: types, areas: areas, R: opts.R, opts: opts,
      mode: th ? 'meaning' : 'keywords', minSim: opts.minSim, dense: opts.dense || null, linkSets: linkSets, linkMode: 'meaning', linkFacet: null, facets: FACETS, heatStops: HEAT };
  }

  var api = { heatColor: heatColor, applyHeat: applyHeat, structureFeatures: structureFeatures, buildStructureLinks: buildStructureLinks, useLinks: useLinks, embedText: embedText, hashText: hashText, denseSim: denseSim, relativeThresholds: relativeThresholds, denseSearch: denseSearch, layout: layout, structuredLayout: structuredLayout, buildAreas: buildAreas, buildModel: buildModel, sharedTerms: sharedTerms, tokenize: tokenize, termWeights: termWeights, buildIndex: buildIndex, cosine: cosine,
    buildGraph: buildGraph, cluster: cluster, labelTypes: labelTypes, search: search };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RepoPipeline = api;
})(typeof self !== 'undefined' ? self : this);
