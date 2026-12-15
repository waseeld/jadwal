// Reads a portal page on the student's device: the table the import bookmark copied, or a saved
// page file (Android/computer .mhtml, iPhone .webarchive, .html). Only the course table is taken
// (codes, names, sections, times, instructors, status). The page header with the student's name
// and number is never read, and nothing leaves the device.
import { extractHtml } from './mhtml.js';
import { parsePortal } from './parse.js';
import { isWebArchive, webArchiveHtml } from './webarchive.js';
import { cleanInput, LIMITS } from '../engine/clean.js';

export const PAGE_MAX = 12 * 1024 * 1024;
const browserDoc = (html) => new DOMParser().parseFromString(html, 'text/html');

// The portal's rows carry onclick="…" handlers. A parsed page never runs them, but the browser
// still reports each one as blocked by the site's security rules, so they are dropped first.
const noHandlers = (html) => html.replace(/<[^>]+>/g, (tag) => tag.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, ''));

// bytes: Uint8Array of the page. toDoc: turns HTML text into a document (DOMParser in the browser;
// DOMParser runs no scripts and loads no images from the page).
export function readPage(bytes, toDoc = browserDoc) {
  if (bytes.length > PAGE_MAX) return { ok: false, reason: 'tooLarge' };
  let r;
  try {
    const html = isWebArchive(bytes) ? webArchiveHtml(bytes) : extractHtml(new TextDecoder('utf-8').decode(bytes));
    if (!html) return { ok: false, reason: 'noTable' };
    r = parsePortal(toDoc(noHandlers(html)));
  } catch {
    return { ok: false, reason: 'badFile' };
  }
  if (!r.ok) return { ok: false, reason: 'noTable' };
  if (r.empty || !r.courses.length) return { ok: false, reason: 'empty' };
  // More courses or sections than Jadwal takes: said plainly, not as "no table".
  if (r.courses.length > LIMITS.courses || r.courses.reduce((n, c) => n + c.sections.length, 0) > LIMITS.sections) return { ok: false, reason: 'tooMany' };
  const input = cleanInput({ courses: r.courses });
  if (!input) return { ok: false, reason: 'noTable' };
  const imported = { courses: input.courses, counts: r.counts, warnings: (r.warnings || []).slice(0, 50), at: Date.now() };
  // A saved page without the hidden time fields (Chrome's single-file save drops them).
  const noTimes = imported.courses.every((c) => c.sections.every((x) => x.unknownTime));
  return { ok: true, imported, noTimes };
}
