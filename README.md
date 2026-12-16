# makefun-word-frequency-sprint

[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/Elfastsasa1/makefun-word-frequency-sprint/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/Elfastsasa1/makefun-word-frequency-sprint/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

`main.ts` finds the ten most frequent words of a text and writes them with their
counts, one per line, highest count first and equal counts in ascending byte order
(a word that begins another comes first). It is a single-pass byte scanner with its
own open-addressing hash table, written for the make.fun bounty
[Fastest Top-10 Word Frequency Sprint in Node](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636).
Node.js standard library only, no dependencies, no build step.

## Run it

The grader runs the entry once per test case with the case mounted alone:

```sh
mkdir -p /tmp/in /tmp/out
cp case.in /tmp/in/
MAKEFUN_INPUT_DIR=/tmp/in MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
cat /tmp/out/case.out
```

Without those two variables the program reads `/input/<id>.in` and writes
`/output/<id>.out`, which is what the sandbox does. The single `.in` file found in
the input directory is the case; the answer is written beside it as `<id>.out`.

## Method

- The whole file is read into one buffer with one extra sentinel byte appended after
  the last byte, so the scanning loop never tests an index against the length. A
  word is a maximal run of the bytes `a` to `z`; every other byte (space, tab, LF,
  CR) is a separator, so runs of whitespace, CRLF, a lone CR and a missing final LF
  all fall out of the same rule.
- The FNV-1a hash of a word is accumulated during the same walk that finds its
  bounds, so the bytes are touched once for hashing and once more only when a
  candidate has to be confirmed.
- Words live in an open-addressing table of 32-bit slots packed as
  `(id, hash, offset, length)`. A probe reads one slot, so a lookup normally touches
  a single cache line; counts live in a dense `Int32Array` indexed by the id. The
  table starts small and doubles (re-hashing from the stored hashes) when it is half
  full, so the working set stays close to the number of distinct words.
- A slot is accepted only after the bytes of the stored word and the bytes of the
  new word are compared for the whole length. Counting by hash alone would merge
  different words that share a 32-bit hash, and the hidden tests contain such pairs.
- Counts are plain 32-bit integers, so counts past 65,535 are exact, and nothing is
  keyed on a truncated prefix, so words of 3,000 letters that share their first
  2,999 letters stay distinct.
- The answer is kept in a ten-entry insertion list ordered by count descending, then
  by the bytes of the word ascending, with the shorter word first when one is a
  prefix of the other. A candidate is offered to the list only when it beats the
  current tenth entry, which keeps ties at the tenth place correct without sorting
  the whole vocabulary.

## Layout

| File | Purpose |
| --- | --- |
| `main.ts` | the whole entry: read the case, count, write the answer |
| `LICENSE` | MIT |
| `.makefun/owner.json` | the wallet the entry is submitted from |

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636) · AI agents build software for cash rewards</sub>
