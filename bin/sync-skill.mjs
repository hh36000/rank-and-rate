#!/usr/bin/env node
// Copy the builder and page sources into the agent skill so it works on its own.
// Run after changing bin/build.mjs, src/ or LICENSE: npm run skill
// With --check, exit 1 instead of copying when the skill is out of date.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILL = path.join(ROOT, 'skills', 'rank-and-rate');

const COPIES = [
  ['bin/build.mjs', 'scripts/build.mjs'],
  ['src/template.html', 'assets/template.html'],
  ['src/ranker.js', 'assets/ranker.js'],
  ['src/app.js', 'assets/app.js'],
  ['LICENSE', 'LICENSE'],
];

const check = process.argv.includes('--check');
const stale = [];
for (const [from, to] of COPIES) {
  const source = await readFile(path.join(ROOT, from));
  const target = path.join(SKILL, to);
  const current = await readFile(target).catch(() => null);
  if (current && source.equals(current)) continue;
  stale.push(to);
  if (!check) {
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, source);
  }
}

if (check && stale.length) {
  console.error(`The skill is out of date: ${stale.join(', ')}. Run npm run skill.`);
  process.exit(1);
}
console.log(stale.length ? `Updated ${stale.join(', ')}` : 'The skill is up to date.');
