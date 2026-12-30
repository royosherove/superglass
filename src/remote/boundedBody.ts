/**
 * Reads the body of an answer piece by piece and lets go of it as soon as it has more bytes than `most`: one that
 * never ends takes no more room than that. False where it has more, and where there is no body.
 */
async function readUpTo(response: Response, most: number, take: (piece: Uint8Array) => void): Promise<boolean> {
  if (response.body === null) return false
  const pieces = response.body.getReader()
  let bytes = 0
  for (let piece = await pieces.read(); !piece.done; piece = await pieces.read()) {
    bytes += piece.value.byteLength
    if (bytes > most) {
      void pieces.cancel().catch(() => undefined)
      return false
    }
    take(piece.value)
  }
  return true
}

/** The body of an answer as text. Null where it has more bytes than `most`, and where there is no body. */
export async function bodyUpTo(response: Response, most: number): Promise<string | null> {
  const letters = new TextDecoder()
  let text = ''
  const whole = await readUpTo(response, most, (piece) => (text += letters.decode(piece, { stream: true })))
  return whole ? text + letters.decode() : null
}

/** The body of an answer as bytes. Null where it has more of them than `most`, and where there is no body. */
export async function bytesUpTo(response: Response, most: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const read: Uint8Array[] = []
  if (!(await readUpTo(response, most, (piece) => read.push(piece)))) return null
  const together = new Uint8Array(read.reduce((length, piece) => length + piece.byteLength, 0))
  let at = 0
  for (const piece of read) {
    together.set(piece, at)
    at += piece.byteLength
  }
  return together
}
