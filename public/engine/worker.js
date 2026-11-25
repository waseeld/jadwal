// Runs one search in its own thread on the student's device, so the page never freezes.
import { solve } from './solve.js';
import { cleanInput } from './clean.js';

self.onmessage = (e) => {
  const { input, timeMs } = e.data;
  const clean = cleanInput(input);
  self.postMessage(clean ? solve(clean, { timeMs, topK: 10 }) : { status: 'invalid', reasons: [{ kind: 'badInput' }] });
};
