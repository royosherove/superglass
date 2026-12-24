import type { Fault } from './provider'

/** A place that a speech service may be asked at. */
export interface Address {
  host: string
  port: number
}

/** What one request of a service carries. */
export interface Asked {
  method?: 'GET' | 'POST'
  headers?: Record<string, string>
  body?: string
  signal?: AbortSignal
}

/** Makes one request of a speech service: the answer as it came, or the fault where none came. */
export type Ask = (url: string, asked?: Asked) => Promise<Response | Fault>

/** How long a speech service may leave this server waiting: for an answer to begin, and between two pieces of a sound. */
export const ANSWER_MS = 10_000
/** The largest page of voices that is read: the app is told 200 voices of a page, and this is ten thousand bytes for each. */
export const MOST_PAGE_BYTES = 2 * 1024 * 1024

const USUAL_PORT: Record<string, number> = { http: 80, https: 443 }

/**
 * True where the address is written, to the letter, as a place of the list: the scheme, then its host and port.
 * Another spelling of a listed machine is not on the list, and neither is a name and a password before the host.
 */
function listed(url: string, addresses: readonly Address[]): boolean {
  const written = /^(https?):\/\/([^/?#]*)/.exec(url)
  if (written === null) return false
  const [, scheme, place] = written
  return addresses.some(({ host, port }) => place === `${host}:${port}` || (place === host && port === USUAL_PORT[scheme]))
}

/**
 * The one reader of an answer that is read whole: its JSON, within so many bytes, counted as they come. A body
 * over the bound is not read to its end; that, a body that breaks off, what is no JSON and a body that is a text
 * are the fault `failed`.
 */
export async function jsonWithin(answer: Response, mostBytes: number): Promise<unknown> {
  const failed: Fault = 'failed'
  if (answer.body === null) return failed
  const pieces: Uint8Array[] = []
  let bytes = 0
  try {
    // Leaving the loop cancels what is left of the body.
    for await (const piece of answer.body) {
      bytes += piece.length
      if (bytes > mostBytes) return failed
      pieces.push(piece)
    }
    const said: unknown = JSON.parse(Buffer.concat(pieces).toString('utf8'))
    // A fault is said by the code of a service, never by its body: a body that is a text is not the word of one.
    return typeof said === 'string' ? failed : said
  } catch {
    return failed
  }
}

/**
 * The one function that makes a request of a speech service. It calls the places it was made for and no other:
 * anything else is refused before a connection is opened. It follows no redirect, ends with the signal of its
 * caller, and gives up where no answer has begun within `boundMs`; the sound that follows an answer may take longer.
 */
export function askOnly(addresses: readonly Address[], boundMs: number, wrapped: typeof fetch = fetch): Ask {
  return async (url, { signal, ...asked } = {}) => {
    if (!listed(url, addresses)) return 'failed'
    const late = new AbortController()
    const bound = setTimeout(() => late.abort(), boundMs)
    try {
      const answer = await wrapped(url, { ...asked, redirect: 'manual', signal: signal === undefined ? late.signal : AbortSignal.any([signal, late.signal]) })
      if (answer.status < 300 || answer.status >= 400) return answer
      late.abort()
      return 'failed'
    } catch {
      return signal?.aborted ? 'failed' : 'no-answer'
    } finally {
      clearTimeout(bound)
    }
  }
}
