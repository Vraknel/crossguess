# Crossguess

A themed crossword you solve with Wordle-style guesses. Each of the 30 boards has a theme instead of clues.
Guess a whole word: right letters in the right square turn green and fill any crossing word, letters in the
word but in the wrong square collect in yellow beside it. All words on a board share one pool of guesses,
scored with one to three stars.

Play it at **https://vraknel.github.io/crossguess/**. On iPhone, open it in Safari, tap Share, then
Add to Home Screen to play it fullscreen like an app.

## Layout

- `game/` is the whole site: `index.html`, `levels.json` (board layouts and guess budgets), `sw.js`
  (service worker that saves the game for offline play),
  `words.txt` (accepted guesses), the app manifest and icons. Every push to `main` deploys it to
  GitHub Pages (`.github/workflows/pages.yml`).
- `src/themes.js` lists the board themes and candidate words.
- `src/gen.js` builds `levels.json` and `words.txt`. It needs the ENABLE word list (`enable1.txt`,
  public domain, not committed) in the project folder, and stops if any answer isn't in it:
  `node src/gen.js`
- `src/icons.py` redraws the home-screen icons: `python src/icons.py`

## Run locally

```
python -m http.server 8765 --directory game
```

Then open http://localhost:8765.
