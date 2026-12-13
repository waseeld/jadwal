// Tells a student's college and major from the courses offered to them (the portal lists the
// courses of the student's own study plan). Nothing about the student is needed or kept.
// A major wins only when most of the imported courses are in it and no other major does as well.
// When two fit as well (e.g. الاقتصاد in two colleges), only what they share is kept; the rest is
// «غير معروف».
import { MAJORS } from './majors.js';

export const UNKNOWN = { college: 'غير معروف', major: 'غير معروف' };
const sets = MAJORS.map((m) => ({ ...m, set: new Set(m.codes) }));

export function guessMajor(codes, majors = sets) {
  const list = [...new Set(codes)];
  if (!list.length) return UNKNOWN;
  const scored = majors.map((m) => ({ m, hit: list.filter((c) => m.set.has(c)).length })).sort((a, b) => b.hit - a.hit);
  const best = scored[0];
  if (!best || best.hit / list.length < 0.6) return UNKNOWN;
  // Majors that fit as well as the best: what they all share is known, the rest is not.
  const tied = scored.filter((x) => x.hit === best.hit).map((x) => x.m);
  const same = (k) => (tied.every((m) => m[k] === tied[0][k]) ? tied[0][k] : UNKNOWN[k]);
  return { college: same('college'), major: same('major') };
}
