#!/usr/bin/env node
// Local dev server: rebuilds the page when src/, bin/build.mjs or the items
// file's folder changes, and reloads the browser. No dependencies.
// Usage: node bin/dev.mjs [items.json] [--port 5173]

import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { watch } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const portIndex = argv.indexOf('--port');
const port = Number(portIndex >= 0 ? argv.splice(portIndex, 2)[1] : process.env.PORT ?? 5173);
const input = path.resolve(argv[0] ?? path.join(ROOT, 'examples/logo-concepts/items.json'));
const allowedHosts = new Set([
  `127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`,
  ...(port === 80 ? ['127.0.0.1', 'localhost', '[::1]'] : []),
]);

const RELOAD = `<script>new EventSource('/__reload').onmessage = () => location.reload();</script>`;
const escapeHTML = text => String(text).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

let page = '';
const clients = new Set();

function rebuild() {
  return new Promise(resolve => {
    // Stream stdout in memory via spawn: no temp files on disk and no fixed maxBuffer cap.
    const child = spawn(process.execPath, [path.join(ROOT, 'bin/build.mjs'), input, '-o', '-'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const out = [];
    const err = [];
    child.stdout.on('data', chunk => out.push(chunk));
    child.stderr.on('data', chunk => err.push(chunk));
    const finish = (code, spawnError) => {
      const stderr = Buffer.concat(err).toString('utf8').trim();
      if (spawnError || code !== 0) {
        const message = stderr || (spawnError ? spawnError.message : `Build exited with code ${code}`);
        console.error(`✗ ${message}`);
        page = `<!doctype html><meta charset="utf-8"><title>Build failed</title>
<pre style="font:14px/1.5 ui-monospace,monospace;padding:24px;color:#b00020;white-space:pre-wrap">${escapeHTML(message)}</pre>${RELOAD}`;
      } else {
        if (stderr) console.warn(stderr);
        const stdout = Buffer.concat(out).toString('utf8');
        page = stdout.replace('</body>', () => `${RELOAD}</body>`);
        console.log(`✓ rebuilt ${new Date().toLocaleTimeString()}`);
      }
      for (const res of clients) res.write('data: reload\n\n');
      resolve();
    };
    let settled = false;
    child.on('error', error => { if (!settled) { settled = true; finish(1, error); } });
    child.on('close', code => { if (!settled) { settled = true; finish(code, null); } });
  });
}

let timer;
const schedule = () => { clearTimeout(timer); timer = setTimeout(rebuild, 80); };
function watchTarget(target) {
  try {
    watch(target, { recursive: true }, schedule);
  } catch (error) {
    // Node 18 on Linux does not support recursive fs.watch; fall back to watching the top level.
    if (error && error.code === 'ERR_FEATURE_UNAVAILABLE_ON_PLATFORM') watch(target, schedule);
    else throw error;
  }
}
for (const target of new Set([path.join(ROOT, 'src'), path.join(ROOT, 'bin/build.mjs'), path.dirname(input)])) {
  watchTarget(target);
}

await rebuild();

createServer((req, res) => {
  if (!allowedHosts.has((req.headers.host || '').toLowerCase())) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }
  if (req.url === '/__reload') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(': connected\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(page);
}).listen(port, '127.0.0.1', () => {
  console.log(`Serving ${path.relative(process.cwd(), input)} at http://127.0.0.1:${port}`);
  console.log('Watching src/, bin/build.mjs and the items folder. Edits reload the page.');
});
