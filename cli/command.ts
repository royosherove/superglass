import type { ParseArgsOptionsConfig } from 'node:util'
import type { Next } from '../src/api/next'
import { variableWritten } from '../src/api/variables.mjs'
import type { KeptNamed } from '../src/model/validate'
import { NAME, TECH } from '../src/name.mjs'
import type { Parsed } from './args'
import type { ExitCode } from './errors'
import type { Io } from './io'
import type { DiagramHandle, Globals } from './where'

/** What a command is given besides its own arguments. */
export interface Context {
  io: Io
  /** `--server` and `--dir`: which workspace to work in. */
  globals: Globals
  /** `--json` was given. Commands that print as they go (serve) need to know; the others just return an Outcome. */
  json: boolean
}

/** What a command did, in both forms: the dispatcher prints the one that was asked for. */
export interface Outcome {
  /** Printed by `--json`: one object. */
  json: unknown
  /** Printed otherwise: what a person wants to read. */
  text: string
  /** Things to mention on standard error when not printing JSON (in JSON they are part of `json`). */
  warnings?: readonly string[]
  /** The names of the properties a drawing keeps without knowing them, the first of them and their count: said in one line on standard error when not printing JSON (in JSON they are the list `keptProperties` of `json`, with `keptPropertiesCount`). */
  kept?: KeptNamed
  /** The one step that the answer offers next (`src/api/next.ts`): a line on standard error, and the key `next` of `json`. */
  next?: Next
  /** Default 0. */
  exit?: ExitCode
}

export type CommandGroup = 'Diagrams' | 'Drawing' | 'Factory' | 'Output' | 'Reference' | 'Running'

export interface Command {
  name: string
  group: CommandGroup
  /** One line for the list of commands. */
  summary: string
  /** `superglass connect <diagram> <from> <to> [options]` */
  usage: string
  /** The rest of `--help`: what it does, its arguments and options, examples. */
  help: string
  /** What `--help <word>` prints of the one thing that the word names, for a command that tells its help in parts too. */
  helpOn?: (word: string) => string
  /** The command's own options (the ones every command takes are added by the dispatcher). */
  options: ParseArgsOptionsConfig
  /** Fewest and most positional arguments. */
  positionals: readonly [min: number, max: number]
  /** Options that do the command's work on something else: with one of them given, fewer arguments than the fewest are taken. */
  fewerWith?: readonly string[]
  /** For a command that does one of several things: the words that say which, and the argument where that word stands (0 the first). */
  verbs?: { at: number; names: readonly string[] }
  /** Returns null when the command has printed everything itself (serve, mcp). */
  run: (ctx: Context, args: Parsed) => Promise<Outcome | null>
}

/** Options every command takes. */
export const GLOBAL_OPTIONS = {
  server: { type: 'string' },
  dir: { type: 'string', short: 'd' },
  json: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
} as const satisfies ParseArgsOptionsConfig

export const DIAGRAM_ARGUMENT = `  <diagram>              a diagram in the workspace, by id (checkout) or by name ("Checkout flow"),
                         or a file (./checkout${TECH.drawing.written}): anything ending in .json or holding a slash`

export const GLOBAL_HELP = `Everywhere
  --server <url>         the ${NAME.display} server to talk to (default: ${variableWritten('SERVER')}, else
                         http://127.0.0.1:4317, or the port ${variableWritten('PORT')} names, when it answers;
                         else the app "start" started for this folder: its note,
                         ${TECH.startNote.written}, is read in ./diagrams here (or --dir, or
                         ${variableWritten('DIR')}), then in the workspace "start" uses)
  -d, --dir <folder>     work on this workspace folder directly, without a server (when no server
                         is running: ${variableWritten('DIR')}, else ./diagrams)
  --json                 print the result as JSON
  -h, --help             show this help`

/** How a diagram is identified in `--json` output: its id and / or file, and the server it is on. */
export function identity(handle: DiagramHandle): Record<string, string> {
  const out: Record<string, string> = {}
  const id = handle.id()
  const file = handle.file()
  const server = handle.server()
  if (id !== null) out.id = id
  if (file !== null) out.file = file
  if (server !== null) out.server = server
  return out
}
