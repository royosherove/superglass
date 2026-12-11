import { homedir } from 'node:os'
import { showLines } from '../src/api/fields'
import { NAME } from '../src/name.mjs'
import { EXIT } from './errors'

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
  /** Both output streams are a terminal: a person reads them as they come. Unset, a program may read either. */
  terminal?: boolean
}

/**
 * The same streams, with every text that goes to them in letters alone: a mark that a terminal obeys, that turns
 * the order of a line or that no person sees is written as its escape (`showLines`), whatever sentence says it
 * and whatever label, name or fact of a drawing it came with. Line breaks and tabs stay. The bytes of an exported
 * file (`outBytes`) pass as they are.
 */
export function inLettersAlone(io: Io): Io {
  return { ...io, out: (text) => io.out(showLines(text)), err: (text) => io.err(showLines(text)) }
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

/** Why the system does not name the folder that the process stands in, by the code that it gives; nothing for any other code. */
function unnamedBecause(error: unknown): string {
  const code = (error as NodeJS.ErrnoException).code
  if (code === 'ERANGE' || code === 'ENAMETOOLONG') return ': its path is longer than the system gives'
  return code === 'ENOENT' ? ': it is no longer there' : ''
}

/**
 * The folder that the command was started in. The command line asks it while it loads, before any command
 * runs: where the system cannot name that folder, no command can run from it, and the process ends here with
 * one line on standard error.
 */
export function startedIn(): string {
  try {
    return process.cwd()
  } catch (error) {
    process.stderr.write(`${NAME.failure}The folder that the command runs in cannot be named${unnamedBecause(error)}. Run the command from another folder.\n`)
    process.exit(EXIT.failed)
  }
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
    cwd: startedIn(),
    home: homedir(),
    terminal: process.stdout.isTTY === true && process.stderr.isTTY === true,
  }
}
