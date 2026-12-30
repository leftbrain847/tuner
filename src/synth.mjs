// A made-up plucked string: harmonics that fade, the high ones first, over a little noise. Used by the tests and by the
// homepage demo page. It never ships in the real page.

export const PLUCK = { harmonics: [0.5, 1, 0.7, 0.45, 0.3, 0.2, 0.12, 0.08], decay: 1.1, noise: 0.004, level: 0.12 };

// n samples of a string at hz, starting `at` seconds after the pluck.
export function pluck({ hz, sampleRate, n, at = 0.1, cfg = PLUCK, seed = 1 }) {
  const out = new Float32Array(n);
  let s = seed >>> 0 || 1;
  for (let i = 0; i < n; i++) {
    const t = at + i / sampleRate;
    let v = 0;
    cfg.harmonics.forEach((a, k) => { v += a * Math.exp(-cfg.decay * (k + 1) * 0.5 * t) * Math.sin(2 * Math.PI * hz * (k + 1) * t + k * 0.7); });
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    out[i] = cfg.level * v + cfg.noise * (s / 2 ** 31 - 1);
  }
  return out;
}
