import { homedir } from 'node:os'

/**
 * Everything the commands touch outside their arguments: the two output streams, standard input, the
 * environment and the current folder. Commands take it as a parameter, so tests can run them in-process.
 */
export interface Io {
  /** Writes to standard output: results, and nothing else. */
  out: (text: string) => void
  /** Writes to standard error: progress, warnings and failures. */
  err: (text: string) => void
  /** Raw bytes to standard output (`export --out -`). */
  outBytes: (bytes: Uint8Array) => void
  /** Standard input, as text. With `most`, reading stops once more than that many bytes have come and fails with `PastBound`: whoever asks says the refusal. */
  readStdin: (most?: number) => Promise<string>
  env: NodeJS.ProcessEnv
  cwd: string
  home: string
}

/** More bytes came than whoever reads takes. */
export class PastBound extends Error {}

/**
 * The chunks of a stream as bytes. With `most`, no chunk is asked for once more than that many bytes have
 * come, and the reading fails: no more than the bound and one chunk is ever read. What is read is held twice
 * for a moment, as the chunks that came and as the bytes joined.
 * @throws PastBound when more than `most` bytes came
 */
export async function bytesUpTo(chunks: AsyncIterable<Buffer>, most = Number.POSITIVE_INFINITY): Promise<Buffer> {
  const held: Buffer[] = []
  let bytes = 0
  for await (const chunk of chunks) {
    bytes += chunk.length
    if (bytes > most) throw new PastBound()
    held.push(chunk)
  }
  return Buffer.concat(held)
}

/**
 * The chunks of a stream as one text, through the one reader that counts: the bytes that came are counted, not
 * the text they would make. The text stands beside the bytes it is made of: a text at its bound takes about
 * three times the bound in memory while it is read.
 * @throws PastBound when more than `most` bytes came
 */
export async function textUpTo(chunks: AsyncIterable<Buffer>, most = Number.POSITIVE_INFINITY): Promise<string> {
  return (await bytesUpTo(chunks, most)).toString('utf8')
}

export function processIo(): Io {
  return {
    out: (text) => {
      process.stdout.write(text.endsWith('\n') ? text : `${text}\n`)
    },
    err: (text) => {
      process.stderr.write(text.endsWith('\n') ? text : `${text}\n`)
    },
    outBytes: (bytes) => {
      process.stdout.write(bytes)
    },
    readStdin: (most) => textUpTo(process.stdin, most),
    env: process.env,
    cwd: process.cwd(),
    home: homedir(),
  }
}
