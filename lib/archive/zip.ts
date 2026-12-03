/** Store-mode ZIP64: streaming originals needs neither compression nor a full-file buffer. */
export interface ZipEntry {
  name: string;
  stream: () => Promise<AsyncIterable<Uint8Array>>;
}
const table = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  table[n] = c >>> 0;
}
export function zipEntryName(input: string, used: Set<string>): string {
  const base =
    input
      .normalize("NFC")
      .replace(/[\\/\x00-\x1f\x7f<>:"|?*]/g, "_")
      .replace(/^\.+/, "_")
      .replace(/[. ]+$/, "")
      .slice(0, 200) || "file";
  const dot = base.lastIndexOf("."),
    stem = dot > 0 ? base.slice(0, dot) : base,
    ext = dot > 0 ? base.slice(dot) : "";
  let name = base,
    n = 2;
  while (used.has(name.toLowerCase())) name = `${stem} (${n++})${ext}`;
  used.add(name.toLowerCase());
  return name;
}
function header(size: number) {
  return Buffer.alloc(size);
}
export async function* zip64(entries: ZipEntry[]): AsyncGenerator<Uint8Array> {
  let offset = 0n;
  const directory: Array<{
      name: Buffer;
      size: bigint;
      crc: number;
      offset: bigint;
    }> = [],
    used = new Set<string>();
  for (const entry of entries) {
    const name = Buffer.from(zipEntryName(entry.name, used)),
      start = offset,
      h = header(30),
      extra = header(20);
    h.writeUInt32LE(0x04034b50);
    h.writeUInt16LE(45, 4);
    h.writeUInt16LE(0x0808, 6);
    h.writeUInt16LE(0x21, 12);
    h.writeUInt32LE(0xffffffff, 18);
    h.writeUInt32LE(0xffffffff, 22);
    h.writeUInt16LE(name.length, 26);
    h.writeUInt16LE(extra.length, 28);
    extra.writeUInt16LE(1);
    extra.writeUInt16LE(16, 2);
    yield h;
    yield name;
    yield extra;
    offset += BigInt(h.length + name.length + extra.length);
    let crc = 0xffffffff,
      size = 0n;
    for await (const chunk of await entry.stream()) {
      for (const byte of chunk) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
      size += BigInt(chunk.length);
      offset += BigInt(chunk.length);
      yield chunk;
    }
    crc = (crc ^ 0xffffffff) >>> 0;
    const descriptor = header(24);
    descriptor.writeUInt32LE(0x08074b50);
    descriptor.writeUInt32LE(crc, 4);
    descriptor.writeBigUInt64LE(size, 8);
    descriptor.writeBigUInt64LE(size, 16);
    yield descriptor;
    offset += 24n;
    directory.push({ name, size, crc, offset: start });
  }
  const centralStart = offset;
  for (const e of directory) {
    const h = header(46),
      extra = header(28);
    h.writeUInt32LE(0x02014b50);
    h.writeUInt16LE(45, 4);
    h.writeUInt16LE(45, 6);
    h.writeUInt16LE(0x0808, 8);
    h.writeUInt16LE(0x21, 14);
    h.writeUInt32LE(e.crc, 16);
    h.writeUInt32LE(0xffffffff, 20);
    h.writeUInt32LE(0xffffffff, 24);
    h.writeUInt16LE(e.name.length, 28);
    h.writeUInt16LE(extra.length, 30);
    h.writeUInt32LE(0xffffffff, 42);
    extra.writeUInt16LE(1);
    extra.writeUInt16LE(24, 2);
    extra.writeBigUInt64LE(e.size, 4);
    extra.writeBigUInt64LE(e.size, 12);
    extra.writeBigUInt64LE(e.offset, 20);
    yield h;
    yield e.name;
    yield extra;
    offset += BigInt(h.length + e.name.length + extra.length);
  }
  const end = header(56),
    locator = header(20),
    legacy = header(22),
    count = BigInt(directory.length);
  end.writeUInt32LE(0x06064b50);
  end.writeBigUInt64LE(44n, 4);
  end.writeUInt16LE(45, 12);
  end.writeUInt16LE(45, 14);
  end.writeBigUInt64LE(count, 24);
  end.writeBigUInt64LE(count, 32);
  end.writeBigUInt64LE(offset - centralStart, 40);
  end.writeBigUInt64LE(centralStart, 48);
  locator.writeUInt32LE(0x07064b50);
  locator.writeBigUInt64LE(offset, 8);
  locator.writeUInt32LE(1, 16);
  legacy.writeUInt32LE(0x06054b50);
  legacy.writeUInt16LE(0xffff, 8);
  legacy.writeUInt16LE(0xffff, 10);
  legacy.writeUInt32LE(0xffffffff, 12);
  legacy.writeUInt32LE(0xffffffff, 16);
  yield end;
  yield locator;
  yield legacy;
}
