'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BUILD = path.join(__dirname, '..', 'bin', 'build.mjs');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rank-and-rate-'));
const readConfig = html => JSON.parse(html.match(/window\.RANK_AND_RATE_CONFIG = (.*?);<\/script>/s)[1]);

function buildFrom(data, extraFiles = {}) {
  const dir = tmp();
  for (const [name, content] of Object.entries(extraFiles)) fs.writeFileSync(path.join(dir, name), content);
  const input = path.join(dir, 'items.json');
  fs.writeFileSync(input, JSON.stringify(data));
  const result = spawnSync(process.execPath, [BUILD, input], { encoding: 'utf8' });
  const outFile = path.join(dir, 'items.html');
  return { ...result, html: fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '' };
}

test('a plain list of strings becomes items with stable ids', () => {
  const { status, html } = buildFrom(['Red', 'Blue', 'Red']);
  assert.equal(status, 0);
  const config = readConfig(html);
  assert.deepEqual(config.items.map(i => i.id), ['red', 'blue', 'red-2']);
  assert.equal(config.question, 'Which do you prefer?');
});

test('local images are embedded and settings carry through', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>';
  const { status, html } = buildFrom({
    title: 'Logos', question: 'Which logo?', useStartingOrder: true,
    items: [{ image: 'a.svg', tags: ['round'] }, { title: 'B', image: 'https://example.com/b.png', details: { Cost: 3 } }],
  }, { 'a.svg': svg });
  assert.equal(status, 0);
  const config = readConfig(html);
  assert.equal(config.items[0].title, 'a');
  assert.match(config.items[0].image, /^data:image\/svg\+xml;base64,/);
  assert.equal(config.items[1].image, 'https://example.com/b.png');
  assert.deepEqual(config.items[1].details, { Cost: '3' });
  assert.equal(config.useStartingOrder, true);
  assert.match(html, /<title>Logos<\/title>/);
});

test('item text cannot close the script tag or hijack template markers', () => {
  const { status, html } = buildFrom({
    title: '__CONFIG__',
    items: ['</script><script>alert(1)</script>', 'Fine $& $1', '__APP__'],
  });
  assert.equal(status, 0);
  assert.equal(html.match(/<\/script>/g).length, 3);
  const config = readConfig(html);
  assert.equal(config.title, '__CONFIG__');
  assert.equal(config.items[1].title, 'Fine $& $1');
  assert.equal(config.items[2].title, '__APP__');
  assert.match(html, /<title>__CONFIG__<\/title>/);
  assert.match(html, /window\.RankAndRate/);
});

test('bad input fails with a clear message', () => {
  assert.match(buildFrom(['Only one']).stderr, /at least two/);
  assert.match(buildFrom({ items: [{ id: 'x', title: 'A' }, { id: 'x', title: 'B' }] }).stderr, /used more than once/);
  assert.match(buildFrom({ mode: 'thumbs', items: ['A', 'B'] }).stderr, /isn't available yet/);
  assert.match(buildFrom([{ title: 'A', image: 'missing.png' }, 'B']).stderr, /can't read/);
  assert.match(buildFrom([{ title: 'A', url: 'javascript:alert(1)' }, 'B']).stderr, /must start with http/);
  assert.match(buildFrom([{ title: 'A', image: 'data:text/html,<script>alert(1)</script>' }, 'B']).stderr, /image\/\* or video\/\*/);
  assert.match(buildFrom([{ title: 'A', image: '\\\\server\\share\\a.png' }, 'B']).stderr, /network share/);
  assert.match(buildFrom([{ title: 'A', image: '//server/share/a.png' }, 'B']).stderr, /network share/);
  assert.match(buildFrom([{ title: 'A', image: '\\\\?\\UNC\\server\\share\\a.png' }, 'B']).stderr, /network share/);
});

test('the bundled examples build', () => {
  const out = tmp();
  for (const example of ['ice-cream.json', 'logo-concepts/items.json']) {
    execFileSync(process.execPath, [BUILD, path.join(__dirname, '..', 'examples', example), '-o', path.join(out, 'x.html')]);
  }
});

test('blind carries through and must be true or false', () => {
  assert.equal(readConfig(buildFrom({ blind: true, items: ['A', 'B'] }).html).blind, true);
  assert.equal(readConfig(buildFrom(['A', 'B']).html).blind, false);
  assert.match(buildFrom({ blind: 'yes', items: ['A', 'B'] }).stderr, /"blind" must be true or false/);
});

test('-o - writes the built HTML to stdout without creating a file', () => {
  const dir = tmp();
  const input = path.join(dir, 'items.json');
  fs.writeFileSync(input, JSON.stringify(['A', 'B']));
  const result = spawnSync(process.execPath, [BUILD, input, '-o', '-'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^<!doctype html>/i);
  assert.equal(readConfig(result.stdout).items.length, 2);
  assert.equal(fs.existsSync(path.join(dir, 'items.html')), false);
});
