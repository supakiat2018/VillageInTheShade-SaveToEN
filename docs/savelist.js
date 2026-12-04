/**
 * SER\0 parser + save.lst / .systemsave language inspector & patcher.
 * Runs 100% client-side in the browser.
 */

import { decodeYkcmp4, decodeYkcmp8, encodeYkcmp4, encodeYkcmp8, readYkcmpHeader } from './ykcmp.js';

export const GAME_LANGUAGES = [
  { id: 0, code: 'jp', name: '日本語 (Japanese)' },
  { id: 1, code: 'en', name: 'English' },
  { id: 2, code: 'fr', name: 'Français (French)' },
  { id: 3, code: 'es', name: 'Español (Spanish)' },
  { id: 4, code: 'tc', name: '繁體中文 (Traditional Chinese)' },
  { id: 5, code: 'ko', name: '한국어 (Korean)' },
  { id: 6, code: 'sc', name: '简体中文 (Simplified Chinese)' },
];

const COUNTED_TAGS = new Set([1, 3, 4]);
const CONTAINER_TAGS = new Set([2, 3, 4]);
const utf8Decoder = new TextDecoder('utf-8');

function readU32(buf, offset) {
  return (
    (buf[offset] |
      (buf[offset + 1] << 8) |
      (buf[offset + 2] << 16) |
      (buf[offset + 3] << 24)) >>>
    0
  );
}

function readI32(buf, offset) {
  return (
    buf[offset] |
    (buf[offset + 1] << 8) |
    (buf[offset + 2] << 16) |
    (buf[offset + 3] << 24)
  );
}

function writeI32(buf, offset, value) {
  buf[offset] = value & 0xff;
  buf[offset + 1] = (value >>> 8) & 0xff;
  buf[offset + 2] = (value >>> 16) & 0xff;
  buf[offset + 3] = (value >>> 24) & 0xff;
}

function readCString(buf, start, limit) {
  let end = start;
  while (end < limit && buf[end] !== 0) end++;
  return utf8Decoder.decode(buf.subarray(start, end));
}

/**
 * Minimal SER\0 tree parser over a Uint8Array slice.
 */
export function parseSer(data, baseOffset = 0) {
  if (
    data.length < 0x10 ||
    data[0] !== 0x53 || // 'S'
    data[1] !== 0x45 || // 'E'
    data[2] !== 0x52 || // 'R'
    data[3] !== 0x00
  ) {
    throw new Error('Not a valid SER\\0 block.');
  }

  const usedSize = readU32(data, 0x08);
  const namesOffset = readU32(data, 0x0c);

  const readName = (nameOffset) => readCString(data, namesOffset + nameOffset, usedSize);

  const readNode = (offset) => {
    const tag = data[offset];
    if (tag > 5) throw new Error(`Unknown SER tag ${tag} at 0x${offset.toString(16)}`);
    const nameOffset = readU32(data, offset + 1);
    const size = readU32(data, offset + 5);
    const counted = COUNTED_TAGS.has(tag);
    const ref = counted ? readU32(data, offset + 9) : -1;
    const body = offset + 9 + (counted ? 4 : 0);
    const end = body + size;
    return {
      offset,
      absOffset: baseOffset + offset,
      tag,
      name: readName(nameOffset),
      size,
      body,
      absBody: baseOffset + body,
      end,
      ref,
    };
  };

  const getChildren = (node) => {
    if (!CONTAINER_TAGS.has(node.tag)) return [];
    const kids = [];
    let cursor = node.body;
    while (cursor < node.end) {
      const child = readNode(cursor);
      kids.push(child);
      cursor = child.end;
    }
    if (cursor !== node.end) {
      throw new Error(`SER children overrun in ${node.name}`);
    }
    return kids;
  };

  const readValue = (node) => {
    if (node.tag === 5) {
      const len = readU32(data, node.body);
      const bytes = data.subarray(node.body + 4, node.body + 4 + len);
      const nul = bytes.indexOf(0);
      return utf8Decoder.decode(nul >= 0 ? bytes.subarray(0, nul) : bytes);
    }
    if (node.tag === 0) {
      if (node.size === 1) return (data[node.body] << 24) >> 24;
      if (node.size === 2) return ((data[node.body] | (data[node.body + 1] << 8)) << 16) >> 16;
      if (node.size === 4) return readI32(data, node.body);
      if (node.size === 8) {
        const lo = readU32(data, node.body);
        const hi = readI32(data, node.body + 4);
        return hi * 4294967296 + lo;
      }
    }
    return null;
  };

  const root = readNode(0x10);
  if (root.end !== namesOffset) {
    throw new Error('SER root node does not end at name table.');
  }

  return { data, usedSize, namesOffset, root, getChildren, readValue };
}

function findBytes(haystack, needle, from = 0) {
  outer: for (let i = from; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

/**
 * Map rotating save file number (1..15) to UI slot number (1..3).
 */
export function slotNumberForSaveIndex(saveIndex) {
  if (saveIndex >= 1 && saveIndex <= 5) return 1;
  if (saveIndex >= 6 && saveIndex <= 10) return 2;
  if (saveIndex >= 11 && saveIndex <= 15) return 3;
  return null;
}

/**
 * Parse a save.lst buffer (YKCMP type 4).
 */
export function parseSaveList(raw) {
  const dec = decodeYkcmp4(raw);
  const count = readU32(dec, 0);
  const SER_MAGIC = new Uint8Array([0x53, 0x45, 0x52, 0x00]);
  const entries = [];

  let pos = 4;
  for (let idx = 0; idx < count; idx++) {
    const saveIndex = readU32(dec, pos);
    const titleLen = readU32(dec, pos + 12);
    const titleStart = pos + 16;
    const title = readCString(dec, titleStart, titleStart + titleLen);

    // Locate the SER\0 payload for this entry right after the title + 5-byte flags/prefix
    const serPos = findBytes(dec, SER_MAGIC, titleStart + titleLen);
    if (serPos < 4) {
      throw new Error(`Could not locate SER block for entry #${idx + 1}.`);
    }
    const serLen = readU32(dec, serPos - 4);
    const ser = parseSer(dec.subarray(serPos, serPos + serLen), serPos);

    const fields = {};
    for (const child of ser.getChildren(ser.root)) {
      fields[child.name] = { node: child, value: ser.readValue(child) };
    }

    const langField = fields.languageID;
    if (!langField || langField.node.size !== 4) {
      throw new Error(`Entry #${idx + 1} is missing 4-byte languageID.`);
    }

    entries.push({
      entryIndex: idx + 1,
      saveIndex,
      slotNumber: slotNumberForSaveIndex(saveIndex),
      fileName: `save.${String(saveIndex).padStart(3, '0')}`,
      title,
      playerName: fields.playerName?.value ?? '',
      playTime: fields.playTime?.value ?? '',
      isGameStarted: fields.isGameStarted?.value ?? 0,
      isHororOffMode: fields.isHororOffMode?.value ?? 0,
      languageId: langField.value,
      languageBodyOffset: langField.node.absBody,
    });

    pos = serPos + serLen;
  }

  return { kind: 'save.lst', raw, dec, entries };
}

/**
 * Apply edited languageID values ({ entryIndex -> newLangId }) and re-encode save.lst.
 */
export function buildPatchedSaveList(parsed, updatedLanguages) {
  const buf = parsed.dec.slice();
  for (const entry of parsed.entries) {
    if (Object.prototype.hasOwnProperty.call(updatedLanguages, entry.entryIndex)) {
      const nextId = Number(updatedLanguages[entry.entryIndex]);
      if (!Number.isInteger(nextId) || nextId < 0 || nextId > 6) {
        throw new Error(`Invalid language ID: ${nextId}`);
      }
      writeI32(buf, entry.languageBodyOffset, nextId);
    }
  }
  return encodeYkcmp4(buf);
}

/**
 * Parse a .systemsave buffer (YKCMP type 8) to inspect setting 30001 (Display Language).
 */
export function parseSystemSave(raw) {
  const dec = decodeYkcmp8(raw);
  const ser = parseSer(dec, 0);
  if (ser.root.name !== 'SYSTEMSAVEDATA') {
    throw new Error(`Expected SYSTEMSAVEDATA, got ${ser.root.name}.`);
  }

  const rootKids = ser.getChildren(ser.root);
  const mapNode = rootKids.find((k) => k.name === 'gameSettingMap_');
  if (!mapNode) {
    throw new Error('Missing gameSettingMap_ in .systemsave.');
  }

  const mapKids = ser.getChildren(mapNode);
  let langNode = null;
  let langId = null;
  for (let i = 0; i < mapKids.length; i += 2) {
    const kVal = ser.readValue(mapKids[i]);
    if (kVal === 30001) {
      langNode = mapKids[i + 1];
      langId = ser.readValue(langNode);
      break;
    }
  }

  if (!langNode || langNode.size !== 4) {
    throw new Error('Could not find 4-byte setting 30001 (Display Language) in .systemsave.');
  }

  return {
    kind: '.systemsave',
    raw,
    dec,
    languageId: langId,
    languageBodyOffset: langNode.absBody,
  };
}

/**
 * Apply edited display language ID to .systemsave and re-encode as YKCMP type 8.
 */
export function buildPatchedSystemSave(parsed, nextLangId) {
  const id = Number(nextLangId);
  if (!Number.isInteger(id) || id < 0 || id > 6) {
    throw new Error(`Invalid language ID: ${id}`);
  }
  const buf = parsed.dec.slice();
  writeI32(buf, parsed.languageBodyOffset, id);
  return encodeYkcmp8(buf, parsed.raw.length);
}

/**
 * Auto-detect whether an uploaded file is save.lst (type 4) or .systemsave (type 8).
 */
export function inspectSaveFile(raw) {
  const header = readYkcmpHeader(raw);
  if (header.type === 4) {
    return parseSaveList(raw);
  }
  if (header.type === 8) {
    return parseSystemSave(raw);
  }
  throw new Error(`Unsupported YKCMP compression type: ${header.type}`);
}
