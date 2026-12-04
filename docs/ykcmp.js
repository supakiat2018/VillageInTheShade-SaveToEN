/**
 * YKCMP_V1 container codec for Village in the Shade (Honogurashi no Niwa).
 * Runs 100% client-side in the browser.
 *
 * Header (20 bytes, little-endian):
 *   0x00  char[8]  "YKCMP_V1"
 *   0x08  u32      compression type: 4 = YKCMP LZ77 (save.lst), 8 = raw LZ4 block (.systemsave / save.00N)
 *   0x0c  u32      end offset of compressed stream (header + compressed bytes)
 *   0x10  u32      decompressed byte length
 */

export const YKCMP_MAGIC = 'YKCMP_V1';
export const YKCMP_HEADER_SIZE = 0x14;
const MAX_DECOMPRESSED_SIZE = 64 * 1024 * 1024;

function readU32(buf, offset) {
  return (
    (buf[offset] |
      (buf[offset + 1] << 8) |
      (buf[offset + 2] << 16) |
      (buf[offset + 3] << 24)) >>>
    0
  );
}

function writeU32(buf, offset, value) {
  buf[offset] = value & 0xff;
  buf[offset + 1] = (value >>> 8) & 0xff;
  buf[offset + 2] = (value >>> 16) & 0xff;
  buf[offset + 3] = (value >>> 24) & 0xff;
}

export function readYkcmpHeader(raw) {
  if (!(raw instanceof Uint8Array) || raw.length < YKCMP_HEADER_SIZE) {
    throw new Error('File is too small to be a YKCMP_V1 container.');
  }
  for (let i = 0; i < YKCMP_MAGIC.length; i++) {
    if (raw[i] !== YKCMP_MAGIC.charCodeAt(i)) {
      throw new Error('Not a YKCMP_V1 file.');
    }
  }
  const type = readU32(raw, 0x08);
  const end = readU32(raw, 0x0c);
  const size = readU32(raw, 0x10);
  if (end < YKCMP_HEADER_SIZE || end > raw.length) {
    throw new Error(`Invalid compressed end offset: ${end}`);
  }
  if (size > MAX_DECOMPRESSED_SIZE) {
    throw new Error(`Decompressed size too large: ${size}`);
  }
  return { type, end, size };
}

/**
 * Decode YKCMP_V1 type 4 (used by save.lst).
 * Matches village.exe (0x1408fc960) which uses memcpy/memmove semantics.
 */
export function decodeYkcmp4(raw) {
  const { type, end, size } = readYkcmpHeader(raw);
  if (type !== 4) {
    throw new Error(`Expected YKCMP type 4, got ${type}`);
  }
  const out = new Uint8Array(size);
  let i = YKCMP_HEADER_SIZE;
  let o = 0;

  while (o < size && i < end) {
    const t = raw[i++];
    if (t < 0x80) {
      if (i + t > end || o + t > size) {
        throw new Error('YKCMP4 literal out of bounds.');
      }
      out.set(raw.subarray(i, i + t), o);
      i += t;
      o += t;
    } else {
      let len;
      let dist;
      if (t < 0xc0) {
        len = ((t >> 4) & 3) + 1;
        dist = (t & 0x0f) + 1;
      } else if (t < 0xe0) {
        if (i >= end) throw new Error('YKCMP4 2-byte ref truncated.');
        const b2 = raw[i++];
        len = (t & 0x1f) + 2;
        dist = b2 + 1;
      } else {
        if (i + 1 >= end) throw new Error('YKCMP4 3-byte ref truncated.');
        const b2 = raw[i++];
        const b3 = raw[i++];
        len = (((t & 0x1f) << 4) | (b2 >> 4)) + 3;
        dist = (((b2 & 0x0f) << 8) | b3) + 1;
      }
      if (dist > o || o + len > size) {
        throw new Error(`YKCMP4 back-reference out of bounds (dist=${dist}, len=${len}, o=${o}).`);
      }
      // Match village.exe memcpy/copyWithin behavior
      out.copyWithin(o, o - dist, o - dist + len);
      o += len;
    }
  }

  if (o !== size) {
    throw new Error(`YKCMP4 decompressed length mismatch: ${o} !== ${size}`);
  }
  return out;
}

/**
 * Encode YKCMP_V1 type 4 (used by save.lst).
 * Enforces len <= dist so there are zero overlapping back-references,
 * matching village.exe's memcpy decoder.
 */
export function encodeYkcmp4(data) {
  const n = data.length;
  const out = [];
  let lits = [];

  const flushLits = () => {
    let idx = 0;
    while (idx < lits.length) {
      const chunkLen = Math.min(0x7f, lits.length - idx);
      out.push(chunkLen);
      for (let k = 0; k < chunkLen; k++) {
        out.push(lits[idx + k]);
      }
      idx += chunkLen;
    }
    lits = [];
  };

  let i = 0;
  while (i < n) {
    let bestLen = 0;
    let bestDist = 0;
    const maxDist = Math.min(i, 4096);

    for (let dist = 1; dist <= maxDist; dist++) {
      // CRITICAL: len <= dist avoids overlapping memcpy in village.exe
      const maxLen = Math.min(514, n - i, dist);
      let l = 0;
      while (l < maxLen && data[i - dist + l] === data[i + l]) {
        l++;
      }
      if (l > bestLen) {
        bestLen = l;
        bestDist = dist;
        if (bestLen === maxLen) break;
      }
    }

    if (bestLen >= 3) {
      flushLits();
      if (bestLen <= 4 && bestDist <= 16) {
        out.push(0x80 | ((bestLen - 1) << 4) | (bestDist - 1));
      } else if (bestLen <= 33 && bestDist <= 256) {
        out.push(0xc0 | (bestLen - 2));
        out.push(bestDist - 1);
      } else {
        const l = Math.min(bestLen, 514) - 3;
        const d = bestDist - 1;
        out.push(0xe0 | (l >> 4));
        out.push(((l & 0x0f) << 4) | (d >> 8));
        out.push(d & 0xff);
        bestLen = l + 3;
      }
      i += bestLen;
    } else if (bestLen === 2 && bestDist <= 16) {
      flushLits();
      out.push(0x80 | ((2 - 1) << 4) | (bestDist - 1));
      i += 2;
    } else {
      lits.push(data[i]);
      i++;
    }
  }
  flushLits();

  const totalLen = YKCMP_HEADER_SIZE + out.length;
  const result = new Uint8Array(totalLen);
  for (let k = 0; k < YKCMP_MAGIC.length; k++) {
    result[k] = YKCMP_MAGIC.charCodeAt(k);
  }
  writeU32(result, 0x08, 4);
  writeU32(result, 0x0c, totalLen);
  writeU32(result, 0x10, n);
  result.set(out, YKCMP_HEADER_SIZE);

  // Self-verify roundtrip
  const check = decodeYkcmp4(result);
  if (check.length !== n) {
    throw new Error('YKCMP4 roundtrip length verification failed.');
  }
  for (let k = 0; k < n; k++) {
    if (check[k] !== data[k]) {
      throw new Error(`YKCMP4 roundtrip mismatch at byte ${k}.`);
    }
  }
  return result;
}

/**
 * Decode YKCMP_V1 type 8 (raw LZ4 block used by .systemsave and save.00N).
 */
export function decodeYkcmp8(raw) {
  const { type, end, size } = readYkcmpHeader(raw);
  if (type !== 8) {
    throw new Error(`Expected YKCMP type 8, got ${type}`);
  }
  const out = new Uint8Array(size);
  let i = YKCMP_HEADER_SIZE;
  let o = 0;

  while (i < end) {
    const token = raw[i++];
    let litLen = token >>> 4;
    if (litLen === 15) {
      let extra = 255;
      while (extra === 255) {
        if (i >= end) throw new Error('LZ4 literal length out of bounds.');
        extra = raw[i++];
        litLen += extra;
      }
    }
    if (i + litLen > end || o + litLen > size) {
      throw new Error('LZ4 literal data out of bounds.');
    }
    out.set(raw.subarray(i, i + litLen), o);
    i += litLen;
    o += litLen;
    if (i >= end) break;

    if (i + 2 > end) throw new Error('LZ4 match offset truncated.');
    const offset = raw[i] | (raw[i + 1] << 8);
    i += 2;
    if (offset === 0 || offset > o) {
      throw new Error(`Invalid LZ4 match offset: ${offset}`);
    }

    let matchLen = token & 0x0f;
    if (matchLen === 15) {
      let extra = 255;
      while (extra === 255) {
        if (i >= end) throw new Error('LZ4 match length out of bounds.');
        extra = raw[i++];
        matchLen += extra;
      }
    }
    matchLen += 4;
    if (o + matchLen > size) {
      throw new Error('LZ4 match output out of bounds.');
    }
    for (let k = 0; k < matchLen; k++) {
      out[o + k] = out[o - offset + k];
    }
    o += matchLen;
  }

  if (o !== size) {
    throw new Error(`LZ4 decompressed length mismatch: ${o} !== ${size}`);
  }
  return out;
}

function writeLz4LengthExt(out, len) {
  if (len < 15) return;
  let rem = len - 15;
  while (rem >= 255) {
    out.push(255);
    rem -= 255;
  }
  out.push(rem);
}

/**
 * Encode YKCMP_V1 type 8 (raw LZ4 block), keeping the original padded file length.
 */
export function encodeYkcmp8(data, originalLength) {
  const n = data.length;
  const out = [];
  const HASH_BITS = 17;
  const table = new Int32Array(1 << HASH_BITS).fill(-1);
  const matchLimit = n - 5;
  const searchLimit = n - 12;

  let anchor = 0;
  let i = 0;

  while (i < searchLimit) {
    const seq =
      (data[i] | (data[i + 1] << 8) | (data[i + 2] << 16) | (data[i + 3] << 24)) >>> 0;
    const hash = Math.imul(seq, 2654435761) >>> (32 - HASH_BITS);
    const cand = table[hash];
    table[hash] = i;

    if (
      cand < 0 ||
      i - cand > 0xffff ||
      data[cand] !== data[i] ||
      data[cand + 1] !== data[i + 1] ||
      data[cand + 2] !== data[i + 2] ||
      data[cand + 3] !== data[i + 3]
    ) {
      i++;
      continue;
    }

    let len = 4;
    while (i + len < matchLimit && data[cand + len] === data[i + len]) {
      len++;
    }

    const litLen = i - anchor;
    const tokenIdx = out.length;
    out.push(Math.min(litLen, 15) << 4);
    writeLz4LengthExt(out, litLen);
    for (let k = anchor; k < i; k++) {
      out.push(data[k]);
    }

    const dist = i - cand;
    out.push(dist & 0xff);
    out.push((dist >>> 8) & 0xff);
    out[tokenIdx] |= Math.min(len - 4, 15);
    writeLz4LengthExt(out, len - 4);

    const nextStart = i + 1;
    i += len;
    const hashStop = Math.min(i - 4, searchLimit);
    for (let p = nextStart; p < hashStop; p++) {
      const pSeq =
        (data[p] | (data[p + 1] << 8) | (data[p + 2] << 16) | (data[p + 3] << 24)) >>> 0;
      table[Math.imul(pSeq, 2654435761) >>> (32 - HASH_BITS)] = p;
    }
    anchor = i;
  }

  const tailLitLen = n - anchor;
  out.push(Math.min(tailLitLen, 15) << 4);
  writeLz4LengthExt(out, tailLitLen);
  for (let k = anchor; k < n; k++) {
    out.push(data[k]);
  }

  const end = YKCMP_HEADER_SIZE + out.length;
  const targetLen = Math.max(end, originalLength || end);
  const result = new Uint8Array(targetLen);
  for (let k = 0; k < YKCMP_MAGIC.length; k++) {
    result[k] = YKCMP_MAGIC.charCodeAt(k);
  }
  writeU32(result, 0x08, 8);
  writeU32(result, 0x0c, end);
  writeU32(result, 0x10, n);
  result.set(out, YKCMP_HEADER_SIZE);

  // Self-verify roundtrip
  const check = decodeYkcmp8(result);
  for (let k = 0; k < n; k++) {
    if (check[k] !== data[k]) {
      throw new Error(`YKCMP8 roundtrip mismatch at byte ${k}.`);
    }
  }
  return result;
}
