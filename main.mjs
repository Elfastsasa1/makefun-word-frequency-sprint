// Top-10 word frequency sprint — make.fun program/v1 entry.
// Reads the case text from MAKEFUN_INPUT_DIR (or /input) and writes the answer to
// MAKEFUN_OUTPUT_DIR (or /output). Pure Node.js standard library, no dependencies.
//
// Method: the whole file is read into one buffer with a sentinel byte appended, so the
// scanner never needs a bounds test. Words are found by walking the bytes once; the
// FNV-1a hash of each word is accumulated during that same walk. Each word is then
// looked up in an open-addressing table whose slots pack (id, hash, offset, length) so
// a probe touches a single cache line; the words themselves are compared byte for byte
// on every hit, so no two different words can ever be merged. Counts live in a dense
// Int32Array indexed by id. The ten best are kept in an insertion list ordered by
// count descending, then by the bytes of the word ascending (a prefix sorts first).

import { closeSync, fstatSync, openSync, readSync, readdirSync, writeFileSync } from 'node:fs';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const TOP = 10;
const STRIDE = 4;

// The single case file of the input directory: the first name ending in .in.
const names = readdirSync(INPUT_DIR);
let caseName = names[0];
for (let k = 0; k < names.length; k++) {
  if (names[k].endsWith('.in')) { caseName = names[k]; break; }
}

const handle = openSync(INPUT_DIR + '/' + caseName, 'r');
const size = fstatSync(handle).size;
const bytes = Buffer.allocUnsafe(size + 1);
let filled = 0;
while (filled < size) {
  const got = readSync(handle, bytes, filled, size - filled, filled);
  if (got <= 0) break;
  filled += got;
}
closeSync(handle);
bytes[filled] = 32;
const text = new Uint8Array(bytes.buffer, bytes.byteOffset, filled + 1);

// The table starts at 131,072 slots (2 MiB) and doubles only if a text ever holds more
// than 65,536 distinct words, so the hidden-scale texts never pay for a rehash.
let capacity = 1 << 17;
let mask = capacity - 1;
let slots = new Int32Array(capacity * STRIDE);
let counts = new Int32Array(1 << 16);
let countRoom = 1 << 16;
let distinct = 0;

let at = 0;
while (at < filled) {
  let byte = text[at];
  if (byte < 97 || byte > 122) { at++; continue; }
  const begin = at;
  let hash = 2166136261;
  do {
    hash = Math.imul(hash ^ byte, 16777619);
    byte = text[++at];
  } while (byte >= 97 && byte <= 122);
  const length = at - begin;

  let slot = (((hash >>> 11) ^ hash) & mask) * STRIDE;
  for (;;) {
    const id = slots[slot];
    if (id === 0) {
      const fresh = ++distinct;
      slots[slot] = fresh;
      slots[slot + 1] = hash;
      slots[slot + 2] = begin;
      slots[slot + 3] = length;
      if (fresh === countRoom) {
        countRoom *= 2;
        const wider = new Int32Array(countRoom);
        wider.set(counts);
        counts = wider;
      }
      counts[fresh - 1] = 1;
      if (distinct * 2 > capacity) {
        const old = slots;
        const oldCapacity = capacity;
        capacity *= 2;
        mask = capacity - 1;
        const wider = new Int32Array(capacity * STRIDE);
        for (let q = 0; q < oldCapacity; q++) {
          const from = q * STRIDE;
          const moved = old[from];
          if (moved === 0) continue;
          const movedHash = old[from + 1];
          let to = (((movedHash >>> 11) ^ movedHash) & mask) * STRIDE;
          while (wider[to] !== 0) to = (to + STRIDE) & (capacity * STRIDE - 1);
          wider[to] = moved;
          wider[to + 1] = movedHash;
          wider[to + 2] = old[from + 2];
          wider[to + 3] = old[from + 3];
        }
        slots = wider;
      }
      break;
    }
    if (slots[slot + 1] === hash && slots[slot + 3] === length) {
      const other = slots[slot + 2];
      let same = 0;
      while (same < length && text[other + same] === text[begin + same]) same++;
      if (same === length) { counts[id - 1]++; break; }
    }
    slot = (slot + STRIDE) & (capacity * STRIDE - 1);
  }
}

const bestStart = new Int32Array(TOP);
const bestLength = new Int32Array(TOP);
const bestCount = new Int32Array(TOP);
let kept = 0;

for (let q = 0; q < capacity; q++) {
  const from = q * STRIDE;
  const id = slots[from];
  if (id === 0) continue;
  const count = counts[id - 1];
  const start = slots[from + 2];
  const length = slots[from + 3];
  let swap = true;
  if (kept === TOP) {
    const last = bestCount[TOP - 1];
    if (count < last) continue;
    if (count === last) {
      const limit = length < bestLength[TOP - 1] ? length : bestLength[TOP - 1];
      let k = 0;
      while (k < limit && text[start + k] === text[bestStart[TOP - 1] + k]) k++;
      const mine = k < limit ? text[start + k] : -1;
      const theirs = k < limit ? text[bestStart[TOP - 1] + k] : -1;
      if (mine > theirs || (mine === theirs && length >= bestLength[TOP - 1])) swap = false;
    }
  }
  if (!swap) continue;
  let pos = kept < TOP ? kept++ : TOP - 1;
  bestStart[pos] = start;
  bestLength[pos] = length;
  bestCount[pos] = count;
  while (pos > 0) {
    const above = bestCount[pos - 1];
    let better = bestCount[pos] > above;
    if (!better && bestCount[pos] === above) {
      const a = bestStart[pos], al = bestLength[pos];
      const b = bestStart[pos - 1], bl = bestLength[pos - 1];
      const limit = al < bl ? al : bl;
      let k = 0;
      while (k < limit && text[a + k] === text[b + k]) k++;
      better = k < limit ? text[a + k] < text[b + k] : al < bl;
    }
    if (!better) break;
    const tStart = bestStart[pos - 1]; bestStart[pos - 1] = bestStart[pos]; bestStart[pos] = tStart;
    const tLength = bestLength[pos - 1]; bestLength[pos - 1] = bestLength[pos]; bestLength[pos] = tLength;
    const tCount = bestCount[pos - 1]; bestCount[pos - 1] = bestCount[pos]; bestCount[pos] = tCount;
    pos--;
  }
}

let answer = '';
for (let k = 0; k < kept; k++) {
  answer += bytes.toString('latin1', bestStart[k], bestStart[k] + bestLength[k]) + ' ' + bestCount[k] + '\n';
}
writeFileSync(OUTPUT_DIR + '/' + caseName.replace(/\.in$/, '') + '.out', answer);
