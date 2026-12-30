// The homepage demo's stand-in for a microphone: made-up strings, each starting out of tune and being brought in.
// Bundled only into demo/tile.html, never into the real page. The readings still go through the real detector.
import { pluck } from './synth.mjs';

export const DEMO = { sampleRate: 48000, stringMs: 2600, settleMs: 1300, starts: [-38, 32, -26, 40, -34, 24] };

export function demoSource(freqs) {
  const began = performance.now();
  return {
    sampleRate: DEMO.sampleRate,
    read(buf) {
      const t = performance.now() - began;
      const i = Math.min(freqs.length - 1, Math.floor(t / DEMO.stringMs));
      const into = t - i * DEMO.stringMs;
      const left = Math.max(0, 1 - into / DEMO.settleMs);
      const off = DEMO.starts[i] * left * left;
      buf.set(pluck({ hz: freqs[i] * 2 ** (off / 1200), sampleRate: DEMO.sampleRate, n: buf.length, at: 0.1 + (into % DEMO.stringMs) / 4000 }));
    },
  };
}
