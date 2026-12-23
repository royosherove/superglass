import { onTestFinished } from 'vitest'
import { ANSWER_MS, askOnly, jsonWithin, MOST_PAGE_BYTES } from '../aloud/ask'
import type { Ask } from '../aloud/ask'
import type { Fault, SpeechProvider, VoicePage } from '../aloud/provider'
import { SIGN_IN, startStandInSpeech } from './stand-in-speech.mjs'

/** The fault that a refusal of the stand-in means. */
const FAULT_OF: Record<number, Fault> = { 401: 'not-signed-in', 404: 'no-such-voice', 413: 'too-long', 429: 'busy' }

/** The speech service of the tests: the stand-in behind the interface that every service is written to. */
export function standInService(url: string, ask: Ask, signIn: string = SIGN_IN): SpeechProvider {
  const headers = { Authorization: signIn }
  /** The answer of a door, or the fault where it refused or did not answer. */
  const door = async (path: string, asked: Parameters<Ask>[1] = {}): Promise<Response | Fault> => {
    const answer = await ask(`${url}/stand-in/${path}`, { ...asked, headers: { ...headers, ...asked.headers } })
    if (typeof answer === 'string' || answer.ok) return answer
    await answer.body?.cancel()
    return FAULT_OF[answer.status] ?? 'failed'
  }
  return {
    id: 'stand-in',
    name: 'Stand-in speech',
    keeps: 'The stand-in keeps a list of the lines that it was sent until it is closed.',
    async ready(signal) {
      const answer = await door('ready', { signal })
      if (typeof answer === 'string') return answer
      await answer.body?.cancel()
      return true
    },
    async voices(after, signal) {
      const answer = await door(after === undefined ? 'voices' : `voices?after=${encodeURIComponent(after)}`, { signal })
      return typeof answer === 'string' ? answer : ((await jsonWithin(answer, MOST_PAGE_BYTES)) as VoicePage | Fault)
    },
    async speak(text, voice, signal) {
      const answer = await door('speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ voice, text }), signal })
      if (typeof answer === 'string') return answer
      return answer.body === null ? 'failed' : { type: answer.headers.get('content-type') ?? '', pieces: answer.body }
    },
  }
}

/** A stand-in that is closed when the test that started it ends, with the service of the tests in front of it. */
export async function startedStandIn(boundMs = ANSWER_MS, signIn?: string) {
  const speech = await startStandInSpeech()
  onTestFinished(speech.close)
  const ask = askOnly([{ host: '127.0.0.1', port: speech.port }], boundMs)
  return { speech, ask, provider: standInService(speech.url, ask, signIn) }
}
