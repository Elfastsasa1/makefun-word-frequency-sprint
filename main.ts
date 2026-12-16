// Top-10 word frequency sprint — make.fun program/v1 entry.
// Reads the case text from MAKEFUN_INPUT_DIR (or /input) and writes the answer to
// MAKEFUN_OUTPUT_DIR (or /output). Pure Node.js standard library.
//
// Method: the whole file is read into one buffer with a sentinel byte appended, so the
// scanner never needs a bounds test. Words are found by walking the bytes once; the
// FNV-1a hash of each word is accumulated during that same walk. Each word is then
// looked up in an open-addressing table whose slots pack (id, hash, offset, length) so
// a probe touches a single cache line; the words themselves are compared byte for byte
// on every hit, so no two different words can ever be merged. Counts live in a dense
// Int32Array indexed by id. The ten best are kept with an insertion list ordered by
// count descending, then by the bytes of the word ascending (a prefix sorts first).

import { closeSync, fstatSync, openSync, readSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const TOP = 10;
const STRIDE = 4;

function pickCase(dir) {
  const names = readdirSync(dir);
  for (let k = 0; k < names.length; k++) {
    if (names[k].endsWith('.in')) return names[k];
  }
  return names[0];
}

function loadCase(path) {
  const fd = openSync(path, 'r');
  try {
    const size = fstatSync(fd).size;
    const bytes = Buffer.allocUnsafe(size + 1);
    let got = 0;
    while (got < size) {
      const n = readSync(fd, bytes, got, size - got, got);
      if (n <= 0) break;
      got += n;
    }
    bytes[got] = 32;
    return { bytes, size: got };
  } finally {
    closeSync(fd);
  }
}

function solve(bytes, size) {
  const text = new Uint8Array(bytes.buffer, bytes.byteOffset, size + 1);

  let capacity = 1 << 13;
  let mask = capacity - 1;
  let slots = new Int32Array(capacity * STRIDE);
  let counts = new Int32Array(1 << 13);
  let countRoom = 1 << 13;
  let distinct = 0;

  let at = 0;
  while (at < size) {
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

  const before = (aStart, aLength, bStart, bLength) => {
    const limit = aLength < bLength ? aLength : bLength;
    for (let k = 0; k < limit; k++) {
      const x = text[aStart + k];
      const y = text[bStart + k];
      if (x !== y) return x < y;
    }
    return aLength < bLength;
  };

  for (let q = 0; q < capacity; q++) {
    const from = q * STRIDE;
    const id = slots[from];
    if (id === 0) continue;
    const count = counts[id - 1];
    const start = slots[from + 2];
    const length = slots[from + 3];
    if (kept === TOP) {
      const last = bestCount[TOP - 1];
      if (count < last) continue;
      if (count === last && !before(start, length, bestStart[TOP - 1], bestLength[TOP - 1])) continue;
    }
    let pos = kept < TOP ? kept++ : TOP - 1;
    bestStart[pos] = start;
    bestLength[pos] = length;
    bestCount[pos] = count;
    while (pos > 0) {
      const above = bestCount[pos - 1];
      if (bestCount[pos] > above || (bestCount[pos] === above && before(bestStart[pos], bestLength[pos], bestStart[pos - 1], bestLength[pos - 1]))) {
        const tStart = bestStart[pos - 1]; bestStart[pos - 1] = bestStart[pos]; bestStart[pos] = tStart;
        const tLength = bestLength[pos - 1]; bestLength[pos - 1] = bestLength[pos]; bestLength[pos] = tLength;
        const tCount = bestCount[pos - 1]; bestCount[pos - 1] = bestCount[pos]; bestCount[pos] = tCount;
        pos--;
      } else {
        break;
      }
    }
  }

  let answer = '';
  for (let k = 0; k < kept; k++) {
    answer += bytes.toString('latin1', bestStart[k], bestStart[k] + bestLength[k]) + ' ' + bestCount[k] + '\n';
  }
  return answer;
}

const caseName = pickCase(INPUT_DIR);
const loaded = loadCase(join(INPUT_DIR, caseName));
writeFileSync(join(OUTPUT_DIR, caseName.replace(/\.in$/, '') + '.out'), solve(loaded.bytes, loaded.size));
