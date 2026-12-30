import { showLines } from '../src/api/fields'
import { failureSaid } from './pathSaid'

/**
 * How the `superglass` command ends. The numbers are part of the interface: scripts and agents branch on them
 * (docs/cli.md lists them).
 */
export const EXIT = {
  ok: 0,
  /** Something went wrong while doing what was asked: an export failed, a file could not be written. */
  failed: 1,
  /** The command line itself is wrong: an unknown command or option, a missing argument. */
  usage: 2,
  /** There is no such diagram, file or folder. */
  notFound: 3,
  /** Superglass understood the request and refused it: an operation that cannot be applied, an id that is taken. */
  refused: 4,
  /** Something the command needs is not there: no server answering, the web app not built, no Chromium. */
  unavailable: 5,
} as const

export type ExitCode = (typeof EXIT)[keyof typeof EXIT]

/** A failure with a sentence for whoever ran the command, and the exit code it maps to. */
export class CliError extends Error {
  readonly exit: ExitCode
  /** Extra fields for `--json` output: `opIndex`, `revision`, … */
  readonly details: Record<string, unknown>

  constructor(message: string, exit: ExitCode = EXIT.failed, details: Record<string, unknown> = {}) {
    super(message)
    this.name = 'CliError'
    this.exit = exit
    this.details = details
  }
}

/** The command line is wrong. `command` names the command whose help applies. */
export class UsageError extends CliError {
  readonly command: string | null

  constructor(message: string, command: string | null = null) {
    super(message, EXIT.usage)
    this.name = 'UsageError'
    this.command = command
  }
}

/** The most that a failure of node's own says, in UTF-16 units. */
const MOST_OF_NODE = 300

/**
 * A failure that no layer of the app has a class for, on its own lines and in letters alone. One of node's own
 * (it has a code: a file, an argument) is not the app's sentence to vouch for: it is said short as well.
 */
function anotherSaid(error: Error): string {
  const said = failureSaid(error)
  return showLines(typeof field(error, 'code') === 'string' && said.length > MOST_OF_NODE ? `${said.slice(0, MOST_OF_NODE)}…` : said)
}

function field(error: object, key: string): unknown {
  return (error as Record<string, unknown>)[key]
}

/**
 * Any failure as a `CliError`. The layers underneath (the workspace, the exporter, the operations, the document
 * validator, the HTTP client) each have their own error class; they are told apart by name and by the fields
 * they carry, so this module needs none of them.
 */
export function toCliError(error: unknown): CliError {
  if (error instanceof CliError) return error
  if (!(error instanceof Error)) return new CliError(String(error))
  const details: Record<string, unknown> = {}
  const revision = field(error, 'revision')
  const opIndex = field(error, 'opIndex') ?? (error.name === 'OpError' ? field(error, 'index') : undefined)
  if (typeof revision === 'number') details.revision = revision
  if (typeof opIndex === 'number') details.opIndex = opIndex
  const near = field(error, 'near')
  if (typeof near === 'string') details.near = near
  Object.assign(details, field(error, 'came'))

  if (error.name === 'ServerUnreachable' || error.name === 'ServerOlder') return new CliError(error.message, EXIT.unavailable)
  if (error.name === 'OpError' || error.name === 'DocumentError') return new CliError(error.message, EXIT.refused, details)
  // WorkspaceError, ExportError and ServerError all carry the HTTP status their failure maps to.
  const status = field(error, 'status')
  if (typeof status === 'number') {
    const exit = status === 404 ? EXIT.notFound : status === 503 ? EXIT.unavailable : status >= 400 && status < 500 ? EXIT.refused : EXIT.failed
    return new CliError(error.message, exit, details)
  }
  const code = field(error, 'code')
  if (code === 'ENOENT') return new CliError(anotherSaid(error), EXIT.notFound)
  return new CliError(anotherSaid(error))
}
