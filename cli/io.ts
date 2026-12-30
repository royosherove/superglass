import { homedir } from 'node:os'
import path from 'node:path'
import { showLines } from '../src/api/fields'
import type { RunningServer } from '../server'
import { NAME } from '../src/name.mjs'
import type { ModelRead } from '../src/solid/model/index'
import { EXIT } from './errors'
import type { BytesStillOpen } from './files'
import type { Dial } from './update/ask'
import type { RunProgram } from './update/programRun'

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
  /** How long a command that stores a file reads a pipe with a name for, in thousandths of a second. Unset: `PIPE_WITHIN`; a test names a short time. */
  pipeWithin?: number
  env: NodeJS.ProcessEnv
  cwd: string
  home: string
  /** Both output streams are a terminal: a person reads them as they come. Unset, a program may read either. */
  terminal?: boolean
  /** Standard input is a terminal: a person can be asked there. Unset, a program or a file may be what is read. */
  inIsTerminal?: boolean
  /** Standard error is a terminal: a person reads there what a command says while it works. Unset, a program may read it. */
  errIsTerminal?: boolean
  /** How many columns standard error has at this moment, where it is a terminal that says so: a person may resize it while a command works. */
  errColumns?: () => number | undefined
  /** Writes one line to standard error that takes one row of a terminal, however wide the terminal draws its letters. Unset, `err` writes it. */
  errOnOneRow?: (line: string) => void
  /**
   * Switches the wrap of a terminal on again where `errOnOneRow` switches it. For the end of a list: Ctrl+C makes
   * the system drop what the terminal has not read yet, and the second switch of a line may be among it.
   */
  errRowsOver?: () => void
  /**
   * Whom the check for a newer version asks: the address of a registry, and the dial that reaches it. Unset,
   * nothing is asked. The program's own start alone hands the registry of npm; a test hands a stand-in.
   */
  registry?: { address: string; dial: Dial }
  /**
   * What starts npm, and the new version's own command line, for an update. Unset, nothing can be installed. The
   * program's own start alone hands the one that starts a program; a test hands a stand-in.
   */
  installer?: RunProgram
  /** Is handed the server that `serve` started, once it stands. Unset for every command that a person types; a browser test of a restart hands one, because nothing else begins a restart yet. */
  serving?: (running: RunningServer) => void
  /** What opens the file that `files add` names and reads its bytes. Unset: `fileStillOpen`; a test hands one that changes the disk once the file is open. */
  readAdded?: (file: string, name: string, pipeWithin?: number) => Promise<BytesStillOpen>
  /** What reads the bytes of a 3D model file. Unset: a thread of its own (`readModelInThread`); a test hands a reader that answers in its own realm. */
  readModel?: (bytes: Uint8Array) => Promise<ModelRead>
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

/**
 * Whether a home folder is known: the system names one by a whole path. Where the variable that names it is set
 * to an empty text, or to a path that is not whole, a path made from it leads into the folder that a command
 * runs in. There is no home then: whatever looks into the home or writes there asks here first, and does neither.
 */
export function isHome(home: string): boolean {
  return path.isAbsolute(home)
}

/** How a sentence begins that says there is no home, with the variable that names the home on this system. */
export const NO_HOME = `No home folder is known (${process.platform === 'win32' ? 'USERPROFILE' : 'HOME'} is empty or is not a full path)`

/**
 * Whether a person can be asked: standard input and standard error are both a terminal, so a person reads the
 * question and types the answer. Only there is anything asked: a line that a pipe hands is nobody's yes. Not
 * `terminal`, which is about the two output streams.
 */
export const atTerminal = (io: Io): boolean => io.inIsTerminal === true && io.errIsTerminal === true

/** Tells a terminal to draw a line on one row and drop what is wider than itself (ESC [ ? 7 l), and to wrap its lines again (ESC [ ? 7 h). */
const [WRAP_OFF, WRAP_ON] = ['\u001b[?7l', '\u001b[?7h']

/**
 * One line for standard error that takes one row of a terminal, with its line break. With `wrapOff` it stands
 * between the two switches, to be written in one write: the terminal then keeps it on one row whatever it draws
 * wide. The line is in letters alone (`showLines`) and a tab or a line break in it is a blank, so no text
 * switches the wrap or sends a mark of its own.
 */
export function onOneRow(line: string, wrapOff: boolean): string {
  const shown = showLines(line).replace(/[\t\n]/g, ' ')
  return wrapOff ? `${WRAP_OFF}${shown}${WRAP_ON}\n` : `${shown}\n`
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
    inIsTerminal: process.stdin.isTTY === true,
    errIsTerminal: process.stderr.isTTY === true,
    errColumns: () => process.stderr.columns,
    errOnOneRow: (line) => {
      process.stderr.write(onOneRow(line, process.stderr.isTTY === true && process.env.TERM !== 'dumb'))
    },
    errRowsOver: () => {
      if (process.stderr.isTTY === true && process.env.TERM !== 'dumb') process.stderr.write(WRAP_ON)
    },
  }
}
