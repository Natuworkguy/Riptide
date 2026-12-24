// ---------- Reading zip files: the packages office files, decks and spreadsheets are ----------
// ZipRead.open(bytes) reads a zip's directory and gives read(name) (the bytes, unpacked), xml(name) (the part as an
// XML document's root, or null when it is not there) and has(name). Stored and deflated parts are read; others are not.
const ZipRead = (() => {
  const dec = new TextDecoder();
  async function open(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let e = bytes.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('That file is not a package of parts (no zip directory in it)');
    const n = v.getUint16(e + 10, true), files = new Map(); let p = v.getUint32(e + 16, true);
    for (let i = 0; i < n && v.getUint32(p, true) === 0x02014b50; i++) {
      const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
      const name = dec.decode(bytes.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
      const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
      files.set(name, { method, data: bytes.subarray(start, start + csize) });
    }
    const read = async name => { const f = files.get(String(name).replace(/^\//, '')); if (!f) return null;
      if (f.method === 0) return f.data;
      if (f.method === 8) return new Uint8Array(await new Response(new Blob([f.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      throw new Error(`a part of the file is packed a way that cannot be read (${f.method})`); };
    const xml = async name => { const b = await read(name); if (!b) return null; const d = new DOMParser().parseFromString(dec.decode(b), 'application/xml');
      if (d.getElementsByTagName('parsererror').length) throw new Error(`a part of the file is broken (${name})`); return d.documentElement; };
    return { read, xml, has: n2 => files.has(String(n2).replace(/^\//, '')), names: () => [...files.keys()] };
  }
  return { open };
})();
