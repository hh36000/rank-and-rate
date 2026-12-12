'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SKILL = path.join(ROOT, 'skills', 'rank-and-rate');

test('the skill bundles the current builder and page sources', () => {
  const result = spawnSync(process.execPath, [path.join(ROOT, 'bin', 'sync-skill.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('the skill frontmatter follows the Agent Skills spec and Claude rules', () => {
  const text = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8');
  const front = text.match(/^---\n([\s\S]*?)\n---\n/)[1];
  const field = name => (front.match(new RegExp(`^${name}: (.*)$`, 'm')) || [])[1];
  assert.equal(field('name'), path.basename(SKILL));
  assert.match(field('name'), /^[a-z0-9]+(-[a-z0-9]+)*$/);
  assert.ok(field('description').length <= 1024);
  // Claude's rules on top of the open spec: no reserved words, no XML tags.
  assert.doesNotMatch(field('name'), /anthropic|claude/);
  assert.doesNotMatch(front, /<[a-z/][^>]*>/i);
  assert.ok(field('compatibility').length <= 500);
  assert.ok(text.split('\n').length < 500);
  for (const [, link] of text.matchAll(/\]\(([^)]+\.md)\)/g)) assert.ok(fs.existsSync(path.join(SKILL, link)), link);
});

test('a copy of the skill builds a page on its own', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rank-and-rate-skill-'));
  const skill = path.join(dir, 'rank-and-rate');
  fs.cpSync(SKILL, skill, { recursive: true });
  const input = path.join(dir, 'items.json');
  fs.writeFileSync(input, JSON.stringify({ title: 'Snacks', items: ['Chips', 'Pretzels', 'Popcorn'] }));
  const result = spawnSync(process.execPath, [path.join(skill, 'scripts', 'build.mjs'), input], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const html = fs.readFileSync(path.join(dir, 'items.html'), 'utf8');
  assert.match(html, /<title>Snacks<\/title>/);
  assert.match(html, /window\.RankAndRate/);
  assert.doesNotMatch(html, /__(TITLE|CONFIG|RANKER|APP)__/);
});

test('every eval is well formed and its files exist', () => {
  const evals = JSON.parse(fs.readFileSync(path.join(ROOT, 'evals', 'rank-and-rate.json'), 'utf8'));
  assert.ok(evals.length >= 3);
  for (const e of evals) {
    assert.ok(e.name && e.query && e.expected_behavior.length, e.name);
    assert.deepEqual(e.skills, ['rank-and-rate']);
    for (const file of e.files) assert.ok(fs.existsSync(path.join(ROOT, file)), file);
  }
});
