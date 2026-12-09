import { variableValue, variableWritten } from '../../../src/api/variables.mjs'
import type { HearingAbout, Where } from '../../../src/voice/about'

/**
 * The Whisper program this server passes speech to. Its address is THE SERVER'S SETTING, never a request's: the
 * variable `SUPERGLASS_HEAR_URL`. Unset on a server that listens on loopback alone it is whisper.cpp's own
 * (`whisper-server` answers on 127.0.0.1:8080 at `/inference`); unset on a server that listens wider, nothing
 * hears. The server starts no program.
 *
 * Two doors, by the address's path: `/v1/audio/transcriptions` (speaches, and what follows OpenAI's API:
 * multipart `file` and `model`, the model from `SUPERGLASS_HEAR_MODEL`) and whisper.cpp's (multipart `file` and
 * `response_format=json`), whose path a person may have changed with `--inference-path`. Both answer a JSON
 * object with a `text`; whisper.cpp refuses with `{"error": …}`.
 */

export const HEAR_URL = variableWritten('HEAR_URL')
export const HEAR_MODEL = variableWritten('HEAR_MODEL')
const WHISPER_CPP = 'http://127.0.0.1:8080/inference'
const TRANSCRIPTIONS = '/v1/audio/transcriptions'
/** How long the program has for one stretch, and for saying that it is there. */
const ANSWER_MS = 60_000
const PROBE_MS = 2000

const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/i

interface Program {
  about(): Promise<HearingAbout>
  /** The words of a stretch; 'gone' when nothing answers at the address, 'refused' when the program did not write it down. */
  hear(wav: Buffer): Promise<{ text: string } | 'gone' | 'refused'>
}

/** The program's address as the server is set up, or null when nothing hears. */
function addressFrom(env: NodeJS.ProcessEnv, loopbackOnly: boolean): URL | null {
  const told = variableValue(env, 'HEAR_URL')?.trim()
  if (!told) return loopbackOnly ? new URL(WHISPER_CPP) : null
  try {
    const address = new URL(told)
    return address.protocol === 'http:' || address.protocol === 'https:' ? address : null
  } catch {
    return null
  }
}

/**
 * Where the program stands, worked out and never a fixed word: "this machine" only when the server listens on
 * loopback alone AND the program's address is loopback; "the server" when the server listens wider; "another
 * machine", with the host's name alone, whenever the program's address is not loopback.
 */
export function whereOf(address: URL, loopbackOnly: boolean): { where: Where; host?: string } {
  if (!LOOPBACK.test(address.hostname)) return { where: 'another machine', host: address.hostname }
  return { where: loopbackOnly ? 'this machine' : 'the server' }
}

export function programFrom(env: NodeJS.ProcessEnv, loopbackOnly: boolean): Program {
  const address = addressFrom(env, loopbackOnly)
  const model = variableValue(env, 'HEAR_MODEL')?.trim()

  const form = (wav: Buffer): FormData => {
    const body = new FormData()
    body.set('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'stretch.wav')
    if (address?.pathname === TRANSCRIPTIONS) {
      if (model) body.set('model', model)
    } else body.set('response_format', 'json')
    return body
  }

  return {
    async about() {
      if (address === null) return { way: 'whisper', where: loopbackOnly ? 'this machine' : 'the server', answers: false }
      // Any answer at all says a program is there; what a plain GET of its first page answers is its own.
      const answers = await fetch(address.origin, { signal: AbortSignal.timeout(PROBE_MS) }).then(
        () => true,
        () => false,
      )
      return { way: 'whisper', ...whereOf(address, loopbackOnly), answers }
    },

    async hear(wav) {
      if (address === null) return 'gone'
      let response: Response
      try {
        response = await fetch(address, { method: 'POST', body: form(wav), signal: AbortSignal.timeout(ANSWER_MS) })
      } catch (error) {
        return error instanceof Error && error.name === 'TimeoutError' ? 'refused' : 'gone'
      }
      const answer: unknown = await response.json().catch(() => null)
      const text = response.ok && typeof answer === 'object' && answer !== null ? (answer as { text?: unknown }).text : undefined
      return typeof text === 'string' ? { text: text.trim() } : 'refused'
    },
  }
}
