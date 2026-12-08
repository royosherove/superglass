import type { IncomingMessage } from 'node:http'

/**
 * One stretch of a person's speech as the page hands it over: a WAV, read INTO MEMORY and counted as it comes.
 * Nothing here writes a file: the sound is held until it has been passed to the recogniser and then let go.
 */

/** The largest stretch: Whisper works in windows of 30 seconds, and 30 seconds of 16 kHz, 16-bit, one channel is 960 KB. */
export const MAX_STRETCH_BYTES = 1024 * 1024
const MAX_STRETCH_SECONDS = 30

/** Why a stretch is refused: the status and a sentence that holds nothing of the sound. */
interface Refusal {
  status: 400 | 413 | 415
  error: string
}

const TOO_LARGE: Refusal = { status: 413, error: `A stretch of speech is at most ${MAX_STRETCH_SECONDS} seconds and 1 MB.` }

/** The body of a request, in memory, or the refusal when it is larger than a stretch may be. */
export async function readStretch(req: IncomingMessage): Promise<Buffer | Refusal> {
  if (Number(req.headers['content-length'] ?? 0) > MAX_STRETCH_BYTES) {
    // Not reading it would leave the page writing into a closed socket instead of reading the answer.
    req.resume()
    return TOO_LARGE
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_STRETCH_BYTES) {
      req.resume()
      return TOO_LARGE
    }
    chunks.push(chunk as Buffer)
  }
  return refusalOf(Buffer.concat(chunks)) ?? Buffer.concat(chunks)
}

/** Why these bytes are no stretch a recogniser takes: not a WAV, or longer than its window. */
function refusalOf(wav: Buffer): Refusal | null {
  if (wav.length === 0) return { status: 400, error: 'The request has no sound in it.' }
  const isWav = wav.length >= 44 && wav.toString('latin1', 0, 4) === 'RIFF' && wav.toString('latin1', 8, 12) === 'WAVE'
  if (!isWav) return { status: 415, error: 'A stretch of speech is sent as a WAV file (audio/wav).' }
  const bytesASecond = wav.readUInt32LE(28)
  return bytesASecond > 0 && (wav.length - 44) / bytesASecond > MAX_STRETCH_SECONDS ? TOO_LARGE : null
}
