// Notes, tunings and which string a pitch belongs to. Pure: no DOM.

export const NOTES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

// MIDI note numbers, thickest string first.
export const TUNINGS = {
  standard: [40, 45, 50, 55, 59, 64], // E A D G B E
  drop_d: [38, 45, 50, 55, 59, 64], // D A D G B E
  half_down: [39, 44, 49, 54, 58, 63], // every string a half step down
  dadgad: [38, 45, 50, 55, 57, 62], // D A D G A D
};

export const noteName = (midi) => NOTES[((midi % 12) + 12) % 12];
export const noteLabel = (midi) => `${noteName(midi)}${Math.floor(midi / 12) - 1}`;
export const midiToHz = (midi, a4 = 440) => a4 * 2 ** ((midi - 69) / 12);
export const hzToMidi = (hz, a4 = 440) => 69 + 12 * Math.log2(hz / a4);
export const centsOff = (hz, midi, a4 = 440) => 100 * (hzToMidi(hz, a4) - midi);

// The string being tuned: the picked one, or the closest in pitch. off is in cents (minus = flat, tighten).
export function matchString(hz, tuning, a4 = 440, picked = null) {
  let string = picked;
  if (string === null) {
    string = 0;
    for (let i = 1; i < tuning.length; i++) {
      if (Math.abs(centsOff(hz, tuning[i], a4)) < Math.abs(centsOff(hz, tuning[string], a4))) string = i;
    }
  }
  return { string, off: centsOff(hz, tuning[string], a4) };
}

export const FAR_CENTS = 300; // this far out is as likely the wrong string, and over-tightening one can snap it

export function advice(off, windowCents) {
  if (Math.abs(off) > FAR_CENTS) return 'Far off. Right string?';
  if (Math.abs(off) <= windowCents) return 'In tune';
  return off < 0 ? 'Tighten' : 'Loosen';
}
