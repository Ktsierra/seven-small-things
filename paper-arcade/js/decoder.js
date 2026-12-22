// Runs in a worker so that looking for a card never makes the picture stutter.
importScripts('../vendor/jsQR.js');
onmessage = e => { const { id, data, w, h } = e.data; let r = null; try { r = jsQR(new Uint8ClampedArray(data), w, h, { inversionAttempts: 'dontInvert' }); } catch {} postMessage({ id, text: r ? r.data : null, corners: r ? r.location : null }); };
