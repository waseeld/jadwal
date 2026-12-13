// Writes lib/majors.js from demo/data: each college and major with its course codes. The usage
// count (functions/api/sections.js) uses it to tell a student's major from the imported courses.
// Run again when demo/data changes: node tools/make-majors.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const dir = new URL('../demo/data/', import.meta.url);
const index = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8'));
const majors = index.map((m) => {
  const data = JSON.parse(readFileSync(new URL(`m-${m.id}.json`, dir), 'utf8'));
  return { college: m.college.replace(/ـ/g, ''), major: m.major, codes: [...new Set(data.courses.map((c) => c.code))].sort() };
});
writeFileSync(new URL('../lib/majors.js', import.meta.url),
  '// Made by tools/make-majors.mjs from demo/data. Do not edit by hand.\nexport const MAJORS = ' + JSON.stringify(majors) + ';\n');
console.log(`lib/majors.js: ${majors.length} majors`);
