// Pitch detection (McLeod's normalised square difference) and the reading that the page shows. Pure: no DOM, no audio API.

export const PITCH = {
  windowSize: 4096, // samples per reading: about 85 ms at 48 kHz, seven cycles of a low E
  minHz: 62, // below a low D, above 60 Hz mains hum
  maxHz: 700,
  peakShare: 0.88, // take the first peak this close to the tallest one: this is what stops octave slips
  minClarity: 0.9, // 1 = a perfectly steady tone; speech and knocks sit lower
  minRms: 0.0015, // quieter than this is silence
  softenHz: 900, // fade out sound above this first: hiss and pick noise blur the peaks of a dying low string
  reach: 0.7, // and up to this share of the window: past it too little of the sound is left to compare
  maxCycles: 8, // measure across up to this many cycles: any error in placing a peak is shared between them
};

export function rms(buf) {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / buf.length);
}

// Returns { hz, clarity } or null when there is no clear note.
export function detect(buf, sampleRate, cfg = PITCH) {
  const n = buf.length;
  if (rms(buf) < cfg.minRms) return null;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += buf[i];
  mean /= n;
  const x = new Float32Array(n);
  let energy = 0;
  const k1 = 1 - Math.exp((-2 * Math.PI * cfg.softenHz) / sampleRate);
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < n; i++) {
    y1 += k1 * (buf[i] - mean - y1);
    y2 += k1 * (y1 - y2);
    x[i] = y2;
    energy += 2 * y2 * y2;
  }
  const maxLag = Math.min(n >> 1, Math.ceil(sampleRate / cfg.minHz) + 1);
  const minLag = Math.max(2, Math.floor(sampleRate / cfg.maxHz));
  const d = new Float32Array(maxLag + 1);
  d[0] = 1;
  let m = energy;
  for (let lag = 1; lag <= maxLag; lag++) {
    m -= x[lag - 1] * x[lag - 1] + x[n - lag] * x[n - lag];
    let r = 0;
    for (let i = 0; i < n - lag; i++) r += x[i] * x[i + lag];
    d[lag] = m > 0 ? (2 * r) / m : 0;
  }
  // One peak per positive hump, ignoring the hump around lag 0.
  const peaks = [];
  let lag = 1;
  while (lag < maxLag && d[lag] > 0) lag++;
  while (lag < maxLag) {
    while (lag < maxLag && d[lag] <= 0) lag++;
    let top = -1;
    while (lag < maxLag && d[lag] > 0) {
      if (lag >= minLag && d[lag] > d[lag - 1] && d[lag] >= d[lag + 1] && (top < 0 || d[lag] > d[top])) top = lag;
      lag++;
    }
    if (top > 0) peaks.push(top);
  }
  if (!peaks.length) return null;
  const tallest = Math.max(...peaks.map((p) => d[p]));
  const p = peaks.find((q) => d[q] >= cfg.peakShare * tallest);
  const first = refine((l) => d[l], p);
  if (first.clarity < cfg.minClarity) return null;
  // The same peak repeats every cycle. Walk out to the furthest one that fits and divide.
  const at = (l) => {
    let r = 0;
    let e = 0;
    for (let i = 0; i < n - l; i++) { r += x[i] * x[i + l]; e += x[i] * x[i] + x[i + l] * x[i + l]; }
    return e > 0 ? (2 * r) / e : 0;
  };
  let period = first.lag;
  for (let k = 2; k <= cfg.maxCycles && (k + 0.5) * period < n * cfg.reach; k++) {
    let l = Math.round(k * period);
    let steps = Math.ceil(period / 20);
    while (steps-- > 0 && at(l + 1) > at(l)) l++;
    while (steps-- > 0 && at(l - 1) > at(l)) l--;
    const next = refine(at, l);
    if (next.clarity < cfg.minClarity) break;
    period = next.lag / k;
  }
  return { hz: sampleRate / period, clarity: first.clarity };
}

// Parabola through a peak and its neighbours: a fraction of a sample matters on the high strings.
function refine(f, l) {
  const [a, b, c] = [f(l - 1), f(l), f(l + 1)];
  const bend = a - 2 * b + c;
  const shift = bend < 0 ? Math.max(-1, Math.min(1, (0.5 * (a - c)) / bend)) : 0;
  return { lag: l + shift, clarity: Math.min(1, b - 0.25 * (a - c) * shift) };
}

export const TRACK = {
  size: 5, // readings in the running median
  jumpCents: 60, // a bigger change is a new note, not a wobble
  jumpCount: 2, // and it must repeat before it is believed
  holdMs: 1200, // keep showing the last note this long after it fades
  tunedMs: 600, // stay inside the window this long to count as tuned
};

const cents = (a, b) => 1200 * Math.log2(a / b);

// Smooths readings: a running median, one-off jumps ignored, the last note held for a moment after it fades.
export function createTracker(cfg = TRACK) {
  let recent = [];
  let odd = [];
  let lastAt = -Infinity;
  const median = () => [...recent].sort((p, q) => p - q)[recent.length >> 1];
  return {
    push(hz, now) {
      if (hz === null) {
        if (now - lastAt > cfg.holdMs) { recent = []; odd = []; return null; }
        return recent.length ? { hz: median(), fresh: false } : null;
      }
      if (recent.length && Math.abs(cents(hz, median())) > cfg.jumpCents) {
        odd.push(hz);
        if (odd.length < cfg.jumpCount) return { hz: median(), fresh: false };
        recent = odd;
        odd = [];
      } else {
        recent.push(hz);
        odd = [];
        if (recent.length > cfg.size) recent.shift();
      }
      lastAt = now;
      return { hz: median(), fresh: true };
    },
    reset() { recent = []; odd = []; lastAt = -Infinity; },
  };
}

// True once the pitch has stayed inside the window for tunedMs. Changing string or drifting out starts over.
export function createHold(cfg = TRACK) {
  let since = null;
  let on = null;
  return {
    push(string, off, windowCents, now) {
      if (string === null || Math.abs(off) > windowCents) { since = null; on = null; return false; }
      if (string !== on) { on = string; since = now; }
      return now - since >= cfg.tunedMs;
    },
    reset() { since = null; on = null; },
  };
}
