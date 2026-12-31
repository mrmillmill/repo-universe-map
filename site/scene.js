/* Repo map scene: draws the model from pipeline.js with Three.js.
   Every visual channel maps to one data attribute:
   position = similarity layout, colour = type, node size = total link strength,
   node brightness = last update, link thickness = similarity, moving dots = links of the current focus. */
(function (root) {
  'use strict';

  // initial (optional): a camera state from cameraState(), so a rebuilt scene opens exactly where the old one was.
  function create(canvas, labelLayer, model, handlers, initial) {
    var THREE = root.THREE, R = model.R;
    var reduceMotion = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    var scene = new THREE.Scene();
    // Depth cue: objects behind the focus plane fade toward the background colour.
    scene.fog = new THREE.Fog(0x03050b, 1, 1000);
    var camera = new THREE.PerspectiveCamera(50, 1, 1, 4000);
    var HOME = { theta: 0.6, phi: 1.25, radius: R * 2.9 };
    var orbit = { theta: HOME.theta, phi: HOME.phi, radius: HOME.radius, target: new THREE.Vector3() };
    var goal = { theta: HOME.theta, phi: HOME.phi, radius: HOME.radius, target: new THREE.Vector3() };
    var autoRotate = !reduceMotion;
    if (initial) {
      orbit.theta = goal.theta = initial.theta; orbit.phi = goal.phi = initial.phi; orbit.radius = goal.radius = initial.radius;
      orbit.target.fromArray(initial.target); goal.target.fromArray(initial.target); autoRotate = !!initial.auto && !reduceMotion;
    }
    var UP = new THREE.Vector3(0, 1, 0);

    function v3(p) { return new THREE.Vector3(p[0], p[1], p[2]); }
    // A label is two stacked layers: sharp text, and a copy blurred once in the type colour.
    // Depth cross-fades between them with opacity only, which the browser animates without redrawing text.
    function makeLabel(cls, text, color) {
      var el = document.createElement('div'), sharp = document.createElement('span'), smear = document.createElement('span');
      el.className = cls; sharp.className = 'sharp'; smear.className = 'smear'; smear.style.color = color;
      sharp.textContent = smear.textContent = text; el.appendChild(sharp); el.appendChild(smear); labelLayer.appendChild(el);
      el._sharp = sharp; el._smear = smear; return el;
    }
    function setText(el, text) { if (el._sharp.textContent !== text) { el._sharp.textContent = el._smear.textContent = text; el._w = 0; } }
    function ramp(x, a, b) { return Math.max(0, Math.min(1, (x - a) / (b - a))); }
    function discTexture(draw) {
      var c = document.createElement('canvas'); c.width = c.height = 128;
      draw(c.getContext('2d')); return new THREE.CanvasTexture(c);
    }
    var glowTex = discTexture(function (g) {
      var grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.25, 'rgba(255,255,255,.55)');
      grad.addColorStop(0.6, 'rgba(255,255,255,.12)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    });
    var ringTex = discTexture(function (g) {
      g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 56, 0, Math.PI * 2); g.stroke();
    });

    // Boundary of the layout volume: three great circles of the sphere.
    var circle = [];
    for (var a = 0; a <= 96; a++) circle.push(new THREE.Vector3(Math.cos(a / 96 * Math.PI * 2) * R, 0, Math.sin(a / 96 * Math.PI * 2) * R));
    var circleGeo = new THREE.BufferGeometry().setFromPoints(circle);
    var boundMat = new THREE.LineBasicMaterial({ color: 0x8fb4ff, transparent: true, opacity: 0.13, depthWrite: false });
    [[0, 0, 0], [Math.PI / 2, 0, 0], [0, 0, Math.PI / 2]].forEach(function (rot) {
      var l = new THREE.Line(circleGeo, boundMat); l.rotation.set(rot[0], rot[1], rot[2]); scene.add(l);
    });

    // Background star field: a fixed, distant shell. It gives rotation a stable reference and fills the space around the sphere.
    var starMats = [];
    [[1900, 2.1, 0x9db4e6, 0.7], [240, 3.6, 0xc9d9ff, 0.9]].forEach(function (cfg, layer) {
      var sd = 12345 + layer * 777, arr = new Float32Array(cfg[0] * 3);
      function sr() { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; }
      for (var k = 0; k < cfg[0]; k++) {
        var u = sr() * 2 - 1, th = sr() * Math.PI * 2, q = Math.sqrt(1 - u * u), rr = R * (7 + 3 * sr());
        arr[k * 3] = rr * q * Math.cos(th); arr[k * 3 + 1] = rr * u; arr[k * 3 + 2] = rr * q * Math.sin(th);
      }
      var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      var mat = new THREE.PointsMaterial({ map: glowTex, color: cfg[2], size: cfg[1] * Math.min(root.devicePixelRatio || 1, 2), sizeAttenuation: false,
        transparent: true, opacity: cfg[3], depthWrite: false, fog: false });
      mat.userData = { base: cfg[3] }; starMats.push(mat); scene.add(new THREE.Points(geo, mat));
    });

    // Type hulls and labels.
    var hulls = model.types.map(function (t, ti) {
      if (t.unclustered) return null;
      // The type's cloud: fine particles filling its volume, denser toward the middle.
      var hs = (ti + 3) * 40503 >>> 0, hr = t.radius + 13, hn = Math.round(180 + hr * 4), hp = new Float32Array(hn * 3);
      function hrnd() { hs = (hs * 1664525 + 1013904223) >>> 0; return hs / 4294967296; }
      for (var hk = 0; hk < hn; hk++) {
        var hu = hrnd() * 2 - 1, hth = hrnd() * Math.PI * 2, hq = Math.sqrt(1 - hu * hu), hd = hr * Math.pow(hrnd(), 0.55);
        hp[hk * 3] = hd * hq * Math.cos(hth); hp[hk * 3 + 1] = hd * hu; hp[hk * 3 + 2] = hd * hq * Math.sin(hth);
      }
      var hgeo = new THREE.BufferGeometry(); hgeo.setAttribute('position', new THREE.BufferAttribute(hp, 3));
      var mesh = new THREE.Points(hgeo, new THREE.PointsMaterial({ map: glowTex, color: t.color, size: 1.5, sizeAttenuation: true,
        transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
      mesh.position.copy(v3(t.centroid)); scene.add(mesh);
      var el = makeLabel('tlabel', t.label, t.color); el._sharp.style.color = t.color;
      return { count: t.members.length, label: t.label, center: v3(t.centroid), radius: t.radius + 13, opGoal: 0.45, tl: 0, mesh: mesh, el: el, top: v3(t.centroid).add(new THREE.Vector3(0, t.radius + 15, 0)), type: ti };
    });

    // Nodes.
    var nodeGeo = new THREE.SphereGeometry(1, 48, 32);
    var nodes = model.nodes.map(function (n) {
      var color = new THREE.Color(model.types[n.type].color);
      var radius = 2.7 + 4.0 * n.size, bright = 1;
      var core = new THREE.Mesh(nodeGeo, new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(bright), transparent: true }));
      core.scale.setScalar(radius); core.position.copy(v3(n.pos)); core.userData.index = n.index;
      var glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: color, transparent: true,
        opacity: 0.2 + 0.7 * n.recency, blending: THREE.AdditiveBlending, depthWrite: false }));
      glow.scale.setScalar(radius * 6.5); glow.position.copy(core.position);
      scene.add(glow); scene.add(core);
      // Star dust: a cloud of small points around the node. More recently updated repositories carry more dust.
      var seed = (n.index + 1) * 2654435761 >>> 0;
      function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
      var count = Math.round(26 + 90 * n.recency), pts = new Float32Array(count * 3);
      for (var di = 0; di < count; di++) {
        var u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, q = Math.sqrt(1 - u * u);
        var rr = radius * (1.15 + 2.6 * Math.pow(rnd(), 1.8));   // dense near the surface, thinning outward
        pts[di * 3] = rr * q * Math.cos(th); pts[di * 3 + 1] = rr * u * 0.8; pts[di * 3 + 2] = rr * q * Math.sin(th);
      }
      var dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      var dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: glowTex, color: color, size: 1.2 + radius * 0.3, sizeAttenuation: true,
        transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      dust.position.copy(core.position); dust.rotation.set(rnd() * 3, rnd() * 3, 0); scene.add(dust);
      var el = makeLabel('nlabel', n.repo.name, model.types[n.type].color);
      return { dust: dust, spin: 0.03 + 0.04 * rnd(), core: core, glow: glow, el: el, radius: radius, baseGlow: 0.2 + 0.7 * n.recency, coreBase: 1, glowBase: 0.2 + 0.7 * n.recency, coreGoal: 1, glowGoal: 0.2 + 0.7 * n.recency, tl: 0, grow: 1, calm: 0, bright: color.clone(), grey: new THREE.Color(0x4a4f5e), state: 'normal', hidden: false, rank: 0, clustered: !model.types[n.type].unclustered };
    });
    // Areas: the level above types. Each gets a soft nebula in the blend of its members' colours and a two-line label
    // (name and description) that appears when zoomed out.
    var areas = model.areas.map(function (a, ai) {
      var col = new THREE.Color(0, 0, 0);
      a.members.forEach(function (m) { col.add(new THREE.Color(model.types[model.nodes[m].type].color).multiplyScalar(1 / a.members.length)); });
      var neb = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false }));
      neb.position.copy(v3(a.centroid)); neb.scale.setScalar(a.radius * 3.6); scene.add(neb);
      var el = document.createElement('div'), nm = document.createElement('span'), ds = document.createElement('span');
      el.className = 'alabel'; nm.className = 'aname'; ds.className = 'adesc'; nm.textContent = a.label; ds.textContent = a.desc;
      nm.style.color = '#' + col.clone().lerp(new THREE.Color(0xffffff), 0.25).getHexString();
      el.appendChild(nm); el.appendChild(ds); el.style.opacity = 0; labelLayer.appendChild(el);
      return { neb: neb, el: el, center: v3(a.centroid), radius: a.radius, members: a.members, op: 0 };
    });
    var ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, color: 0xffffff, transparent: true, depthTest: false, fog: false }));
    ring.visible = false; scene.add(ring);

    // Links: cylinders so that thickness can encode similarity.
    var linkGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
    var links = model.links.map(function (l) {
      var a = v3(model.nodes[l.source].pos), b = v3(model.nodes[l.target].pos), dir = b.clone().sub(a), len = dir.length();
      var ta = model.nodes[l.source].type, tb = model.nodes[l.target].type;
      // Structure links are coloured by strength (heat scale); meaning links by type.
      var color = new THREE.Color(l.heatColor || (ta === tb ? model.types[ta].color : '#9db9ea'));
      var mesh = new THREE.Mesh(linkGeo, new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.4,
        blending: THREE.AdditiveBlending, depthWrite: false }));
      var rad = 0.2 + 3.2 * l.weight;   // thickness is the similarity cue: a 0.7 link is about four times as thick as a 0.13 link
      mesh.scale.set(rad, len, rad); mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(UP, dir.clone().normalize()); scene.add(mesh);
      return { rad: rad, len: len, mesh: mesh, a: a, b: b, weight: l.weight, source: l.source, target: l.target, active: false, from: l.source, opGoal: 0.4, intra: ta === tb && !model.types[ta].unclustered };
    });

    // In Structure mode every link carries a label saying what the two repositories share.
    var linkLabels = model.linkMode === 'structure' ? model.links.map(function (l, i) {
      var el = document.createElement('div'); el.className = 'llabel';
      // The label says what the line stands for in words: "Shares Vercel \u00b7 JavaScript", so it does not read as stray text.
      var has = l.shared && l.shared.length;
      el.textContent = (has ? 'Shares ' + l.shared.join(' \u00b7 ') : '') + (l.reference ? (has ? ' \u00b7 named in files' : 'Named in files') : '');
      labelLayer.appendChild(el);
      return { el: el, mid: links[i].a.clone().add(links[i].b).multiplyScalar(0.5), pt: new THREE.Vector3(), link: links[i] };
    }) : [];

    // Particles travel along active links only; speed is proportional to similarity.
    var dotGeo = new THREE.SphereGeometry(1, 8, 6), dots = [];
    function setDots() {
      dots.forEach(function (d) { scene.remove(d.mesh); }); dots = [];
      if (reduceMotion) return;
      links.forEach(function (l) {
        if (!l.active || l.mesh.visible === false) return;
        for (var i = 0; i < 3; i++) {
          var m = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
          m.scale.setScalar(0.5 + 1.1 * l.weight); scene.add(m);
          dots.push({ mesh: m, link: l, phase: i / 3 });
        }
      });
    }

    // Close-up marker: a few tiny points circling the focused node slowly. Hidden when zoomed out or with reduced motion.
    var sats = [], satGeo = new THREE.SphereGeometry(1, 6, 4), satMat = new THREE.MeshBasicMaterial({ color: 0xdff1ff, transparent: true, opacity: 0, fog: false });
    for (var si = 0; si < 12; si++) {
      var sm = new THREE.Mesh(satGeo, satMat); sm.visible = false; scene.add(sm);
      var tilt = new THREE.Vector3(Math.sin(si * 2.4), Math.cos(si * 1.7), Math.sin(si * 0.9 + 1)).normalize();
      var base = new THREE.Vector3(1, 0, 0).cross(tilt).normalize();
      sats.push({ mesh: sm, axis: tilt, base: base, r: 1.55 + 0.22 * (si % 4), phase: si * 0.52, speed: 0.1 + 0.03 * (si % 3) });
    }
    var focusIndex = -1, selectedOpen = false;
    // view = { states: ['normal'|'focus'|'near'|'dim'], activeLinks: {linkIndex: fromNodeIndex}, focus, hiddenTypes: {}, ranks: {} }
    function setView(view) {
      focusIndex = view.focus; selectedOpen = !!view.selected;
      var anyDim = view.states.indexOf('dim') >= 0;
      nodes.forEach(function (n, i) {
        var s = view.states[i]; n.state = s; n.hidden = !!view.hiddenTypes[model.nodes[i].type];
        n.rank = view.ranks[i] || 0;
        n.core.visible = n.glow.visible = n.dust.visible = !n.hidden;
        n.coreGoal = s === 'dim' ? 0.15 : 1;
        n.glowGoal = s === 'dim' ? 0.03 : s === 'focus' ? 0.6 : n.baseGlow;
        var cls = 'nlabel ' + s + (n.hidden ? ' off' : ''); if (n.el.className !== cls) { n.el.className = cls; n.el._w = 0; }
        setText(n.el, (n.rank ? n.rank + '  ' : '') + model.nodes[i].repo.name);
      });
      links.forEach(function (l, i) {
        l.active = view.activeLinks[i] !== undefined; l.from = l.active ? view.activeLinks[i] : l.source;
        l.mesh.visible = !nodes[l.source].hidden && !nodes[l.target].hidden;
        l.opGoal = l.active ? 0.95 : anyDim ? 0.05 : 0.4;
      });
      hulls.forEach(function (h) {
        if (!h) return; var off = !!view.hiddenTypes[h.type];
        h.mesh.visible = !off; h.opGoal = anyDim ? 0.14 : 0.45;
        h.el.className = 'tlabel' + (off ? ' off' : anyDim ? ' dim' : '');
      });
      var hadRing = ring.visible && ring.userData.at === focusIndex;
      ring.visible = focusIndex >= 0 && !nodes[focusIndex].hidden; ring.userData.at = focusIndex;
      if (ring.visible && !hadRing) ring.material.opacity = 0;
      if (ring.visible) ring.position.copy(nodes[focusIndex].core.position);
      setDots();
    }

    // Selecting brings the node right up to the camera; its neighbours stay in frame around it.
    function flyTo(i) {
      var p = nodes[i].core.position, len = p.length() || 1;
      goal.target.copy(p);
      goal.radius = Math.max(14, nodes[i].radius * 1.5 * 2 / (0.44 * 2 * Math.tan(camera.fov * Math.PI / 360)));   // node diameter = 44% of view height
      // Face the node from outside the sphere, so its type's shape is seen flat-on with the other members around it.
      var th = Math.atan2(p.x, p.z), turn = Math.PI * 2;
      goal.theta = th + Math.round((orbit.theta - th) / turn) * turn;
      goal.phi = Math.max(0.12, Math.min(Math.PI - 0.12, Math.acos(p.y / len)));
      angleMode = 'fly'; autoRotate = false; handlers.onRotate(false);
    }
    var angleMode = 'drag', arriveCb = null;
    // Calls cb once, when the camera has finished moving to its current goal.
    function whenArrived(cb) { arriveCb = cb; }
    function flyToArea(a) { goal.target.copy(a.center); goal.radius = Math.max(R * 0.9, a.radius * 3.6); autoRotate = false; handlers.onRotate(false); }
    function zoomBy(f) { goal.radius = Math.max(14, Math.min(R * 6, goal.radius * f)); }
    function resumeAuto() { if (!reduceMotion && !autoRotate) { autoRotate = true; handlers.onRotate(true); } }
    function overview() { goal.target.set(0, 0, 0); goal.radius = R * 4.1; resumeAuto(); }
    // Zoom level: 0 = repositories, 1 = types only. Blends between R*3.9 and R*4.8 camera distance.
    var zoomOut = 0;
    // Reset view returns to the starting state, and that includes rotation.
    function reset() { goal.target.set(0, 0, 0); goal.radius = HOME.radius; resumeAuto(); }
    function setAutoRotate(on) { autoRotate = on; }

    // Pointer, wheel and keyboard orbit controls.
    var pointers = {}, dragDist = 0, pinch = 0, hover = -1, ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    function pick(ev) {
      var r = canvas.getBoundingClientRect();
      ndc.set((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1);
      ray.setFromCamera(ndc, camera);
      var best = -1, bestD = Infinity;
      nodes.forEach(function (n, i) {
        if (n.hidden) return;
        var d = ray.ray.distanceToPoint(n.core.position), along = ray.ray.direction.dot(n.core.position.clone().sub(ray.ray.origin));
        if (along > 0 && d < n.radius * 1.9 + 1.5 && along < bestD) { bestD = along; best = i; }
      });
      return best;
    }
    function stopAuto() { if (autoRotate) { autoRotate = false; handlers.onRotate(false); } }
    canvas.addEventListener('pointerdown', function (ev) {
      pointers[ev.pointerId] = { x: ev.clientX, y: ev.clientY }; dragDist = 0; pinch = 0;
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
    });
    canvas.addEventListener('pointermove', function (ev) {
      var p = pointers[ev.pointerId], ids = Object.keys(pointers);
      if (!p) {
        var h = pick(ev);
        if (h !== hover) { hover = h; canvas.style.cursor = h >= 0 ? 'pointer' : 'grab'; }
        return;
      }
      var dx = ev.clientX - p.x, dy = ev.clientY - p.y; p.x = ev.clientX; p.y = ev.clientY;
      if (ids.length === 2) {
        var o = pointers[ids[0]], q = pointers[ids[1]], d = Math.hypot(o.x - q.x, o.y - q.y);
        if (pinch) goal.radius = Math.max(14, Math.min(R * 6, goal.radius * pinch / d));
        pinch = d; dragDist += 10; return;
      }
      dragDist += Math.abs(dx) + Math.abs(dy);
      if (dragDist > 4) { stopAuto(); angleMode = 'drag'; }
      goal.theta -= dx * 0.006; goal.phi = Math.max(0.12, Math.min(Math.PI - 0.12, goal.phi - dy * 0.006));
    });
    function release(ev) {
      var had = pointers[ev.pointerId]; delete pointers[ev.pointerId]; pinch = 0;
      if (!(had && ev.type === 'pointerup' && dragDist < 5)) return;
      var hit = pick(ev);
      if (hit < 0 && zoomOut > 0.5) {   // zoomed out: clicking an area zooms into it
        var bestA = null, bestD = Infinity, tmp = new THREE.Vector3();
        areas.forEach(function (a) {
          if (!a.neb.visible) return;
          if (ray.ray.intersectSphere(new THREE.Sphere(a.center, a.radius), tmp)) { var d = tmp.distanceTo(ray.ray.origin); if (d < bestD) { bestD = d; bestA = a; } }
        });
        if (bestA) { flyToArea(bestA); return; }
      }
      handlers.onPick(hit);
    }
    canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', function () { hover = -1; });
    canvas.addEventListener('wheel', function (ev) {
      ev.preventDefault(); stopAuto();
      goal.radius = Math.max(14, Math.min(R * 6, goal.radius * Math.exp(ev.deltaY * 0.0012)));
    }, { passive: false });
    canvas.addEventListener('keydown', function (ev) {
      var k = ev.key, used = true;
      if (k === 'ArrowLeft') goal.theta += 0.12; else if (k === 'ArrowRight') goal.theta -= 0.12;
      else if (k === 'ArrowUp') goal.phi = Math.max(0.12, goal.phi - 0.1);
      else if (k === 'ArrowDown') goal.phi = Math.min(Math.PI - 0.12, goal.phi + 0.1);
      else if (k === '+' || k === '=') goal.radius = Math.max(14, goal.radius * 0.85);
      else if (k === '-') goal.radius = Math.min(R * 6, goal.radius * 1.18);
      else used = false;
      if (used) { ev.preventDefault(); stopAuto(); angleMode = 'drag'; }
    });

    var W = 0, H = 0, proj = new THREE.Vector3();
    function resize() {
      var w = canvas.clientWidth, h = canvas.clientHeight;
      if (w === W && h === H || !w || !h) return;
      W = w; H = h; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    function toScreen(world) { proj.copy(world).project(camera); return proj.z > 1 || proj.z < -1 ? null : [(proj.x * 0.5 + 0.5) * W, (-proj.y * 0.5 + 0.5) * H]; }
    function place(el, world, dx, dy, depth) {
      proj.copy(world).project(camera);
      if (proj.z > 1 || proj.z < -1) { el.style.visibility = 'hidden'; return; }
      el.style.visibility = '';
      el.style.transform = 'translate3d(' + ((proj.x * 0.5 + 0.5) * W + dx).toFixed(2) + 'px,' + ((-proj.y * 0.5 + 0.5) * H + dy).toFixed(2) + 'px,0)';
      // Sharp text only near the front. Past that it is a blurred streak of colour, which darkens out toward the back.
      el._sharp.style.opacity = (1 - ramp(depth, 0.26, 0.34)).toFixed(3);
      el._smear.style.opacity = (0.8 * ramp(depth, 0.26, 0.34) * (1 - ramp(depth, 0.5, 0.95))).toFixed(3);
    }
    var last = 0, running = true, front = null, labelZoom = 1;
    function frame(now) {
      if (!running) return;
      var dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
      resize();
      // Time-based exponential easing, so motion is equally smooth at any frame rate.
      var kRot = reduceMotion ? 1 : 1 - Math.exp(-dt * 12), kFly = reduceMotion ? 1 : 1 - Math.exp(-dt * 3.6), kFade = reduceMotion ? 1 : 1 - Math.exp(-dt * 6);
      if (autoRotate) goal.theta += dt * 0.09;
      var kAng = angleMode === 'fly' ? kFly : kRot;
      orbit.theta += (goal.theta - orbit.theta) * kAng; orbit.phi += (goal.phi - orbit.phi) * kAng;
      orbit.radius += (goal.radius - orbit.radius) * kFly; orbit.target.lerp(goal.target, kFly);
      var s = Math.sin(orbit.phi);
      camera.position.set(orbit.target.x + orbit.radius * s * Math.sin(orbit.theta), orbit.target.y + orbit.radius * Math.cos(orbit.phi),
        orbit.target.z + orbit.radius * s * Math.cos(orbit.theta));
      camera.lookAt(orbit.target);
      camera.updateMatrixWorld();
      if (arriveCb && Math.abs(orbit.radius - goal.radius) < Math.max(0.8, goal.radius * 0.04) && orbit.target.distanceTo(goal.target) < 1) { var cb = arriveCb; arriveCb = null; cb(); }   // labels are projected below; without this they use the previous frame's camera
      scene.fog.near = orbit.radius - R * 0.3; scene.fog.far = orbit.radius + R * 1.05;
      // far: 0 in the close-up, 1 at normal distance. Close up, links thin out and moving dots become small and slow.
      var far = ramp(orbit.radius, 60, R * 2);
      links.forEach(function (l) { var w = l.rad * (0.4 + 0.6 * far); l.mesh.scale.set(w, l.len, w); });
      dots.forEach(function (d) {
        d.phase = (d.phase + dt * (0.12 + 0.9 * d.link.weight) * (0.25 + 0.75 * far)) % 1;
        d.mesh.scale.setScalar((0.5 + 1.1 * d.link.weight) * (0.3 + 0.7 * far));
        var from = d.link.from === d.link.source ? d.link.a : d.link.b, to = d.link.from === d.link.source ? d.link.b : d.link.a;
        d.mesh.position.copy(from).lerp(to, d.phase);
      });
      var pxPerUnit = H / (2 * Math.tan(camera.fov * Math.PI / 360));
      // Labels focus on the front: depth for text is measured from the nearest visible node.
      var frontNow = Infinity;
      nodes.forEach(function (n) { if (!n.hidden && n.state !== 'dim') frontNow = Math.min(frontNow, camera.position.distanceTo(n.core.position)); });
      if (frontNow === Infinity) frontNow = orbit.radius;
      // Reading focus: only the few repositories nearest the camera keep readable labels.
      var order = [];
      nodes.forEach(function (n, i) { if (!n.hidden && n.state !== 'dim') order.push([camera.position.distanceTo(n.core.position), i]); });
      order.sort(function (a, b) { return a[0] - b[0]; });
      var nearRank = {}; order.forEach(function (o, k) { nearRank[o[1]] = k; });
      front = front === null ? frontNow : front + (frontNow - front) * kFade;
      zoomOut = ramp(orbit.radius, R * 3.2, R * 3.8);
      // Label text grows as the camera moves in, so names stay legible next to nodes that have become large.
      // Stepped in tenths so the browser re-lays text only occasionally, not every frame.
      var lz = Math.round(Math.max(1, Math.min(2.2, Math.pow(HOME.radius / orbit.radius, 0.65))) * 10) / 10;
      if (lz !== labelZoom) {
        labelZoom = lz; labelLayer.style.setProperty('--lz', lz);
        nodes.forEach(function (n) { n.el._w = 0; });      // cached label widths are stale at the new size
      }
      boundMat.opacity = 0.13 * ramp(orbit.radius, R * 0.9, R * 2);   // boundary rings fade out in the close-up
      links.forEach(function (l) { l.mesh.material.opacity += (l.opGoal * (1 - 0.6 * zoomOut) - l.mesh.material.opacity) * kFade; });
      ring.material.opacity += ((focusIndex >= 0 ? 1 - 0.55 * nodes[focusIndex].calm : 1) - ring.material.opacity) * kFade;
      nodes.forEach(function (n, i) {
        if (n.hidden) return;
        n.grow += ((n.state === 'focus' ? 1.5 : 1) - n.grow) * kFade;   // the focused node swells
        var dist = camera.position.distanceTo(n.core.position), pr = n.radius * n.grow * pxPerUnit / dist;
        // Depth 0 = at or in front of the focus plane, 1 = far side of the sphere.
        var t = Math.max(0, Math.min(1, (dist - orbit.radius + R * 0.1) / (R * 1.1)));
        if (n.state === 'focus') t = 0; else if (n.state === 'near') t *= 0.45;
        n.coreBase += (n.coreGoal - n.coreBase) * kFade; n.glowBase += (n.glowGoal - n.glowBase) * kFade;
        // Once the selected node has arrived in the close-up it greys out and fades, so the details are easy to read beside it.
        var arrived = n.state === 'focus' && selectedOpen && orbit.radius < goal.radius * 1.25 && orbit.radius < 110;
        n.calm += ((arrived ? 1 : 0) - n.calm) * (reduceMotion ? 1 : 1 - Math.exp(-dt * (arrived ? 1.6 : 5)));
        n.core.material.color.copy(n.bright).lerp(n.grey, 0.85 * n.calm);
        n.glow.material.color.copy(n.bright).lerp(n.grey, 0.85 * n.calm);
        n.dust.material.color.copy(n.bright).lerp(n.grey, 0.7 * n.calm);
        // Distance cue: the farther a node is behind the nearest one, the fainter it is drawn.
        var tn = Math.max(0, Math.min(1, (dist - front) / (R * 1.35)));
        if (n.state === 'focus') tn = 0; else if (n.state === 'near') tn *= 0.4;
        n.core.material.opacity = n.coreBase * (1 - 0.82 * tn);
        n.glow.material.opacity = n.glowBase * (1 - 0.92 * tn) * (1 - 0.6 * n.calm);
        n.glow.scale.setScalar(n.radius * n.grow * 6.5 * (1 + 0.35 * t) * (1 + 0.7 * zoomOut));   // stars stay visible from far away   // wider, softer halo reads as out of focus
        n.core.scale.setScalar(n.radius * n.grow * (1 - 0.25 * t));
        n.dust.material.opacity = 0.9 * n.coreBase * (1 - 0.92 * tn) * (1 - 0.55 * n.calm);
        n.dust.scale.setScalar(n.grow); if (!reduceMotion) n.dust.rotation.y += dt * n.spin;
        if (ring.visible && n === nodes[focusIndex]) ring.scale.setScalar(n.radius * n.grow * 2.9);
        var tl = Math.max(0, Math.min(1, (dist - front) / (R * 0.5)));   // sharp zone is about 18 units deep
        if (nearRank[i] >= 4) tl = Math.max(tl, 0.42);                    // beyond the nearest four, text is never readable
        if (i === hover) tl = 0; else if (zoomOut > 0.5) tl = 1; else if (n.state === 'focus') tl = 0; else if (n.state === 'near') tl *= 0.3; else if (n.state === 'dim') tl = 1;
        n.want = tl; n.pr = pr; n.dist = dist; n.sp = toScreen(n.core.position);
      });
      var taken = [];
      hulls.forEach(function (h) {
        if (!h || !h.mesh.visible) return;
        h.mesh.material.opacity += (h.opGoal - h.mesh.material.opacity) * kFade; if (!reduceMotion) h.mesh.rotation.y += dt * 0.02;
        h.tl += ((zoomOut > 0.5 ? 1 : Math.max(0, Math.min(1, (camera.position.distanceTo(h.top) - front) / (R * 0.7)))) - h.tl) * kFade;
        place(h.el, h.top, 0, -10 * labelZoom, h.tl);
        var hsp = h.tl < 0.3 ? toScreen(h.top) : null;      // a readable type label is an obstacle for repository labels
        if (hsp) { var hw = (h.label.length * 8.6 + 12) * labelZoom; taken.push([hsp[0] - hw / 2, hsp[1] - 11 * labelZoom, hw, 16 * labelZoom]); }
      });
      // Repository labels: most important first, each takes the first free position around its node
      // (right, left, below, above). A label with no free position is not shown as text.
      var cands = [];
      nodes.forEach(function (n, i) { if (!n.hidden && n.sp && n.want < 0.3) cands.push(i); });
      function prio(i) { return i === focusIndex ? 0 : i === hover ? 1 : nodes[i].state === 'near' ? 2 : 3; }
      cands.sort(function (a, b) { return prio(a) - prio(b) || nodes[a].dist - nodes[b].dist; });
      // Node discs are obstacles too, so a label never sits on top of another repository.
      var discs = [];
      nodes.forEach(function (n, i) { if (!n.hidden && n.sp && n.state !== 'dim' && n.core.material.opacity > 0.45) discs.push([n.sp[0], n.sp[1], n.pr + 3, i, n.want < 0.3]); });
      cands.forEach(function (i) {
        var n = nodes[i], el = n.el;
        if (!el._w) el._w = el._sharp.offsetWidth || 80;
        var w = el._w, hgt = (n.state === 'focus' ? 21 * Math.min(labelZoom, 1.4) : 17 * labelZoom), pr = n.pr;
        var slots = [[pr + 7, -hgt / 2], [-pr - 7 - w, -hgt / 2], [-w / 2, pr + 4], [-w / 2, -pr - 4 - hgt]];
        var found = -1, bestCost = Infinity;
        for (var k = 0; k < 4; k++) {
          var x = n.sp[0] + slots[k][0], y = n.sp[1] + slots[k][1], clash = false, q;
          for (q = 0; q < taken.length && !clash; q++) {
            var r = taken[q]; clash = x < r[0] + r[2] + 6 && x + w + 6 > r[0] && y < r[1] + r[3] + 5 && y + hgt + 5 > r[1];
          }
          for (q = 0; q < discs.length && !clash; q++) {
            var d = discs[q]; if (d[3] === i) continue;
            var cx = Math.max(x, Math.min(d[0], x + w)), cy = Math.max(y, Math.min(d[1], y + hgt));
            clash = (cx - d[0]) * (cx - d[0]) + (cy - d[1]) * (cy - d[1]) < d[2] * d[2];
          }
          if (clash) continue;
          // Prefer the side that points away from neighbouring repositories: open space, not the gap between them.
          var mx = x + w / 2, my = y + hgt / 2, cost = 0.004 * k + (k >= 2 ? 0.02 : 0);   // sides before above/below
          for (q = 0; q < discs.length; q++) {
            var e = discs[q]; if (e[3] === i || !e[4]) continue;   // only repositories that are themselves in focus
            var away = Math.hypot(e[0] - n.sp[0], e[1] - n.sp[1]);
            if (away < 220) cost += 1 / (Math.hypot(mx - e[0], my - e[1]) + 20);
          }
          if (k === n.slot) cost *= 0.85;      // stay put unless another side is clearly better
          if (cost < bestCost) { bestCost = cost; found = k; }
        }
        if (found < 0 && i === focusIndex) found = 0;
        if (found < 0) { n.want = 0.5; return; }
        n.slot = found; taken.push([n.sp[0] + slots[found][0], n.sp[1] + slots[found][1], w, hgt]);
      });
      var kMove = reduceMotion ? 1 : 1 - Math.exp(-dt * 9);
      nodes.forEach(function (n) {
        if (n.hidden) return;
        var w = n.el._w || 80, hgt = (n.state === 'focus' ? 21 * Math.min(labelZoom, 1.4) : 17 * labelZoom), pr = n.pr, sl = n.slot || 0;
        var tx = sl === 0 ? pr + 7 : sl === 1 ? -pr - 7 - w : -w / 2, ty = sl === 2 ? pr + 4 : sl === 3 ? -pr - 4 - hgt : -hgt / 2;
        if (n.ox === undefined) { n.ox = tx; n.oy = ty; }
        n.ox += (tx - n.ox) * kMove; n.oy += (ty - n.oy) * kMove;
        n.tl += (n.want - n.tl) * kFade;
        place(n.el, n.core.position, n.ox, n.oy, n.tl);
      });
      // Link labels, nearest first. Each tries the middle of its line, then points either side of the middle, and takes
      // the first spot that is clear of repository names, type names, repository discs and other link labels.
      // A label with no clear spot is left out, so text never sits on text.
      var placedLL = [], llScale = Math.min(labelZoom, 1.6), LL_T = [0.5, 0.38, 0.62, 0.28, 0.72];
      linkLabels.forEach(function (ll) { ll.d = camera.position.distanceTo(ll.mid); });
      linkLabels.slice().sort(function (x, y) { return x.d - y.d; }).forEach(function (ll) {
        var sp = null, w = (ll.el.textContent.length * 7.5 + 22) * llScale, h = 26 * llScale;
        if (ll.link.mesh.visible && zoomOut < 0.5) for (var ti = 0; ti < LL_T.length && !sp; ti++) {
          var c = toScreen(ll.pt.copy(ll.link.a).lerp(ll.link.b, LL_T[ti]));
          if (!c) continue;
          var x0 = c[0] - w / 2, y0 = c[1] - h / 2, clash = false, q;
          for (q = 0; q < placedLL.length && !clash; q++) clash = Math.abs(placedLL[q][0] - c[0]) < (placedLL[q][2] + w) / 2 + 4 && Math.abs(placedLL[q][1] - c[1]) < h + 2;
          for (q = 0; q < taken.length && !clash; q++) { var r = taken[q]; clash = x0 < r[0] + r[2] + 6 && x0 + w + 6 > r[0] && y0 < r[1] + r[3] + 4 && y0 + h + 4 > r[1]; }
          for (q = 0; q < discs.length && !clash; q++) {
            var d = discs[q], cx = Math.max(x0, Math.min(d[0], x0 + w)), cy = Math.max(y0, Math.min(d[1], y0 + h));
            clash = (cx - d[0]) * (cx - d[0]) + (cy - d[1]) * (cy - d[1]) < d[2] * d[2];
          }
          if (!clash) sp = c;
        }
        if (!sp) { ll.el.style.visibility = 'hidden'; return; }
        placedLL.push([sp[0], sp[1], w]);
        var far = Math.max(0, Math.min(1, (ll.d - orbit.radius + R * 0.2) / (R * 1.2)));
        ll.el.style.visibility = ''; ll.el.style.opacity = (ll.link.mesh.material.opacity < 0.1 ? 0.15 : 1 - 0.75 * far).toFixed(2);
        ll.el.style.transform = 'translate3d(' + sp[0].toFixed(1) + 'px,' + sp[1].toFixed(1) + 'px,0) translate(-50%,-50%)';
      });
      var starK = 0.45 + 0.55 * ramp(orbit.radius, R * 1.2, R * 3.5);
      starMats.forEach(function (m) { m.opacity = m.userData.base * starK; });
      areas.forEach(function (a) {
        var shown = a.members.some(function (m) { return !nodes[m].hidden; });
        a.neb.visible = shown; a.op += ((shown ? zoomOut : 0) - a.op) * kFade;
        a.neb.material.opacity = 0.07 + 0.2 * a.op;
        // Only areas on the near side are labelled, so labels never stack on top of each other front to back.
        var facing = 1 - ramp(camera.position.distanceTo(a.center) - orbit.radius, -R * 0.25, R * 0.2);
        a.face = (a.face === undefined ? facing : a.face + (facing - a.face) * kFade);
        var aop = a.op * a.face; a.el.style.opacity = aop.toFixed(3);
        if (aop < 0.01) { a.el.style.visibility = 'hidden'; return; }
        proj.copy(a.center).project(camera);
        if (proj.z > 1 || proj.z < -1) { a.el.style.visibility = 'hidden'; return; }
        a.el.style.visibility = '';
        var above = a.radius * pxPerUnit / camera.position.distanceTo(a.center);
        a.el.style.transform = 'translate3d(' + ((proj.x * 0.5 + 0.5) * W).toFixed(2) + 'px,' + ((-proj.y * 0.5 + 0.5) * H - above - 44).toFixed(2) + 'px,0)';
      });
      var satGoal = (focusIndex >= 0 && !reduceMotion && !nodes[focusIndex].hidden) ? 0.75 * (1 - ramp(orbit.radius, 90, 180)) : 0;
      satMat.opacity += (satGoal - satMat.opacity) * (reduceMotion ? 1 : 1 - Math.exp(-dt * 3));
      sats.forEach(function (st) {
        st.mesh.visible = satMat.opacity > 0.01 && focusIndex >= 0;
        if (!st.mesh.visible) return;
        var fn = nodes[focusIndex], rr = fn.radius * fn.grow * st.r;
        st.phase += dt * st.speed;
        st.mesh.position.copy(st.base).applyAxisAngle(st.axis, st.phase).multiplyScalar(rr).add(fn.core.position);
        st.mesh.scale.setScalar(0.16);
      });
      renderer.render(scene, camera);
      root.requestAnimationFrame(frame);
    }
    root.requestAnimationFrame(frame);

    return { cameraState: function () { return { theta: orbit.theta, phi: orbit.phi, radius: orbit.radius, target: orbit.target.toArray(), auto: autoRotate }; },
      setView: setView, flyTo: flyTo, reset: reset, overview: overview, zoomBy: zoomBy, whenArrived: whenArrived, setAutoRotate: setAutoRotate,
      stop: function () { running = false; try { renderer.dispose(); renderer.forceContextLoss(); } catch (e) {} }, reduceMotion: reduceMotion };
  }

  root.RepoScene = { create: create };
})(window);
