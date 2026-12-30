// Guitar Tuner page: the microphone, the board, the strings and the settings sheet.
// Pitch reading lives in pitch.mjs, notes and tunings in notes.mjs, settings in settings.mjs.
import { TUNINGS, advice, matchString, midiToHz, noteLabel, noteName } from './notes.mjs';
import { PITCH, createHold, createTracker, detect } from './pitch.mjs';
import { SETTINGS, parseSettings } from './settings.mjs';

export const UI = {
  cols: 11, // odd, so there is a middle column
  centsPerCol: 10, // the board spans a bit over half a semitone each way
  rows: 14,
  endsPx: 22, // room under the board for Flat and Sharp (.stage padding)
  maxCell: 34, // px, largest cell on big screens
  gap: 2, // px between cells
  cellRadius: 0.2, // corner radius as a share of the cell
  readMs: 50, // one reading this often
  fallMs: 130, // the trail drops one row this often
  glide: 0.35, // how much of the way the block moves to its new place each frame
  noiseTile: 64,
  grainAlpha: 0.11,
  plastic: { topLight: 0.16, bottomShade: 0.2, rimLight: 0.22, rimShade: 0.18 },
  tone: { seconds: 2.5, level: 0.3, harmonics: [1, 0.5, 0.25, 0.12, 0.06] }, // reference note
  resumeMs: 1500, // give the phone this long to let audio start before saying it didn't
  toneTailMs: 250, // ignore the mic this long after a reference note, so it never hears itself
  // Block Drop's muted tones: one per string, light then dark theme.
  tones: {
    light: ['#6f7f99', '#b0925f', '#8673a3', '#6f9479', '#ad7666', '#5f8692'],
    dark: ['#7f90ab', '#c09f6c', '#9886b4', '#80a68a', '#bd8676', '#7098a4'],
  },
};

const MIC_HELP = {
  NotAllowedError: 'The microphone is blocked. Allow it for this site in your browser settings, then try again.',
  NotFoundError: 'No microphone found on this device.',
  NotReadableError: 'Another app is using the microphone. Close it and try again.',
  none: 'This viewer can’t use the microphone. Open the page in Safari or Chrome.',
  other: 'The microphone didn’t start. Try again.',
  ended: 'The microphone stopped. Tap to start again.',
};
const EARS_HELP = 'You can still tap a string to hear its note.';

const $ = (id) => document.getElementById(id);
const els = {
  board: $('board'), note: $('note'), cents: $('cents'), hz: $('hz'), advice: $('advice'), strings: $('strings'), mode: $('mode'),
  overlay: $('overlay'), oTitle: $('overlay-title'), oSub: $('overlay-sub'), oBtn: $('overlay-btn'), listen: $('listen'),
  gear: $('gear'), scrim: $('sheet-scrim'), sheetBody: $('sheet-body'), done: $('sheet-done'), stage: document.querySelector('.stage'),
};
const darkMq = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => { const t = document.documentElement.dataset.theme; return t === 'dark' || (t !== 'light' && darkMq.matches); };
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const tones = () => (isDark() ? UI.tones.dark : UI.tones.light);

function store(op, key, value) {
  try { return op === 'get' ? localStorage.getItem(key) : localStorage.setItem(key, value); } catch { return null; /* storage blocked: lasts this visit */ }
}

let settings = parseSettings(store('get', SETTINGS.key));
let picked = null; // string index the player chose, or null for automatic
let tuned = new Set();
let source = null; // { sampleRate, read(buf) } while listening
let starting = false;
let run = 0; // goes up on every start and stop, so a slow permission prompt can't revive an old one
let audio = null;
let stream = null;
let wake = null;
let muteUntil = 0;
let view = null; // what is on screen: { string, off, fresh }
let blockX = null;
let trail = []; // newest first: { col, string, ok } or null
let cell = 24;
let lastRead = 0;
let lastFall = 0;
const buf = new Float32Array(PITCH.windowSize);
const tracker = createTracker();
const hold = createHold();
const tuning = () => TUNINGS[settings.tuning];

// ---------- Matte plastic blocks (Block Drop's): each tone drawn once per size, then stamped ----------

let sprites = new Map();
let noise = null;

function noiseTile() {
  if (noise) return noise;
  const n = UI.noiseTile;
  noise = document.createElement('canvas');
  noise.width = n;
  noise.height = n;
  const ctx = noise.getContext('2d');
  const img = ctx.createImageData(n, n);
  let s = 0x9e3779b9;
  for (let i = 0; i < img.data.length; i += 4) {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    const v = (s >>> 24) > 127 ? 255 : 0;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = (s >>> 8) & 255;
  }
  ctx.putImageData(img, 0, 0);
  return noise;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h); // older phones: square corners
}

function sprite(color, size) {
  const dpr = window.devicePixelRatio || 1;
  const key = `${color}|${size}|${dpr}|${settings.finish}`;
  let c = sprites.get(key);
  if (c) return c;
  const px = Math.max(1, Math.round(size * dpr));
  c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  const ctx = c.getContext('2d');
  const g = (UI.gap / 2) * dpr;
  const s = px - 2 * g;
  const r = s * UI.cellRadius;
  roundRect(ctx, g, g, s, s, r);
  ctx.fillStyle = color;
  ctx.fill();
  if (settings.finish === 'matte') {
    const P = UI.plastic;
    ctx.save();
    roundRect(ctx, g, g, s, s, r);
    ctx.clip();
    const light = ctx.createLinearGradient(0, g, 0, g + s);
    light.addColorStop(0, `rgba(255,255,255,${P.topLight})`);
    light.addColorStop(0.45, 'rgba(255,255,255,0)');
    light.addColorStop(1, `rgba(0,0,0,${P.bottomShade})`);
    ctx.fillStyle = light;
    ctx.fillRect(g, g, s, s);
    ctx.globalAlpha = UI.grainAlpha;
    ctx.fillStyle = ctx.createPattern(noiseTile(), 'repeat');
    ctx.fillRect(g, g, s, s);
    ctx.globalAlpha = 1;
    const lw = Math.max(1, dpr);
    ctx.lineWidth = lw * 2;
    ctx.strokeStyle = `rgba(255,255,255,${P.rimLight})`;
    roundRect(ctx, g, g + lw, s, s, r);
    ctx.stroke();
    ctx.strokeStyle = `rgba(0,0,0,${P.rimShade})`;
    roundRect(ctx, g, g - lw, s, s, r);
    ctx.stroke();
    ctx.restore();
  }
  sprites.set(key, c);
  return c;
}

// ---------- Layout and drawing ----------

const mid = (UI.cols - 1) / 2;
const column = (off) => Math.max(0, Math.min(UI.cols - 1, mid + off / UI.centsPerCol));

function layout() {
  const stage = els.stage.getBoundingClientRect();
  const byW = (stage.width - 2) / UI.cols;
  const byH = (stage.height - UI.endsPx - 2) / UI.rows;
  cell = Math.max(10, Math.floor(Math.min(UI.maxCell, byW, byH)));
  const w = cell * UI.cols;
  const h = cell * UI.rows;
  const dpr = window.devicePixelRatio || 1;
  els.board.width = w * dpr;
  els.board.height = h * dpr;
  els.board.style.width = `${w}px`;
  els.board.style.height = `${h}px`;
  els.board.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
  draw();
}

function draw() {
  const ctx = els.board.getContext('2d');
  const colors = tones();
  const grid = css('--grid');
  const lane = css('--line');
  const s = cell - UI.gap;
  ctx.clearRect(0, 0, cell * UI.cols, cell * UI.rows);
  for (let y = 0; y < UI.rows; y++) {
    for (let x = 0; x < UI.cols; x++) {
      ctx.fillStyle = x === mid ? lane : grid;
      roundRect(ctx, x * cell + UI.gap / 2, y * cell + UI.gap / 2, s, s, s * UI.cellRadius);
      ctx.fill();
    }
  }
  trail.forEach((t, i) => {
    if (!t) return;
    ctx.globalAlpha = 0.75 * (1 - i / UI.rows); // older readings fade as they fall
    ctx.drawImage(sprite(colors[t.string], cell), t.col * cell, (i + 1) * cell, cell, cell);
  });
  ctx.globalAlpha = 1;
  if (view && blockX !== null) {
    ctx.globalAlpha = view.fresh ? 1 : 0.55;
    ctx.drawImage(sprite(colors[view.string], cell), blockX * cell, 0, cell, cell);
    ctx.globalAlpha = 1;
  }
}

function setText(el, text) { if (el.textContent !== text) el.textContent = text; }

function show() {
  const allDone = tuned.size === tuning().length;
  const inTune = Boolean(view && Math.abs(view.off) <= settings.window);
  if (view) {
    const c = Math.round(view.off);
    setText(els.note, noteLabel(tuning()[view.string]));
    setText(els.cents, `${c > 0 ? '+' : c < 0 ? '−' : ''}${Math.abs(c)}`);
    setText(els.hz, view.hz.toFixed(1));
    setText(els.advice, allDone && inTune ? 'All six in tune' : advice(view.off, settings.window));
  } else {
    setText(els.note, picked === null ? '–' : noteLabel(tuning()[picked]));
    setText(els.cents, '–');
    setText(els.hz, picked === null ? '–' : midiToHz(tuning()[picked], settings.a4).toFixed(1));
    setText(els.advice, !source ? 'Ready' : allDone ? 'All six in tune' : 'Play a string');
  }
  els.advice.classList.toggle('ok', inTune || (allDone && !view));
  const colors = tones();
  [...els.strings.children].forEach((b, i) => {
    b.style.setProperty('--tone', colors[i]);
    b.classList.toggle('live', view?.string === i);
    b.classList.toggle('picked', picked === i);
    b.classList.toggle('tuned', tuned.has(i));
    b.setAttribute('aria-pressed', String(picked === i));
    b.setAttribute('aria-label', `String ${tuning().length - i}, ${noteLabel(tuning()[i])}${tuned.has(i) ? ', in tune' : ''}: hear it and tune only this one`);
  });
  setText(els.mode, picked === null ? 'Finds the string for you' : `Only ${noteLabel(tuning()[picked])} · tap it again for all`);
}

// ---------- Listening ----------

function read(now) {
  let found = null;
  if (source.awake && !source.awake()) audio.resume().catch(() => {}); // a call or Siri cut in: show nothing rather than a frozen note
  else if (now >= muteUntil) {
    source.read(buf);
    found = detect(buf, source.sampleRate);
  }
  const heard = tracker.push(found ? found.hz : null, now);
  if (!heard) {
    view = null;
    blockX = null;
    hold.reset();
  } else {
    const m = matchString(heard.hz, tuning(), settings.a4, picked);
    if (view && view.string !== m.string) blockX = null; // a new string: jump, don't slide across the board
    view = { ...m, hz: heard.hz, fresh: heard.fresh };
    if (heard.fresh) {
      if (hold.push(m.string, m.off, settings.window, now)) tuned.add(m.string);
      else if (Math.abs(m.off) > settings.window * 2) tuned.delete(m.string); // knocked out again
    } else hold.reset();
  }
  show();
}

function loop(now) {
  if (source) {
    if (now - lastRead >= UI.readMs) { lastRead = now; read(now); }
    if (view) {
      const to = column(view.off);
      blockX = blockX === null ? to : blockX + (to - blockX) * UI.glide;
    }
    if (now - lastFall >= UI.fallMs) {
      lastFall = now;
      trail.unshift(view?.fresh ? { col: Math.round(column(view.off)), string: view.string } : null);
      trail.length = Math.min(trail.length, UI.rows - 1);
    }
    draw();
  }
  requestAnimationFrame(loop);
}

function context() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audio || audio.state === 'closed') audio = new Ctx();
  if (audio.state !== 'running') audio.resume().catch(() => {});
  return audio;
}

function session(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* only Safari has it */ } }

async function openMic(mine) {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no mic API'), { name: 'none' });
  session('play-and-record');
  const ctx = context(); // inside the tap, or iPhones keep it silent
  // Phones clean up speech by default, which bends a guitar note: ask for the raw sound.
  const got = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  if (mine !== run) { got.getTracks().forEach((t) => t.stop()); return null; }
  if (!ctx) { got.getTracks().forEach((t) => t.stop()); throw new Error('no audio'); }
  stream = got;
  if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => { setTimeout(r, UI.resumeMs); })]);
  if (mine !== run) { got.getTracks().forEach((t) => t.stop()); return null; }
  if (ctx.state !== 'running') throw new Error('audio did not start'); // stop() turns the mic off
  const node = ctx.createMediaStreamSource(got);
  const tap = ctx.createAnalyser();
  tap.fftSize = PITCH.windowSize;
  const quiet = ctx.createGain(); // Safari only runs nodes that lead to the speaker: lead there at zero volume
  quiet.gain.value = 0;
  node.connect(tap).connect(quiet).connect(ctx.destination);
  got.getAudioTracks()[0].addEventListener('ended', () => { if (stream === got) stop(MIC_HELP.ended); });
  return { sampleRate: ctx.sampleRate, awake: () => ctx.state === 'running', read: (b) => tap.getFloatTimeDomainData(b), close: () => { node.disconnect(); tap.disconnect(); quiet.disconnect(); } };
}

async function start() {
  if (source || starting) return;
  starting = true;
  const mine = ++run;
  els.oBtn.disabled = els.listen.disabled = true;
  try {
    const s = typeof demoSource === 'function' ? demoSource(tuning().map((m) => midiToHz(m, settings.a4))) : await openMic(mine);
    if (!s) return;
    if (document.hidden) { s.close?.(); stop(); return; } // switched away while the permission prompt was up
    source = s;
    tuned = new Set();
    trail = [];
    tracker.reset();
    hold.reset();
    els.overlay.hidden = true;
    els.listen.textContent = 'Stop';
    navigator.wakeLock?.request('screen').then((w) => { if (source && mine === run) wake = w; else w.release(); }).catch(() => {}); // keep the screen on
    show();
  } catch (e) {
    if (mine === run) stop(MIC_HELP[e.name] ?? MIC_HELP.other);
  } finally {
    starting = false;
    els.oBtn.disabled = els.listen.disabled = false;
  }
}

function stop(message = '') {
  run++;
  source?.close?.();
  source = null;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  wake?.release().catch(() => {});
  wake = null;
  session('auto');
  view = null;
  blockX = null;
  tracker.reset();
  hold.reset();
  els.listen.textContent = 'Start';
  els.oTitle.textContent = message ? 'Can’t hear you' : 'Paused';
  els.oSub.textContent = message ? `${message} ${EARS_HELP}` : EARS_HELP;
  els.oBtn.textContent = message ? 'Try again' : 'Start';
  els.overlay.hidden = false;
  show();
  draw();
}

// ---------- Strings: tap to hear the note and tune only that one, tap again to go back to all ----------

let playing = null;
function silence() {
  if (!playing) return;
  try { playing.stop(); } catch { /* already over */ }
  playing = null;
}

function playTone(hz) {
  if (!source && !starting) session('playback'); // iPhone: heard even with the silent switch on
  const ctx = context();
  if (!ctx) return;
  silence();
  const T = UI.tone;
  const osc = ctx.createOscillator();
  const real = new Float32Array(T.harmonics.length + 1);
  const imag = new Float32Array(T.harmonics.length + 1);
  T.harmonics.forEach((a, i) => { imag[i + 1] = a; });
  osc.setPeriodicWave(ctx.createPeriodicWave(real, imag));
  osc.frequency.value = hz;
  const gain = ctx.createGain();
  const t = ctx.currentTime;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(T.level, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + T.seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.onended = () => { osc.disconnect(); gain.disconnect(); if (playing === osc) playing = null; };
  osc.start(t);
  osc.stop(t + T.seconds);
  playing = osc;
  muteUntil = performance.now() + T.seconds * 1000 + UI.toneTailMs;
}

function tapString(i) {
  if (picked === i) {
    picked = null;
    silence();
    muteUntil = Math.min(muteUntil, performance.now() + UI.toneTailMs);
  } else {
    picked = i;
    playTone(midiToHz(tuning()[i], settings.a4));
  }
  view = null;
  blockX = null;
  tracker.reset();
  hold.reset();
  show();
  draw();
}

function buildStrings() {
  els.strings.replaceChildren(...tuning().map((m, i) => {
    const b = el('button', 'string', noteName(m));
    b.type = 'button';
    b.addEventListener('click', () => tapString(i));
    return b;
  }));
}

// ---------- Settings sheet (Block Drop's: segmented rows and sliders, applied live) ----------

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function apply(changed) {
  store('set', SETTINGS.key, JSON.stringify(settings));
  sprites = new Map();
  if (changed !== 'finish') { // the target moved: earlier ticks no longer mean anything
    tuned = new Set();
    trail = [];
    hold.reset();
    view = null;
    blockX = null;
  }
  if (changed === 'tuning') { picked = null; silence(); muteUntil = Math.min(muteUntil, performance.now() + UI.toneTailMs); }
  if (changed === undefined || changed === 'tuning') buildStrings();
  show();
  layout();
}

function segRow(key) {
  const c = SETTINGS.choices[key];
  const row = el('div', 'set-row');
  const label = el('h3', 'set-label', c.heading);
  label.id = `set-${key}`;
  const seg = el('div', 'seg');
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', label.id);
  const blurb = el('p', 'set-blurb');
  const buttons = c.options.map((o) => {
    const b = el('button', 'seg-opt', o.label);
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.addEventListener('click', () => choose(o.id));
    return b;
  });
  const paint = () => c.options.forEach((o, i) => {
    const on = settings[key] === o.id;
    buttons[i].classList.toggle('on', on);
    buttons[i].setAttribute('aria-checked', String(on));
    buttons[i].tabIndex = on ? 0 : -1;
    if (on) blurb.textContent = o.note;
  });
  function choose(id) { if (settings[key] === id) return; settings = { ...settings, [key]: id }; paint(); apply(key); }
  seg.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const i = c.options.findIndex((o) => o.id === settings[key]);
    const j = Math.min(c.options.length - 1, Math.max(0, i + d));
    choose(c.options[j].id);
    buttons[j].focus();
  });
  seg.append(...buttons);
  paint();
  row.append(label, seg, blurb);
  return row;
}

function sliderRow(key) {
  const s = SETTINGS.sliders[key];
  const row = el('div', 'set-row');
  const head = el('div', 'set-head');
  const label = el('label', 'set-label', s.heading);
  label.htmlFor = `set-${key}`;
  const value = el('span', 'set-value', `${settings[key]}${s.unit}`);
  const range = el('input', 'set-range');
  Object.assign(range, { type: 'range', id: `set-${key}`, min: s.min, max: s.max, step: s.step, value: settings[key] });
  range.addEventListener('input', () => {
    settings = { ...settings, [key]: Number(range.value) };
    value.textContent = `${settings[key]}${s.unit}`;
    apply(key);
  });
  head.append(label, value);
  row.append(head, range, el('p', 'set-blurb', s.note));
  return row;
}

function openSheet() { els.scrim.hidden = false; els.done.focus(); }
function closeSheet() { els.scrim.hidden = true; els.gear.focus(); }

// ---------- Wiring ----------

els.oBtn.addEventListener('click', start);
els.listen.addEventListener('click', () => (source ? stop() : start()));
els.gear.addEventListener('click', openSheet);
els.done.addEventListener('click', closeSheet);
els.scrim.addEventListener('pointerdown', (e) => { if (e.target === els.scrim) closeSheet(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !els.scrim.hidden) closeSheet(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && source) stop(); }); // never listen in the background
addEventListener('resize', layout);
const retheme = () => { sprites = new Map(); show(); draw(); };
darkMq.addEventListener('change', retheme);
new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

els.sheetBody.replaceChildren(segRow('tuning'), sliderRow('window'), sliderRow('a4'), segRow('finish'));
els.oSub.textContent = 'Play a string and slide the block into the middle column.';
apply();
if (typeof demoSource === 'function') start();
requestAnimationFrame(loop);
