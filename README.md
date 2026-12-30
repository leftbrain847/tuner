# Guitar Tuner

A guitar tuner in one self-contained page: play a string and slide the block into the middle column. The look is Block Drop's.

- Finds the string for you, or tap a string to hear its note and tune only that one (tap again for all).
- Standard, Drop D, half step down and DADGAD; concert pitch 430 to 450 Hz; in-tune window 2 to 10 cents.
- Sound is read on the device and never recorded or sent. The page loads nothing, so a saved copy works offline.

## Run
```
node scripts/build.mjs        # writes dist/guitar-tuner.html and demo/tile.html (Node 22+, no dependencies)
python3 -m http.server 8000   # then open http://localhost:8000/dist/guitar-tuner.html
```
Browsers only allow the microphone on https or localhost.

## Test
```
node --test
```
Made-up plucked strings go through the real detector: every string of every tuning must read within 2 cents.

## Deployed
- Live: https://leftbrain847.github.io/november_sprint/2026-12-29-guitar-tuner.html
- Day snapshot: `snapshots/2026-12-29 - Guitar Tuner.html` (public) (frozen; never edited)
- Living version: none yet; the first later change creates `live/Guitar Tuner.html`
- Homepage picture and clip: `demo/tile.html`, the same page fed made-up strings (a robot browser has no guitar), played by `demo/clip.json`

## Ship a sprint day
Set `project` in `sprint.config.json`, then freeze the day's page:
```
node scripts/snapshot.mjs <page.html>            # private
node scripts/snapshot.mjs <page.html> --public   # opts in to the public sprint site
```
Commit `snapshots/` and merge the PR to `main` the same day, before midnight ET: the index's nightly refresh reads only `main`, so a snapshot left in an open PR is a lost day. Then prove it landed from an index_engine checkout: `python tools/check_day.py OWNER/REPO --project "Project" --public` must say `OK`. Public pages still have to pass the refresh's UAT and secret scan.

After the day, changes refresh the living version instead (never a new snapshot):
```
node scripts/snapshot.mjs <page.html> --live    # live/<Project>.html; the homepage tile opens it
```
