// Starts a search on this device in a fresh worker thread; it is stopped if it runs far too long.
export function solveOnDevice(input, timeMs = 3000) {
  return new Promise((resolve, reject) => {
    const w = new Worker('/engine/worker.js', { type: 'module' });
    // Search time + diagnosis time + margin.
    const timer = setTimeout(() => { w.terminate(); reject(new Error('busy')); }, timeMs + 8000);
    w.onmessage = (e) => { clearTimeout(timer); w.terminate(); resolve(e.data); };
    w.onerror = (e) => { clearTimeout(timer); w.terminate(); reject(new Error(e.message || 'worker')); };
    w.postMessage({ input, timeMs });
  });
}
