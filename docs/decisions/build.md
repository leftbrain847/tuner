# Build and design

- **One self-contained page (2026-12-29).** No server, no dependencies, nothing loaded, so a saved copy works offline. The homepage's "Save offline" button does the saving; a single file can't register its own service worker.
- **Block Drop's look.** Its style sheet, matte blocks, muted tones and settings sheet. The block sits left when flat and right when sharp (10 cents a column); past readings fall below it.
- **Pitch detection.** McLeod's normalised square difference in plain JS (`src/pitch.mjs`): the first peak close to the tallest (stops octave slips), then the same peak several cycles out for precision, after a gentle low-pass for hiss. Settings are in `PITCH` and `TRACK`.
- **Raw microphone.** Echo cancellation, noise suppression and auto gain are asked to be off, because they bend a held note. The mic stops when the page is hidden, and readings pause while a reference note plays.
- **Demo page.** `demo/tile.html` is the real page fed by `src/synth.mjs`, used only for the homepage picture and clip. A test checks it matches the source and that none of it ships in the real page.
- **After the independent review (2026-12-29).** The mic goes off if the page was hidden during the permission prompt; an interrupted audio session shows no note instead of a frozen one; the first-peak share went from 0.88 to 0.97 (octave slips on made-up odd-harmonic-poor strings fell from 78 to 14 of 1,500); more than 300 cents out asks "Right string?" instead of saying tighten.
