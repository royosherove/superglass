const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
/** What stands around the data of a chunk: its length and its name before, its sum behind. */
const AROUND = 12

/**
 * Whether bytes are one whole PNG with sides of 1 to `mostSide` pixels: its chunks follow one another from the first,
 * which says the size, to the last, with a picture among them and nothing behind. The sums of the chunks are not
 * reckoned: whoever draws the picture does that.
 */
export function isWholePng(bytes: Uint8Array, mostSide: number): boolean {
  if (!SIGNATURE.every((byte, at) => bytes[at] === byte)) return false
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const side = (at: number): boolean => view.getUint32(at) >= 1 && view.getUint32(at) <= mostSide
  let pictured = false
  for (let at = SIGNATURE.length; at + AROUND <= bytes.length; ) {
    const length = view.getUint32(at)
    const end = at + AROUND + length
    if (end > bytes.length) return false
    const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8))
    const first = at === SIGNATURE.length
    if (first !== (name === 'IHDR')) return false
    if (first && !(length === 13 && side(at + 8) && side(at + 12))) return false
    if (name === 'IEND') return pictured && length === 0 && end === bytes.length
    pictured ||= name === 'IDAT' && length > 0
    at = end
  }
  return false
}
