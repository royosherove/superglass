import { bodyUpTo } from '../../remote/boundedBody'

/** The longest that the page waits for the answer, from the question to the last byte, in milliseconds. */
export const ANSWER_WITHIN_MS = 10_000
/**
 * The most bytes of an answer that are read: 32 KB. What a server answers is a few hundred, and with what is new
 * in five releases, six lines of 160 letters each and three bytes a letter, and the end of an update that failed,
 * with a line that names two long folders, less than this.
 */
export const ANSWER_MOST_BYTES = 32 * 1024

/**
 * `GET /api/update` of the page's own server as it came, or null: no answer within the time, a refusal, an
 * answer of more bytes than the most, or one that is no JSON. The question sends nothing.
 */
export async function readAnswer(): Promise<unknown> {
  const bound = new AbortController()
  const timer = setTimeout(() => bound.abort(), ANSWER_WITHIN_MS)
  try {
    const response = await fetch('/api/update', { cache: 'no-store', signal: bound.signal })
    const text = response.ok ? await bodyUpTo(response, ANSWER_MOST_BYTES) : null
    return text === null ? null : (JSON.parse(text) as unknown)
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
