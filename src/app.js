(function () {
  'use strict';

  const R = window.RankAndRate;
  const config = window.RANK_AND_RATE_CONFIG;
  const items = config.items;
  const byId = new Map(items.map(item => [item.id, item]));
  const $ = id => document.getElementById(id);
  const STORAGE_KEY = 'rank-and-rate:list:' + location.pathname + ':' + config.id;
  const RANKS_KEY = 'rank-and-rate:pref:show-ranks';
  const modelOptions = { useStartingOrder: config.useStartingOrder === true };
  const suggested = R.suggestedPicks(items.length);

  let events = [];
  let pair = null;
  let model = null;
  let view = 'pick';
  let busy = false;
  let timer = null;
  let storageOk = true;
  let noticeTimer = null;
  let showRanks = false;
  try { showRanks = localStorage.getItem(RANKS_KEY) === '1'; } catch { /* rank badges stay off */ }
  // Blind mode hides titles and descriptions while picking, so only the pictures count.
  // It starts from the items file; a toggle on the page overrides it and is saved.
  const canBlind = items.some(item => item.image || item.video);
  let blindChoice = null;
  const blind = () => canBlind && (blindChoice ?? config.blind === true);

  const notify = text => {
    clearTimeout(noticeTimer);
    $('notice').textContent = text;
    if (text) noticeTimer = setTimeout(() => { $('notice').textContent = ''; }, text.length > 40 ? 7000 : 2500);
  };
  const hasMedia = item => Boolean(item.image || item.video);
  const decided = () => events.filter(e => e.result !== 'skip').length;
  const validPair = p => p && byId.has(p.a) && byId.has(p.b) && p.a !== p.b;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  // ---------- Saving ----------

  function restore() {
    let raw = null;
    try { raw = localStorage.getItem(STORAGE_KEY); }
    catch { storageOk = false; notify('Picks are not saving in this browser. Copy your results before you close it.'); return; }
    if (!raw) return;
    try {
      const saved = JSON.parse(raw);
      const result = R.clean(saved.events, items);
      events = result.events;
      pair = validPair(saved.pair) ? saved.pair : null;
      if (typeof saved.blind === 'boolean') blindChoice = saved.blind;
      if (result.dropped) notify(`Set aside ${plural(result.dropped, 'saved pick')} for items no longer in this list.`);
    } catch {
      notify('Saved picks could not be read. Starting fresh.');
    }
  }

  function persist() {
    if (!storageOk) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, events, pair, ...(blindChoice !== null && { blind: blindChoice }) })); }
    catch { storageOk = false; notify('Picks are not saving in this browser. Copy your results to keep them.'); }
  }

  const rebuild = () => { model = R.replay(items, events, modelOptions); };

  // ---------- Rendering helpers ----------

  function renderMedia(box, item, large, label = item.title) {
    box.replaceChildren();
    if (item.video) {
      const video = document.createElement('video');
      Object.assign(video, { src: item.video, muted: true, loop: true, playsInline: true, preload: 'metadata' });
      if (large) video.controls = true; else video.autoplay = true;
      video.setAttribute('aria-label', label);
      box.append(video);
    } else if (item.image) {
      const img = new Image();
      Object.assign(img, { src: item.image, alt: label, decoding: 'async' });
      img.onerror = () => notify(label === item.title ? `The picture for “${item.title}” could not load.` : 'A picture could not load.');
      box.append(img);
    } else {
      const text = document.createElement('span');
      text.className = 'text';
      text.textContent = item.title;
      box.append(text);
      if (!large && item.description) {
        const desc = document.createElement('span');
        desc.className = 'textdesc';
        desc.textContent = item.description;
        box.append(desc);
      }
    }
  }

  function renderTags(box, item) {
    box.replaceChildren(...(item.tags || []).map(tag => {
      const span = document.createElement('span');
      span.className = 'tag';
      span.textContent = tag;
      return span;
    }));
    box.hidden = !box.childElementCount;
  }

  // ---------- Pick view ----------

  function drawPair() {
    if (!validPair(pair)) pair = R.nextPair(items, model, events);
    const both = [byId.get(pair.a), byId.get(pair.b)];
    $('arena').classList.toggle('textonly', !both.some(hasMedia));
    $('arena').classList.toggle('blind', blind());
    for (const [side, id] of [['left', pair.a], ['right', pair.b]]) {
      const item = byId.get(id);
      // Text items keep their words in blind mode: the words are what's being compared.
      const name = blind() && hasMedia(item) ? `${side} option` : item.title;
      renderMedia($(side + 'stage'), item, false, name);
      $(side + 'title').textContent = item.title;
      $(side + 'desc').textContent = item.description || '';
      $(side + 'desc').hidden = !item.description;
      // Text items show their title and description inside the stage.
      $(side + 'caption').style.visibility = hasMedia(item) ? '' : 'hidden';
      $(side + 'pick').setAttribute('aria-label', `Pick ${name}`);
      $(side + 'pick').classList.remove('picked');
      $(side + 'more').setAttribute('aria-label', `Details for ${item.title}`);
      $(side + 'more').title = 'Details';
      $(side + 'rank').textContent = `#${model.ranks.get(id)}`;
    }
    drawRanks();
    updateStats();
    persist();
  }

  function drawRanks() {
    for (const side of ['left', 'right']) $(side + 'rank').hidden = !showRanks;
    $('ranktoggle').setAttribute('aria-pressed', String(showRanks));
    $('ranktoggle').querySelector('span').textContent = showRanks ? 'Hide ranks' : 'Show ranks';
  }

  function toggleRanks() {
    showRanks = !showRanks;
    try { localStorage.setItem(RANKS_KEY, showRanks ? '1' : '0'); } catch { /* setting lasts this visit only */ }
    drawRanks();
  }

  function choose(result) {
    if (busy || view !== 'pick' || $('viewer').open || !pair) return;
    busy = true;
    events.push({ kind: 'pair', a: pair.a, b: pair.b, result, at: new Date().toISOString() });
    if (result === 1 || result === 0) {
      $(result === 1 ? 'leftpick' : 'rightpick').classList.add('picked');
      const item = byId.get(result === 1 ? pair.a : pair.b);
      $('live').textContent = blind() && hasMedia(item) ? `Picked ${result === 1 ? 'left' : 'right'}` : `Picked ${item.title}`;
    } else {
      $('live').textContent = result === 0.5 ? 'Tie' : 'Skipped';
    }
    rebuild();
    pair = R.nextPair(items, model, events);
    persist();
    updateStats();
    timer = setTimeout(() => { busy = false; drawPair(); }, 160);
  }

  function undo() {
    if (busy || !events.length) return;
    const last = events.pop();
    pair = { a: last.a, b: last.b, explore: false };
    rebuild();
    if (view === 'results') { persist(); updateStats(); renderResults(); }
    else drawPair();
    notify('');
  }

  function updateStats() {
    const count = decided();
    const done = count >= suggested;
    $('meter').style.width = `${Math.min(100, (count / suggested) * 100)}%`;
    $('progress').setAttribute('aria-valuemax', String(suggested));
    $('progress').setAttribute('aria-valuenow', String(Math.min(count, suggested)));
    $('progress').setAttribute('aria-valuetext', `${count} of ${suggested} picks`);
    $('goal').textContent = done ? plural(count, 'pick') : `${count}/${suggested}`;
    $('resultstab').classList.toggle('done', done);
    $('undo').disabled = !events.length;
  }

  function updateBlindButton() {
    const on = blind();
    $('blind').setAttribute('aria-pressed', String(on));
    $('blind').title = on ? 'Show titles and descriptions (H)' : 'Hide titles and descriptions (H)';
    $('blindlabel').textContent = on ? 'Show labels' : 'Hide labels';
    // SVG elements have no .hidden property, so set the attribute.
    $('blindon').toggleAttribute('hidden', on);
    $('blindoff').toggleAttribute('hidden', !on);
  }

  function toggleBlind() {
    if (!canBlind || busy) return;
    blindChoice = !blind();
    updateBlindButton();
    drawPair();
    notify(blindChoice ? 'Labels hidden' : 'Labels shown');
  }

  // ---------- Results view ----------

  function renderResults() {
    $('list').classList.toggle('textonly', !items.some(hasMedia));
    const rows = model.order.map((item, index) => {
      const r = model.ratings.get(item.id);
      const li = document.createElement('li');
      const row = document.createElement('button');
      row.className = 'row';
      row.dataset.id = item.id;
      row.setAttribute('aria-label', `Rank ${index + 1}. ${item.title}. Open details`);

      const rank = document.createElement('span');
      rank.className = 'rank';
      rank.textContent = index + 1;

      const thumb = document.createElement('span');
      thumb.className = 'thumb';
      if (item.image) {
        const img = new Image();
        Object.assign(img, { src: item.image, alt: '', loading: 'lazy', decoding: 'async' });
        thumb.append(img);
      } else {
        thumb.textContent = item.video ? '▶' : '';
      }

      const text = document.createElement('span');
      text.className = 'rowtext';
      const title = document.createElement('strong');
      title.textContent = item.title;
      text.append(title);
      if (item.description) {
        const desc = document.createElement('span');
        desc.textContent = item.description;
        text.append(desc);
      }

      const record = document.createElement('span');
      record.className = 'record';
      record.textContent = r.played ? `${r.wins}/${r.played} won` : '';
      record.title = r.played ? `Won ${r.wins} of ${r.played}` : 'Not picked yet';
      row.setAttribute('aria-label', `Rank ${index + 1}. ${item.title}. ${r.played ? `Won ${r.wins} of ${r.played}.` : ''} Open details`);

      row.append(rank, thumb, text, record);
      li.append(row);
      return li;
    });
    $('list').replaceChildren(...rows);
  }

  // ---------- Details dialog ----------

  function openDetails(id) {
    const item = byId.get(id);
    const r = model.ratings.get(id);
    renderMedia($('bigstage'), item, true);
    $('bigstage').hidden = !(item.image || item.video);
    document.querySelector('.detail').classList.toggle('textonly', $('bigstage').hidden);
    $('detailrank').textContent = `#${model.ranks.get(id)} of ${items.length}`;
    $('detailtitle').textContent = item.title;
    $('detaildesc').textContent = item.description || '';
    $('detaildesc').hidden = !item.description;
    renderTags($('detailtags'), item);
    const record = r.played
      ? [plural(r.wins, 'win'), `${r.losses} ${r.losses === 1 ? 'loss' : 'losses'}`, r.ties ? plural(r.ties, 'tie') : ''].filter(Boolean).join(', ')
      : 'Not picked yet';
    const facts = [['Record', record], ...Object.entries(item.details || {})];
    $('facts').replaceChildren(...facts.map(([key, value]) => {
      const wrap = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = key;
      dd.textContent = value;
      wrap.append(dt, dd);
      return wrap;
    }));
    $('detaillink').hidden = !item.url;
    if (item.url) $('detaillink').href = item.url;
    $('viewer').showModal();
  }

  // ---------- Export and import ----------

  function results() {
    return {
      format: 'rank-and-rate/results',
      version: 1,
      id: config.id,
      title: config.title,
      question: config.question,
      mode: 'pairwise',
      exportedAt: new Date().toISOString(),
      picks: decided(),
      suggestedPicks: suggested,
      ranking: R.ranking(model),
      events,
    };
  }

  function download(filename, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const downloadJSON = () => {
    download(`${config.id}-results.json`, JSON.stringify(results(), null, 2), 'application/json');
  };

  async function copyResults() {
    const text = JSON.stringify(results(), null, 2);
    try {
      await navigator.clipboard.writeText(text);
      notify('Copied');
    } catch {
      download(`${config.id}-results.json`, text, 'application/json');
      notify('Copy is blocked here. Downloaded the results instead.');
    }
  }

  function downloadCSV() {
    const cell = value => {
      let text = String(value ?? '');
      // Neutralize ASCII and full-width spreadsheet formula prefixes in text cells (keep negative numbers intact).
      if (typeof value === 'string' && /^(?:[\t\r\n]|[\s]*[=+\-@])/.test(text.normalize('NFKC'))) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const header = ['Rank', 'ID', 'Title', 'Score', 'Uncertainty', 'Matchups', 'Wins', 'Losses', 'Ties'];
    const rows = R.ranking(model).map(r =>
      [r.rank, r.id, r.title, r.score, r.uncertainty, r.comparisons, r.wins, r.losses, r.ties]);
    download(`${config.id}-ranking.csv`, [header, ...rows].map(row => row.map(cell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
  }

  async function importFile(file) {
    try {
      if (!file) return;
      if (file.size > 50e6) throw new Error('That file is too large.');
      const data = JSON.parse(await file.text());
      const result = R.clean(data.events, items);
      if (events.length && !confirm('Replace your current picks with this file?')) return;
      clearTimeout(timer);
      busy = false;
      events = result.events;
      pair = null;
      rebuild();
      if (view === 'results') { persist(); updateStats(); renderResults(); } else drawPair();
      const note = result.dropped ? ` Set aside ${plural(result.dropped, 'pick')} for items not in this list.` : '';
      notify(`Loaded ${plural(decided(), 'pick')}.${note}`);
    } catch (error) {
      notify(`Couldn't load that file. Your picks are unchanged.`);
    } finally {
      $('importfile').value = '';
    }
  }

  function startOver() {
    if (!confirm('Clear all picks and start over?')) return;
    clearTimeout(timer);
    busy = false;
    events = [];
    pair = null;
    rebuild();
    if (view === 'results') { persist(); updateStats(); renderResults(); } else drawPair();
    notify('');
  }

  // ---------- Views ----------

  function switchView(next) {
    view = next;
    closeMenu(false);
    $('pickview').hidden = next !== 'pick';
    $('resultsview').hidden = next !== 'results';
    if (next === 'results') renderResults(); else drawPair();
    $(next === 'results' ? 'title' : 'question').focus();
  }

  // ---------- More menu ----------

  const menuItems = () => [...$('menu').querySelectorAll('[role="menuitem"]')];

  function openMenu() {
    $('menu').hidden = false;
    $('menubtn').setAttribute('aria-expanded', 'true');
    menuItems()[0].focus();
  }

  function closeMenu(returnFocus) {
    if ($('menu').hidden) return;
    $('menu').hidden = true;
    $('menubtn').setAttribute('aria-expanded', 'false');
    if (returnFocus) $('menubtn').focus();
  }

  const menuAction = fn => () => { closeMenu(true); fn(); };

  // ---------- Start ----------

  document.title = config.title;
  $('title').textContent = config.title;
  $('question').textContent = config.question || config.title;
  $('instructions').textContent = config.instructions || '';
  $('instructions').hidden = !config.instructions;

  restore();
  rebuild();

  $('leftpick').onclick = () => choose(1);
  $('rightpick').onclick = () => choose(0);
  $('tie').onclick = () => choose(0.5);
  $('skip').onclick = () => choose('skip');
  $('undo').onclick = undo;
  $('ranktoggle').onclick = toggleRanks;
  $('blind').hidden = !canBlind;
  $('blind').onclick = toggleBlind;
  $('leftmore').onclick = () => openDetails(pair.a);
  $('rightmore').onclick = () => openDetails(pair.b);
  $('picktab').onclick = () => switchView('pick');
  $('resultstab').onclick = () => switchView('results');
  $('list').onclick = e => { const row = e.target.closest('[data-id]'); if (row) openDetails(row.dataset.id); };
  $('close').onclick = () => $('viewer').close();
  $('viewer').addEventListener('click', e => { if (e.target === $('viewer')) $('viewer').close(); });
  $('viewer').addEventListener('close', () => $('bigstage').replaceChildren());
  $('copy').onclick = copyResults;
  $('json').onclick = menuAction(downloadJSON);
  $('csv').onclick = menuAction(downloadCSV);
  $('import').onclick = menuAction(() => $('importfile').click());
  $('importfile').onchange = () => importFile($('importfile').files[0]);
  $('restart').onclick = menuAction(startOver);
  $('menubtn').onclick = () => ($('menu').hidden ? openMenu() : closeMenu(true));
  $('menu').addEventListener('keydown', e => {
    const list = menuItems();
    const index = list.indexOf(document.activeElement);
    const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (move) { e.preventDefault(); list[(index + move + list.length) % list.length].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); list[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); list[list.length - 1].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
    else if (e.key === 'Tab') closeMenu(false);
  });
  document.addEventListener('click', e => { if (!e.target.closest('.menuwrap')) closeMenu(false); });

  document.addEventListener('keydown', e => {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if ($('viewer').open || view !== 'pick') return;
    if (e.target.closest('input, select, textarea, [contenteditable="true"]')) return;
    const actions = {
      ArrowLeft: () => choose(1), 1: () => choose(1),
      ArrowRight: () => choose(0), 2: () => choose(0),
      ArrowDown: () => choose(0.5), ' ': () => choose('skip'),
      z: undo, Z: undo, h: toggleBlind, H: toggleBlind, r: toggleRanks, R: toggleRanks,
    };
    const action = actions[e.key];
    if (!action) return;
    e.preventDefault();
    action();
  });

  updateBlindButton();
  drawPair();
})();
