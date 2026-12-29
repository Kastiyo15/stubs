// Reads chosen files out of a ZIP, on this device and without a library.
const BAD = "This ZIP couldn’t be read. Download it again and don’t open it first.";
export async function unzip(buffer, wanted, most = 60 * 1024 * 1024) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer);
  let end = -1;
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 65557); i--) if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw Error(BAD);
  const count = view.getUint16(end + 10, true), out = new Map();
  let at = view.getUint32(end + 16, true), total = 0;
  if (count === 0xffff || at === 0xffffffff) throw Error(BAD);
  try {
    for (let i = 0; i < count; i++) {
      if (view.getUint32(at, true) !== 0x02014b50) throw Error(BAD);
      const flags = view.getUint16(at + 8, true), method = view.getUint16(at + 10, true), packed = view.getUint32(at + 20, true), named = view.getUint16(at + 28, true), local = view.getUint32(at + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + named)).replace(/\\/g, "/");
      at += 46 + named + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
      if (name.endsWith("/") || !wanted(name)) continue;
      if (flags & 1 || (method !== 0 && method !== 8)) throw Error(BAD);
      const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true), data = bytes.subarray(from, from + packed);
      if (data.length !== packed) throw Error(BAD);
      const parts = [];
      const keep = (part) => { total += part.length; if (total > most) throw Error("This ZIP is too large to read here."); parts.push(part); };
      if (method === 0) keep(data);
      else {
        if (typeof DecompressionStream !== "function") throw Error("This browser can’t open ZIP files. Update it, or unzip the export and import its CSV files one at a time.");
        const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
        for (let r = await reader.read(); !r.done; r = await reader.read()) keep(r.value);
      }
      out.set(name, new TextDecoder().decode(await new Blob(parts).arrayBuffer()));
    }
  } catch (error) {
    // Reading past the end of a damaged file, or data that won't unpack.
    throw error instanceof RangeError || error instanceof TypeError ? Error(BAD) : error;
  }
  return out;
}
