import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";

/** An entry of a zip archive: its name and its uncompressed data. */
export interface ZipEntry {
  readonly name: string;
  readonly data: Buffer;
}

interface StoredEntry {
  readonly name: string;
  readonly method: number;
  readonly compressed: Buffer;
}

const END_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const END_SIZE = 22;
const MAX_COMMENT = 0xffff;
const STORED = 0;
const DEFLATED = 8;
const ZIP64_MARKER = 0xffffffff;
const UTF8_NAMES = 0x0800;
const VERSION = 20;
const DOS_DATE_1980 = 0x21;

/**
 * Reads the entries of a zip archive, such as a Playwright trace, with their uncompressed data.
 *
 * @param archive - The bytes of the archive.
 * @returns The entries in the order of the central directory, or `undefined` for an archive this reader does not
 * support: one that is not a zip archive, uses ZIP64, is encrypted, is compressed with a method other than deflate or
 * holds an entry whose compressed data is damaged, such as one written when a run was stopped.
 */
export function readZip(archive: Buffer): ZipEntry[] | undefined {
  const stored = storedEntries(archive);
  try {
    return stored?.map((entry) => ({
      name: entry.name,
      data: entry.method === STORED ? entry.compressed : inflateRawSync(entry.compressed),
    }));
  } catch {
    return undefined;
  }
}

/**
 * Writes entries to a zip archive, compressing each with deflate.
 *
 * @param entries - The entries, in the order to write them.
 * @returns The bytes of the archive.
 */
export function writeZip(entries: readonly ZipEntry[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const compressed = deflateRawSync(entry.data);
    const crc = crc32(entry.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_SIGNATURE, 0);
    local.writeUInt16LE(VERSION, 4);
    local.writeUInt16LE(UTF8_NAMES, 6);
    local.writeUInt16LE(DEFLATED, 8);
    local.writeUInt16LE(DOS_DATE_1980, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL_SIGNATURE, 0);
    central.writeUInt16LE(VERSION, 4);
    central.writeUInt16LE(VERSION, 6);
    central.writeUInt16LE(UTF8_NAMES, 8);
    central.writeUInt16LE(DEFLATED, 10);
    central.writeUInt16LE(DOS_DATE_1980, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, compressed);
    centrals.push(central, name);
    offset += local.length + name.length + compressed.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(END_SIZE);
  end.writeUInt32LE(END_SIGNATURE, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

function endOfDirectory(archive: Buffer): number | undefined {
  const last = Math.max(0, archive.length - END_SIZE - MAX_COMMENT);
  for (let index = archive.length - END_SIZE; index >= last; index -= 1) {
    if (archive.readUInt32LE(index) === END_SIGNATURE) {
      return index;
    }
  }
  return undefined;
}

function storedEntries(archive: Buffer): StoredEntry[] | undefined {
  const end = archive.length >= END_SIZE ? endOfDirectory(archive) : undefined;
  if (end === undefined) {
    return undefined;
  }
  const count = archive.readUInt16LE(end + 10);
  let position = archive.readUInt32LE(end + 16);
  const entries: StoredEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    if (position + 46 > archive.length || archive.readUInt32LE(position) !== CENTRAL_SIGNATURE) {
      return undefined;
    }
    const flags = archive.readUInt16LE(position + 8);
    const method = archive.readUInt16LE(position + 10);
    const compressedSize = archive.readUInt32LE(position + 20);
    const size = archive.readUInt32LE(position + 24);
    const nameLength = archive.readUInt16LE(position + 28);
    const extraLength = archive.readUInt16LE(position + 30);
    const commentLength = archive.readUInt16LE(position + 32);
    const local = archive.readUInt32LE(position + 42);
    const name = archive.toString("utf8", position + 46, position + 46 + nameLength);
    const unsupported =
      (flags & 1) !== 0 ||
      (method !== STORED && method !== DEFLATED) ||
      [compressedSize, size, local].includes(ZIP64_MARKER);
    if (unsupported || local + 30 > archive.length || archive.readUInt32LE(local) !== LOCAL_SIGNATURE) {
      return undefined;
    }
    const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    if (start + compressedSize > archive.length) {
      return undefined;
    }
    entries.push({ name, method, compressed: archive.subarray(start, start + compressedSize) });
    position += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
