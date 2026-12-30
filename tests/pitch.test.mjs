// The part that matters: made-up strings in, the right note out, within a few cents.
import { test } from 'node:test';
import assert from 'node:assert';
import { PITCH, createHold, createTracker, detect } from '../src/pitch.mjs';
import { TUNINGS, centsOff, midiToHz, noteLabel } from '../src/notes.mjs';
import { pluck } from '../src/synth.mjs';

const RATES = [44100, 48000]; // iPhones and most Android phones
const LIMIT_CENTS = 2;
const n = PITCH.windowSize;

test('every string of every tuning reads within 2 cents, flat to sharp, early and late in the note', () => {
  for (const sampleRate of RATES) for (const [name, notes] of Object.entries(TUNINGS)) for (const midi of notes) {
    for (const off of [-45, -12, 0, 7, 45]) for (const at of [0.05, 0.5, 2]) {
      const got = detect(pluck({ hz: midiToHz(midi + off / 100), sampleRate, n, at }), sampleRate);
      assert.ok(got, `${name} ${noteLabel(midi)} ${off}c at ${at}s: heard nothing`);
      const err = centsOff(got.hz, midi) - off;
      assert.ok(Math.abs(err) < LIMIT_CENTS, `${name} ${noteLabel(midi)} ${off}c at ${sampleRate}: off by ${err.toFixed(2)} cents`);
    }
  }
});

test('no octave slip when a phone mic all but loses the low fundamental', () => {
  const cfg = { harmonics: [0.05, 1, 0.8, 0.5, 0.3], decay: 1, noise: 0.004, level: 0.1 };
  for (const midi of [38, 40, 45]) {
    const got = detect(pluck({ hz: midiToHz(midi), sampleRate: 48000, n, cfg }), 48000);
    assert.ok(got && Math.abs(centsOff(got.hz, midi)) < 5, `${noteLabel(midi)} read as ${got?.hz}`);
  }
});

test('no octave slip when the odd harmonics are weak', () => {
  for (const third of [0.05, 0.1, 0.2]) for (const midi of [38, 45, 50]) for (const sampleRate of RATES) {
    const cfg = { harmonics: [0.3, 1, third, 0.5, third / 2, 0.2], decay: 1, noise: 0.002, level: 0.1 };
    const got = detect(pluck({ hz: midiToHz(midi), sampleRate, n, cfg }), sampleRate);
    assert.ok(!got || Math.abs(centsOff(got.hz, midi)) < 5, `${noteLabel(midi)} with third at ${third} read as ${got?.hz}`);
  }
});

test('silence and hiss are not notes', () => {
  assert.equal(detect(new Float32Array(n), 48000), null);
  const cfg = { harmonics: [], decay: 1, noise: 0.1, level: 0 };
  for (let seed = 1; seed <= 20; seed++) assert.equal(detect(pluck({ hz: 1, sampleRate: 48000, n, cfg, seed }), 48000), null);
});

test('tracker: one odd reading is ignored, two in a row are a new string, and the note is held briefly', () => {
  const t = createTracker();
  t.push(110, 0);
  t.push(110.1, 50);
  assert.ok(t.push(220, 100).hz < 111, 'a single slip never shows');
  assert.ok(t.push(110, 150).hz < 111);
  t.push(147, 200);
  assert.equal(t.push(147, 250).hz, 147);
  assert.deepEqual(t.push(null, 500), { hz: 147, fresh: false });
  assert.equal(t.push(null, 5000), null);
});

test('a string counts as tuned only after it stays in the window', () => {
  const h = createHold();
  assert.equal(h.push(0, 2, 5, 0), false);
  assert.equal(h.push(0, 1, 5, 700), true);
  assert.equal(h.push(0, 9, 5, 750), false, 'drifted out');
  assert.equal(h.push(0, 1, 5, 800), false, 'starts over');
  assert.equal(h.push(1, 1, 5, 1500), false, 'another string starts its own count');
});
