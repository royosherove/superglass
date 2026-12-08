/** What the next stretch is answered. */
export interface NextAnswer {
  text?: string
  slowMs?: number
  refuse?: boolean
}

/** One stretch as the stand-in was sent it: never the sound. */
export interface Asked {
  door: string
  bytes: number
  model: string | null
  format: string | null
}

export const HELLO: string

export function startStandInRecogniser(options?: { port?: number }): Promise<{
  url: string
  port: number
  asked: Asked[]
  next(answer: NextAnswer): void
  close(): Promise<void>
}>
