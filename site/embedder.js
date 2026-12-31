/* Sentence-embedding model in the browser (Transformers.js). Loaded on demand; the page works without it.
   Text in, unit-length 384-dimension vectors out. The model file is downloaded once and cached by the browser. */
(function (root) {
  'use strict';
  var MODEL = 'Xenova/all-MiniLM-L6-v2';
  var LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
  var loading = null;

  // onProgress(fraction 0..1) is called while the model file downloads.
  function load(onProgress) {
    if (loading) return loading;
    loading = import(LIB).then(function (tf) {
      return tf.pipeline('feature-extraction', MODEL, {
        dtype: 'q8',
        progress_callback: function (p) { if (onProgress && p && p.status === 'progress' && p.total) onProgress(p.loaded / p.total); }
      });
    }).then(function (extractor) {
      return {
        id: MODEL,
        embed: function (texts) {
          return extractor(texts, { pooling: 'mean', normalize: true }).then(function (out) { return out.tolist(); });
        }
      };
    });
    loading.catch(function () { loading = null; });
    return loading;
  }

  root.RepoEmbedder = { MODEL: MODEL, load: load };
})(window);
