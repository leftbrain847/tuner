// Player settings: the gear sheet's choices and sliders. Pure (no DOM); stored as JSON in localStorage.
// Anything missing or unreadable falls back to the default, one setting at a time. Same shape as Block Drop's.

export const SETTINGS = {
  key: 'guitar-tuner.settings.v1',
  choices: {
    tuning: {
      heading: 'Tuning',
      options: [
        { id: 'standard', label: 'Standard', note: 'E A D G B E, thickest string first.' },
        { id: 'drop_d', label: 'Drop D', note: 'D A D G B E. Only the thickest string changes.' },
        { id: 'half_down', label: 'Half down', note: 'E♭ A♭ D♭ G♭ B♭ E♭. Every string a half step lower.' },
        { id: 'dadgad', label: 'DADGAD', note: 'D A D G A D.' },
      ],
      default: 'standard',
    },
    finish: {
      heading: 'Finish',
      options: [
        { id: 'matte', label: 'Matte', note: 'Solid blocks with a soft grain, like moulded plastic.' },
        { id: 'flat', label: 'Flat', note: 'Plain colour, no texture.' },
      ],
      default: 'matte',
    },
  },
  sliders: {
    window: { heading: 'In-tune window', min: 2, max: 10, step: 1, default: 5, unit: ' cents', note: 'How close counts as in tune. Smaller is stricter.' },
    a4: { heading: 'Concert pitch', min: 430, max: 450, step: 1, default: 440, unit: ' Hz', note: 'The A everything is measured from. Leave it at 440 unless you play along with something that differs.' },
  },
};

export function defaults() {
  const out = {};
  for (const [k, c] of Object.entries(SETTINGS.choices)) out[k] = c.default;
  for (const [k, s] of Object.entries(SETTINGS.sliders)) out[k] = s.default;
  return out;
}

export function clampSlider(key, v) {
  const s = SETTINGS.sliders[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) return s.default;
  const snapped = s.min + Math.round((v - s.min) / s.step) * s.step;
  return Math.min(s.max, Math.max(s.min, snapped));
}

export function parseSettings(raw) {
  const out = defaults();
  if (!raw) return out;
  let v;
  try { v = JSON.parse(raw); } catch { return out; }
  if (!v || typeof v !== 'object') return out;
  for (const [k, c] of Object.entries(SETTINGS.choices)) if (c.options.some((o) => o.id === v[k])) out[k] = v[k];
  for (const k of Object.keys(SETTINGS.sliders)) if (k in v) out[k] = clampSlider(k, v[k]);
  return out;
}
