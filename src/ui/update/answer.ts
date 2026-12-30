/** The longest that the page waits for the answer, from the question to the last byte, in milliseconds. */
export const ANSWER_WITHIN_MS = 10_000
/**
 * The most bytes of an answer that are read: 16 KB. What a server answers is a few hundred, and with what is new
 * in five releases, six lines of 160 letters each and three bytes a letter, less than this.
 */
export const ANSWER_MOST_BYTES = 16 * 1024

/**
 * `GET /api/update` of the page's own server as it came, or null: no answer within the time, a refusal, an
 * answer of more bytes than the most, or one that is no JSON. The question sends nothing. The answer is read
 * piece by piece and let go of as soon as it is too long, so one that never ends takes neither time nor room.
 */
export async function readAnswer(): Promise<unknown> {
  const bound = new AbortController()
  const timer = setTimeout(() => bound.abort(), ANSWER_WITHIN_MS)
  try {
    const response = await fetch('/api/update', { cache: 'no-store', signal: bound.signal })
    if (!response.ok || response.body === null) return null
    const pieces = response.body.getReader()
    const letters = new TextDecoder()
    let text = ''
    let bytes = 0
    for (let piece = await pieces.read(); !piece.done; piece = await pieces.read()) {
      bytes += piece.value.byteLength
      if (bytes > ANSWER_MOST_BYTES) {
        void pieces.cancel().catch(() => undefined)
        return null
      }
      text += letters.decode(piece.value, { stream: true })
    }
    return JSON.parse(text + letters.decode()) as unknown
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
