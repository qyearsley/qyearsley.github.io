# Ideas

Feature ideas that nobody has committed to yet. Defects and debt go in
`improvements.md`.

## Dropped

- Ningbo tone sandhi machine (2026-09-24): no checked source for the rules.
  Reopen only with a source or a Ningbo speaker.
- Knights and knaves solver (2026-09-26): built and removed; see
  `git show 6a51ded`.

## Input methods (IMEs)

Noted 2026-12-09, from reading a book on the history of Chinese input methods.
The `chinese/` tools cover encoding (`encoding-explorer.html`), pinyin
abbreviations and tones, but nothing on how people type characters. Facts about
the methods below are from memory and need checking against a source before a
page states them.

The families, roughly: phonetic (pinyin; Zhuyin, also called Bopomofo),
shape-based (Cangjie; Wubi), and handwriting or stroke input. The owner only
knows pinyin input, so the first goal is to learn the others.

- **Typing tutor with a real working IME.** Type with pinyin first, then try
  Zhuyin, Cangjie and Wubi in the same page, with short lessons and drills. A
  working method, not a mock-up. This is the owner's request. It needs a code
  table per method (code to characters, ranked by frequency). Open: which
  data, and its licence. Unihan may carry Cangjie codes (to check); Wubi tables
  are probably the hardest to source cleanly.
- **One character, four codes.** Pick a character and see the key sequence that
  types it in each method, with the keystroke count. Same data as the tutor, and
  small enough to build first.
- **Collision explorer.** How many characters share one code in each method, and
  what the candidate window does about it. Explains why an IME ranks by
  frequency.
- **How a pinyin IME picks a sentence.** A lattice of the ways a run of
  syllables can split into words, scored by word frequency, with the best path
  highlighted. Edit a weight and watch the sentence change.
- **Shape codes, visualized.** Break a character into the parts Cangjie or Wubi
  use. Could link to the decomposition data behind the Encoding Explorer.
- **History strip.** From the Chinese typewriter, with its tray of thousands of
  type, to code-based input. Needs a source for every date; none are recorded
  here.

A terminal version of the tutor is sketched in the `fun-learning` repo's
`docs/ideas.md`.

## A playful Chinese page

`chinese/` has two interactive tools, three reference tables and four notes,
but nothing to practice with. A small tone quiz or "guess the reading" page
could reuse the tone-table data, in the size and style of `truth-tables.html`.
Noted on 2026-10-21 from a review of page balance.

## Times Trail: optional speed scoring

An opt-in mode that scores how fast a correct answer is, for a player who wants
a challenge. The game already measures thinking time per answer but never shows
it. Keep it off by default and keep it out of the mastery model, so a slow
answer never costs progress. Owner idea, 2026-11-18.

## Traditional Chinese

A Traditional version of the `/zh/` pages. Two options, not decided:

- Keep the files in Simplified, and convert to Traditional in the browser for a
  visitor who picks 繁體. Needs a Simplified-to-Traditional converter (the hard,
  one-to-many direction), likely OpenCC.
- Write the files in Traditional, and convert to Simplified in the browser with
  `chinese/tradsimp.js`. Simplified readers see a flash of Traditional, and
  the pages keep mainland words.

Either way, the URLs stay the same, passages about a glyph (homophones) need a
skip marker, and text written at runtime needs its own conversion. Owner idea,
2026-11-19.
