#!/usr/bin/env node
// Build a single self-contained rank-and-rate page from an items file.
// Usage: node bin/build.mjs <items.json> [-o output.html]

import { existsSync } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The repo keeps the page sources in src/. The packaged agent skill keeps them in assets/.
const SOURCES = ['src', 'assets'].map(dir => path.join(ROOT, dir))
  .find(dir => existsSync(path.join(dir, 'template.html')));
const MODES = ['pairwise'];
const WARN_BYTES = 50e6;
const MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
};

const USAGE = `Usage: rank-and-rate <items.json> [-o output.html]

Builds one HTML file that works offline. Local images and videos are embedded.
See README.md for the items file format.`;

function fail(message) {
  console.error(`rank-and-rate: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = { input: null, output: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') args.help = true;
    else if (arg === '-o' || arg === '--out') args.output = argv[++i] ?? fail('-o needs a file path.');
    else if (!args.input && !arg.startsWith('-')) args.input = arg;
    else fail(`Unexpected argument: ${arg}\n\n${USAGE}`);
  }
  return args;
}

const slug = text => String(text).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item';

const escapeHTML = text => String(text).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// JSON that is safe inside a <script> element.
const scriptJSON = value => JSON.stringify(value)
  .replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

const isUNC = p => /^(?:\\\\|\/\/)/.test(p);

async function embed(ref, baseDir, label) {
  if (/^https?:/i.test(ref)) return ref;
  if (/^data:/i.test(ref)) {
    if (/^data:(image|video)\//i.test(ref)) return ref;
    fail(`${label}: data URLs must be image/* or video/*.`);
  }
  if (isUNC(ref)) fail(`${label}: network share paths are not allowed ("${ref}").`);
  const file = path.resolve(baseDir, ref);
  if (isUNC(file)) fail(`${label}: network share paths are not allowed ("${ref}").`);
  const type = MIME[path.extname(file).toLowerCase()];
  if (!type) fail(`${label}: can't embed "${ref}". Supported types: ${Object.keys(MIME).join(' ')}`);
  let bytes;
  try { bytes = await readFile(file); } catch { fail(`${label}: can't read ${file}`); }
  return `data:${type};base64,${bytes.toString('base64')}`;
}

function optionalString(value, label, field) {
  if (value == null || value === '') return undefined;
  if (typeof value !== 'string' && typeof value !== 'number') fail(`${label}: "${field}" must be text.`);
  return String(value).trim() || undefined;
}

async function normalizeItem(entry, index, baseDir, usedIds) {
  const label = `Item ${index + 1}`;
  const raw = typeof entry === 'string' || typeof entry === 'number' ? { title: String(entry) } : entry;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail(`${label} must be text or an object.`);

  const image = optionalString(raw.image, label, 'image');
  const video = optionalString(raw.video, label, 'video');
  const media = image || video;
  const fallbackTitle = media && !/^data:/i.test(media) ? path.parse(media.split(/[?#]/)[0]).name : undefined;
  const title = optionalString(raw.title, label, 'title') ?? fallbackTitle;
  if (!title) fail(`${label} needs a "title" (or an image or video to name it after).`);

  let id;
  if (raw.id != null && raw.id !== '') {
    id = String(raw.id);
    if (usedIds.has(id)) fail(`${label}: id "${id}" is used more than once.`);
  } else {
    const base = slug(title);
    id = base;
    for (let n = 2; usedIds.has(id); n++) id = `${base}-${n}`;
  }
  usedIds.add(id);

  const item = { id, title };
  const description = optionalString(raw.description, label, 'description');
  if (description) item.description = description;
  if (image) item.image = await embed(image, baseDir, label);
  if (video) item.video = await embed(video, baseDir, label);

  if (raw.tags != null) {
    if (!Array.isArray(raw.tags)) fail(`${label}: "tags" must be a list.`);
    item.tags = raw.tags.map(tag => optionalString(tag, label, 'tags')).filter(Boolean);
  }
  if (raw.url != null) {
    if (typeof raw.url !== 'string' || !/^https?:\/\//i.test(raw.url)) fail(`${label}: "url" must start with http:// or https://.`);
    item.url = raw.url;
  }
  if (raw.details != null) {
    if (typeof raw.details !== 'object' || Array.isArray(raw.details)) fail(`${label}: "details" must be an object of labels to values.`);
    item.details = Object.fromEntries(Object.entries(raw.details)
      .filter(([, value]) => value != null && value !== '')
      .map(([key, value]) => [key, typeof value === 'object' ? JSON.stringify(value) : String(value)]));
  }
  return item;
}

async function build(inputPath, outputPath) {
  const input = path.resolve(inputPath);
  let raw;
  try { raw = JSON.parse(await readFile(input, 'utf8')); }
  catch (error) { fail(`can't read ${input}: ${error.message}`); }

  const source = Array.isArray(raw) ? { items: raw } : raw;
  if (!source || typeof source !== 'object' || !Array.isArray(source.items)) {
    fail('The file must be a JSON list of items, or an object with an "items" list.');
  }
  const mode = source.mode ?? 'pairwise';
  if (!MODES.includes(mode)) fail(`Mode "${mode}" isn't available yet. Available: ${MODES.join(', ')}.`);
  if (source.items.length < 2) fail('Add at least two items to compare.');

  const baseDir = path.dirname(input);
  const usedIds = new Set();
  const items = [];
  for (const [index, entry] of source.items.entries()) items.push(await normalizeItem(entry, index, baseDir, usedIds));

  if (source.blind != null && typeof source.blind !== 'boolean') fail('Settings: "blind" must be true or false.');
  const title = optionalString(source.title, 'Settings', 'title') ?? 'Rank and rate';
  const config = {
    id: slug(optionalString(source.id, 'Settings', 'id') ?? title),
    title,
    question: optionalString(source.question, 'Settings', 'question') ?? 'Which do you prefer?',
    instructions: optionalString(source.instructions, 'Settings', 'instructions'),
    mode,
    useStartingOrder: source.useStartingOrder === true,
    blind: source.blind === true,
    items,
  };

  const [template, ranker, app] = await Promise.all(['template.html', 'ranker.js', 'app.js']
    .map(name => readFile(path.join(SOURCES, name), 'utf8')));
  // Replace every placeholder in a single pass so item text cannot trigger later tokens.
  const replacements = {
    __TITLE__: escapeHTML(title),
    __CONFIG__: scriptJSON(config),
    __RANKER__: ranker,
    __APP__: app,
  };
  const html = template.replace(/__(?:TITLE|CONFIG|RANKER|APP)__/g, token => replacements[token]);

  const bytes = Buffer.byteLength(html);
  if (outputPath === '-') {
    return { output: '-', html, items: items.length, bytes, warn: bytes > WARN_BYTES };
  }
  const output = path.resolve(outputPath ?? path.join(baseDir, `${path.parse(input).name}.html`));
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, html);
  return { output, items: items.length, bytes, warn: bytes > WARN_BYTES };
}

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.input) { console.log(USAGE); process.exit(args.help ? 0 : 1); }
const result = await build(args.input, args.output);
if (result.output === '-') {
  process.stdout.write(result.html);
} else {
  console.log(`Built ${result.output}\n${result.items} items, ${(result.bytes / 1e6).toFixed(1)} MB. Open it in a browser.`);
}
if (result.warn) console.warn('Warning: this page is large. Smaller images will make it load faster.');
