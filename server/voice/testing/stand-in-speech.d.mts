/** What the next request of the stand-in does. */
export interface Told {
  /** How many pieces the sound comes in, and the pause between two of them. */
  pieces?: number
  pauseMs?: number
  /** Answers 429. */
  busy?: boolean
  /** Answers 500 with this error text. */
  fail?: string
  /** Answers nothing at all. */
  silent?: boolean
  /** Answers a redirect to this address. */
  redirect?: string
  /** The type that it names its sound by. */
  type?: string
  /** A sound that does not end. */
  endless?: boolean
  /** What the door of the voices answers in place of a page of its own. */
  voices?: unknown
  /** Answers its head and half of a body, and then nothing more. */
  stops?: boolean
  /** Answers a page of voices of exactly so many bytes. */
  bytes?: number
}

/** One request as the stand-in was asked it. */
export interface Asked {
  /** The door with its query. */
  door: string
  voice: string | null
  text: string | null
  /** True where the request ended before its answer did. */
  ended: boolean
}

export const SIGN_IN: string
export const VOICES: { id: string; name: string; language: string }[][]
export const MOST_CHARACTERS: number

export function startStandInSpeech(options?: { port?: number }): Promise<{
  url: string
  port: number
  asked: Asked[]
  next(told: Told): void
  close(): Promise<void>
}>
