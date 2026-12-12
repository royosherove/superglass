/**
 * FOR TESTS ALONE: a zip that a case makes for itself, entry by entry, as a program writes one, and the pieces a
 * case needs to make one that lies.
 */
export interface Packed {
  name: string
  /** The entry's bytes as they lie in the zip. */
  bytes: Uint8Array
  /** How they are packed: 0 as they are (the default), 8 deflated. */
  packing?: number
  /** The entry's flags: bit 0 says it is encrypted. */
  flags?: number
  /** What the zip says the entry unpacks to. */
  says?: number
  /** What the directory says made the entry: its high byte is the system, 3 for Unix. */
  madeBy?: number
  /** The attributes the directory gives the entry: on Unix its mode is their high half. */
  attributes?: number
  /** The name in the entry's own head, where it is another than the directory's. */
  headName?: string
}

export const textBytes = (words: string): Uint8Array => new TextEncoder().encode(words)

/** Bytes packed as a zip packs them. */
export async function deflated(bytes: Uint8Array): Promise<Uint8Array> {
  const packed = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(packed).arrayBuffer())
}

/** An entry's own head, which stands before its bytes. */
function head(entry: Packed): Uint8Array {
  const name = textBytes(entry.headName ?? entry.name)
  const bytes = new Uint8Array(30 + name.length)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, 0x04034b50, true)
  view.setUint16(6, entry.flags ?? 0, true)
  view.setUint16(8, entry.packing ?? 0, true)
  view.setUint32(18, entry.bytes.length, true)
  view.setUint32(22, entry.says ?? 0, true)
  view.setUint16(26, name.length, true)
  bytes.set(name, 30)
  return bytes
}

/** An entry as the directory lists it: `at` is where its head begins. */
function listed(entry: Packed, at: number): Uint8Array {
  const name = textBytes(entry.name)
  const bytes = new Uint8Array(46 + name.length)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, 0x02014b50, true)
  view.setUint16(4, entry.madeBy ?? 0, true)
  view.setUint16(8, entry.flags ?? 0, true)
  view.setUint16(10, entry.packing ?? 0, true)
  view.setUint32(20, entry.bytes.length, true)
  view.setUint32(24, entry.says ?? 0, true)
  view.setUint16(28, name.length, true)
  view.setUint32(38, entry.attributes ?? 0, true)
  view.setUint32(42, at, true)
  bytes.set(name, 46)
  return bytes
}

/** The record at a zip's end: how many entries its directory lists, the directory's bytes and where it begins. */
export function endRecord(entries: number, bytes: number, at: number): Uint8Array {
  const end = new Uint8Array(22)
  const view = new DataView(end.buffer)
  view.setUint32(0, 0x06054b50, true)
  view.setUint16(8, entries, true)
  view.setUint16(10, entries, true)
  view.setUint32(12, bytes, true)
  view.setUint32(16, at, true)
  return end
}

const joined = (parts: Uint8Array[]): Uint8Array => {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}

/** The two halves of a zip before its end record: every entry with its head, and the directory. */
export function zipHalves(entries: Packed[]): { body: Uint8Array; directory: Uint8Array } {
  const body: Uint8Array[] = []
  const directory: Uint8Array[] = []
  let at = 0
  for (const entry of entries) {
    const own = head(entry)
    directory.push(listed(entry, at))
    body.push(own, entry.bytes)
    at += own.length + entry.bytes.length
  }
  return { body: joined(body), directory: joined(directory) }
}

/** A zip of these entries, as a program writes one, with the comment that it ends with where it has one. */
export function zipOf(entries: Packed[], comment: Uint8Array = new Uint8Array(0)): Blob {
  const { body, directory } = zipHalves(entries)
  const end = endRecord(entries.length, directory.length, body.length)
  new DataView(end.buffer).setUint16(20, comment.length, true)
  return new Blob([body, directory, end, comment] as Array<Uint8Array<ArrayBuffer>>)
}

/** A file that writes down every stretch of its bytes that is asked of it. */
export function watched(file: Blob): { file: Blob; asked: Array<[number, number]> } {
  const asked: Array<[number, number]> = []
  const slice = (from: number, to: number): Blob => {
    asked.push([from, to])
    return file.slice(from, to)
  }
  return { file: { size: file.size, slice } as unknown as Blob, asked }
}
