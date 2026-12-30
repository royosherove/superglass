/**
 * The body of an answer as text, read piece by piece and let go of as soon as it has more bytes than `most`: one
 * that never ends takes no more room than that. Null where it has more, and where there is no body.
 */
export async function bodyUpTo(response: Response, most: number): Promise<string | null> {
  if (response.body === null) return null
  const pieces = response.body.getReader()
  const letters = new TextDecoder()
  let text = ''
  let bytes = 0
  for (let piece = await pieces.read(); !piece.done; piece = await pieces.read()) {
    bytes += piece.value.byteLength
    if (bytes > most) {
      void pieces.cancel().catch(() => undefined)
      return null
    }
    text += letters.decode(piece.value, { stream: true })
  }
  return text + letters.decode()
}
