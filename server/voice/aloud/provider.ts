/**
 * What a speech service is written to, so that this server can have a line read aloud. A service is one object in
 * one file of its own. Whoever makes it hands it `ask` (./ask.ts) and what it signs in with: a service makes
 * no request of its own, never reads the environment and never reads or writes a file.
 */

/** Why a service did not do what it was asked. What the service itself said of it stays with the service. */
export type Fault = 'not-signed-in' | 'no-such-voice' | 'busy' | 'too-long' | 'no-answer' | 'failed'

/** What a route answers for each fault: its status and one sentence that says what became of the line. */
export const FAULTS: Record<Fault, { status: number; error: string }> = {
  'not-signed-in': { status: 502, error: "The speech service did not accept this server's sign-in." },
  'no-such-voice': { status: 404, error: 'The speech service has no such voice.' },
  busy: { status: 429, error: 'The speech service is busy. Try again in a moment.' },
  'too-long': { status: 413, error: 'This line is too long for the speech service.' },
  'no-answer': { status: 503, error: 'The speech service did not answer in time.' },
  failed: { status: 502, error: 'The speech service could not read this line aloud.' },
}

/** True for the word of a fault, where a service answers that or what was asked of it: one of the six, and no other text. */
export const isFault = (answer: unknown): answer is Fault => typeof answer === 'string' && Object.hasOwn(FAULTS, answer)

/** A voice as the app is told of it. */
export interface Voice {
  id: string
  name: string
  language: string
}

/** One page of the voices of a service, as the service answered it: a route keeps only what a `Voice` has. */
export interface VoicePage {
  voices: unknown[]
  /** The word that begins the next page, where there is one. */
  next?: unknown
}

/** One line as sound: its type as the service names it, and the sound in pieces as they come. */
export interface Sound {
  type: string
  pieces: AsyncIterable<Uint8Array>
}

export interface SpeechProvider {
  /** A short word in lower case that the page names the service by. */
  id: string
  /** What a person reads in Settings. */
  name: string
  /** One sentence: what the service keeps of a line that it is sent. */
  keeps: string
  /** Whether the service can be asked now. */
  ready(signal?: AbortSignal): Promise<true | Fault>
  /** One page of voices; `after` is the `next` of the page before. */
  voices(after?: string, signal?: AbortSignal): Promise<VoicePage | Fault>
  /** One line spoken with a voice. Each request to the service ends when the signal that it was handed fires. */
  speak(text: string, voice: string, signal: AbortSignal): Promise<Sound | Fault>
  /**
   * The fault that this voice, or this word for the next page of voices, is answered with before the service is
   * asked anything; null where the service is asked. It asks nothing itself. A service without it is asked for
   * every voice and every word.
   */
  refuses?(what: 'voice' | 'after', word: string): Fault | null
}
