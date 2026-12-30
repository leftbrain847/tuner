import { test } from 'node:test';
import assert from 'node:assert';
import { TUNINGS, advice, centsOff, matchString, midiToHz, noteLabel } from '../src/notes.mjs';
import { SETTINGS, defaults, parseSettings } from '../src/settings.mjs';

test('standard tuning has the textbook pitches', () => {
  const want = [82.41, 110, 146.83, 196, 246.94, 329.63];
  TUNINGS.standard.forEach((m, i) => assert.ok(Math.abs(midiToHz(m) - want[i]) < 0.01));
  const names = (t) => TUNINGS[t].map(noteLabel).join(' ');
  assert.equal(names('standard'), 'E2 A2 D3 G3 B3 E4');
  assert.equal(names('drop_d'), 'D2 A2 D3 G3 B3 E4');
  assert.equal(names('half_down'), 'E♭2 A♭2 D♭3 G♭3 B♭3 E♭4');
  assert.equal(names('dadgad'), 'D2 A2 D3 G3 A3 D4');
});

test('finds the closest string, or sticks to the picked one', () => {
  assert.equal(matchString(112, TUNINGS.standard).string, 1);
  assert.equal(matchString(320, TUNINGS.standard).string, 5);
  const m = matchString(112, TUNINGS.standard, 440, 0);
  assert.equal(m.string, 0);
  assert.ok(m.off > 500);
});

test('flat means tighten, sharp means loosen', () => {
  assert.equal(advice(-20, 5), 'Tighten');
  assert.equal(advice(20, 5), 'Loosen');
  assert.equal(advice(-5, 5), 'In tune');
  assert.match(advice(-500, 5), /Right string/, 'never says tighten when it may be the wrong string');
});

test('concert pitch moves every target', () => assert.ok(Math.abs(centsOff(432, 69, 432)) < 1e-9));

test('every tuning on offer exists, and bad saved settings fall back one at a time', () => {
  for (const o of SETTINGS.choices.tuning.options) assert.equal(TUNINGS[o.id].length, 6);
  assert.deepEqual(parseSettings('{oops'), defaults());
  assert.deepEqual(parseSettings('{"tuning":"dadgad","window":99,"a4":"x","finish":"glitter"}'), { ...defaults(), tuning: 'dadgad', window: 10 });
});
