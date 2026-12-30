import { parseArgs } from 'node:util'
import { didYouMean, LONGEST_SHOWN, show, showSome } from '../src/api/fields'
import { variableWritten } from '../src/api/variables.mjs'
import { NAME, TECH } from '../src/name.mjs'
import { flag, joinNegativeValues, text } from './args'
import type { Parsed } from './args'
import { normalizeServerUrl } from './client'
import { GLOBAL_OPTIONS } from './command'
import type { Command, CommandGroup, Context, Outcome } from './command'
import { agentCommand } from './commands/agentBench'
import { brandCommand } from './commands/brandCommand'
import { catalogueCommand } from './commands/catalogue'
import { connectAgentCommand } from './commands/connectAgent'
import { describeCommand } from './commands/describe'
import { diagramCommands } from './commands/diagrams'
import { drawFromCommand } from './commands/drawFrom'
import { drawingCommands } from './commands/drawing'
import { embedCommand } from './commands/embed'
import { exampleCommand } from './commands/examples'
import { extendCommands } from './commands/extend'
import { packCommands } from './commands/pack'
import { factoryCommands } from './commands/factory'
import { fileCommands } from './commands/files'
import { hostCommands } from './commands/host'
import { liveCommand } from './commands/live'
import { outputCommands } from './commands/output'
import { patternCommand } from './commands/patterns'
import { runningCommands } from './commands/running'
import { sankeyCommand } from './commands/sankey'
import { scaffoldCommand } from './commands/scaffold'
import { updateCommand } from './commands/update'
import { greet, versionCommand, versionSaid } from './commands/version'
import { viewCommand } from './commands/view'
import { waysToExtendCommand } from './commands/waysToExtend'
import { EXIT, toCliError, UsageError } from './errors'
import type { ExitCode } from './errors'
import { jsonSaid, keptSaid } from './format'
import { commandName } from './host/installed'
import { AGENT_NATIVE } from './host/words'
import { inLettersAlone } from './io'
import type { Io } from './io'
import { isPath } from './pathSaid'
import { copiesFollowAtEnd } from './where'
import { OPS } from './vocabulary'

/**
 * The `superglass` command: finds the command a line names, reads its arguments, runs it and prints what it did.
 *
 * Results go to standard output and nothing else does; warnings and failures go to standard error. With
 * `--json` both are JSON: the result as one object, a failure as `{ "error": …, "exit": … }`. Every text goes
 * to either stream in letters alone (`inLettersAlone`), so no command can write a mark of a drawing raw.
 */

/**
 * The most that one argument of a command line holds, in UTF-16 units: far more than a command line is typed
 * with. Node's parser spreads a group of short options ("-abc") into the arguments of one call, and a megabyte
 * of them is more than a call takes.
 */
export const LONGEST_ARGUMENT = 65_536

export const COMMANDS: readonly Command[] = [...diagramCommands, brandCommand, exampleCommand, ...fileCommands, ...drawingCommands, sankeyCommand, viewCommand, liveCommand, ...factoryCommands, ...outputCommands, embedCommand, catalogueCommand, ...extendCommands, waysToExtendCommand, ...packCommands, ...hostCommands, ...runningCommands, versionCommand, updateCommand, connectAgentCommand, agentCommand, patternCommand, scaffoldCommand, drawFromCommand, describeCommand]

const GROUPS: ReadonlyArray<{ group: CommandGroup; title: string }> = [
  { group: 'Diagrams', title: 'Diagrams' },
  { group: 'Drawing', title: 'Drawing' },
  { group: 'Factory', title: 'Factories and scenarios' },
  { group: 'Output', title: 'Output' },
  { group: 'Reference', title: 'Reference' },
  { group: 'Running', title: `Running ${NAME.display}` },
]

export function topHelp(): string {
  const width = Math.max(...COMMANDS.map((command) => command.name.length))
  const sections = GROUPS.map(({ group, title }) => {
    const lines = COMMANDS.filter((command) => command.group === group).map((command) => `  ${command.name.padEnd(width)}  ${command.summary}`)
    return `${title}\n${lines.join('\n')}`
  })
  return `${NAME.command}: draw software architecture from the command line, and walk around it in 3D.

${AGENT_NATIVE}
Run ${NAME.command} start: it finds the agents on this computer and offers to set them up.
An agent reads ${NAME.command} skill show first; for many diagrams also ${NAME.command} skill show big-job

Usage: ${NAME.command} <command> [arguments] [options]

${sections.join('\n\n')}

A <diagram> is a diagram in the workspace, by id (checkout), or a file (./checkout${TECH.drawing.written}).
With a server running ("${NAME.command} serve"), commands talk to it and the app shows every change as it happens.
Without one they work on the files directly: the workspace folder ./diagrams, or the file you name.

Options everywhere
  --server <url>      the server to talk to (default: ${variableWritten('SERVER')}, else http://127.0.0.1:4317 when it answers)
  -d, --dir <folder>  work on this workspace folder directly, without a server
  --json              print the result as JSON (failures too, on standard error)
  -h, --help          help for a command: ${NAME.command} <command> --help
  --version           print the version

Exit codes: 0 done, 1 failed, 2 wrong command line, 3 no such diagram or file, 4 refused (an operation that
cannot be applied, an id that is taken), 5 something needed is not there (no server, app not built, no Chromium).

A first diagram
  ${NAME.command} new "Checkout" --from-ops checkout.ops.json    (or: ${NAME.command} new "Checkout", then add to it)
  ${NAME.command} add-shape checkout --concept service --label Orders
  ${NAME.command} add-shape checkout --concept database --label "Orders DB"
  ${NAME.command} connect checkout Orders "Orders DB" --label SQL
  ${NAME.command} layout checkout
  ${NAME.command} screenshot checkout --out checkout.png

docs/cli.md is the reference; docs/api.md describes the operations and the server.`
}

export function commandHelp(command: Command): string {
  return `${command.usage}\n\n${command.help}`
}

/** The help of a command, or what its help says of the word that stands after `--help`. */
function helpAsked(command: Command, [word, extra]: readonly string[]): string {
  if (command.helpOn === undefined || word === undefined) return commandHelp(command)
  if (extra !== undefined) throw new UsageError(`"${command.name} --help" takes one word; ${show(extra)} is one too many.`, command.name)
  return command.helpOn(word)
}

/**
 * A typed word as far as it is measured against the names it may be a slip of: no more of it than a refusal
 * says back, however long it is.
 */
function typed(word: string): string {
  return word.slice(0, LONGEST_SHOWN + 1)
}

/** The name of an operation as a command would be written: addShape is add-shape. */
const asCommand = (op: string): string => op.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)

/** What is said to a name that is no command where it is an operation of apply, written as one or as a command would be. */
function operationSaid(name: string): string | undefined {
  const op = OPS.find((doc) => name === doc.op || name === asCommand(doc.op))?.op
  if (op === undefined) return undefined
  const itsCommand = COMMANDS.find((command) => command.name === asCommand(op))
  return `${op} is an operation, not a command: send it with ${commandName()} apply <diagram> <file|->. Its fields: ${commandName()} apply --help ${op}${itsCommand === undefined ? '' : `\nThe command for it: ${commandName()} ${itsCommand.name}`}`
}

/** Everyday words for what a command does under another name. A word that fits more than one command has no row. */
const EVERYDAY_WORDS: ReadonlyMap<string, string> = new Map([
  ['remove', 'delete'],
  ['rm', 'delete'],
  ['del', 'delete'],
  ['ls', 'list'],
  ['create', 'new'],
  ['picture', 'screenshot'],
  ['validate', 'check'],
  ['lint', 'check'],
])

/** Words for what one line of a command makes: each with what it is and the line to type, without the name of the command. */
const WORDS_FOR_A_LINE: ReadonlyMap<string, readonly [what: string, line: string]> = new Map([
  ['gallery', ['one page with every diagram live', 'embed --all --offline -o gallery.html']],
  ['contact-sheet', ['a picture of each diagram, once for each', 'screenshot <diagram> --out <file.png>']],
])

function commandMeant(name: string): string {
  const [what, line] = WORDS_FOR_A_LINE.get(name) ?? []
  if (what !== undefined) return ` For ${what}: ${commandName()} ${line}`
  const meant = EVERYDAY_WORDS.get(name)
  return meant === undefined ? didYouMean(typed(name), COMMANDS.map((candidate) => candidate.name)) : ` Did you mean ${show(meant)}?`
}

function findCommand(name: string): Command {
  const command = COMMANDS.find((candidate) => candidate.name === name)
  if (command) return command
  throw new UsageError(operationSaid(name) ?? `There is no command called ${show(name)}.${commandMeant(name)}`)
}

/** The option that node's parser did not know, as it was typed. Its sentence begins `Unknown option '--x'.` */
function unknownOption(message: string): string {
  const written = typed(message.slice("Unknown option '".length))
  const end = written.indexOf("'")
  return end < 0 ? written : written.slice(0, end)
}

/** `parseArgs` failures, reworded for someone who made a typing mistake. */
function usageFrom(error: unknown, command: Command, options: Record<string, unknown>): UsageError {
  const message = error instanceof Error ? error.message : String(error)
  const code = (error as { code?: unknown }).code
  if (code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION') {
    const written = unknownOption(message)
    const names = Object.keys(options).map((name) => `--${name}`)
    return new UsageError(`"${command.name}" has no option ${show(written)}.${didYouMean(written, names)}`, command.name)
  }
  if (code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE') {
    const option = /Option '([^' ]+)/.exec(message)?.[1] ?? 'An option'
    // A command may say what a flag's value is: a count over many lucks is asked with its number.
    if (command.name === 'run' && option === '--lucks') return new UsageError('--lucks needs a number of runs, 2 to 200: --lucks 40.', command.name)
    if (/ambiguous/.test(message)) return new UsageError(`${option} needs a value. For a value that starts with a dash, write ${option}=<value>.`, command.name)
    if (/argument missing/.test(message)) return new UsageError(`${option} needs a value.`, command.name)
    return new UsageError(`${option} does not take a value.`, command.name)
  }
  return new UsageError(message.split('\n')[0], command.name)
}

function checkPositionals(command: Command, { positionals, values }: Parsed): void {
  const [min, max] = command.positionals
  const owed = command.fewerWith?.some((option) => values[option] !== undefined) ? 0 : min
  if (positionals.length < owed) {
    throw new UsageError(`"${command.name}" needs ${min === max ? '' : 'at least '}${min} argument${min === 1 ? '' : 's'}; got ${positionals.length}.\nUsage: ${command.usage}`, command.name)
  }
  if (positionals.length > max) {
    const extra = positionals.slice(max)
    throw new UsageError(
      `"${command.name}" takes ${max === 0 ? 'no arguments' : `${max} argument${max === 1 ? '' : 's'}`}; ${showSome(extra)} ${extra.length === 1 ? 'is' : 'are'} one too many. Put a value with spaces in quotes.\nUsage: ${command.usage}`,
      command.name,
    )
  }
}

/**
 * The address of `--server` as every command takes it: read as an address here, once, before any command runs, so
 * that no command says, carries or writes another text where a server's address belongs.
 */
function addressGiven(written: string | undefined, command: string): string | undefined {
  if (written === undefined) return undefined
  try {
    return normalizeServerUrl(written)
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error), command)
  }
}

/** Runs one command line. Returns the exit code; never throws and never exits the process. */
/** What `--json` prints: the answer of the command, with the step that may come next. */
const withNext = ({ json, next }: Outcome): unknown => (next === undefined || typeof json !== 'object' || json === null ? json : { ...json, next: { id: next.id, say: next.say } })

export async function run(argv: readonly string[], streams: Io): Promise<ExitCode> {
  const io = inLettersAlone(streams)
  // Known before anything is parsed, so that even a mistyped command line fails in the form that was asked for.
  const wantsJson = argv.includes('--json')
  try {
    const long = argv.find((argument) => argument.length > LONGEST_ARGUMENT)
    if (long !== undefined) throw new UsageError(`An argument of ${long.length} characters is too long: one argument holds ${LONGEST_ARGUMENT} at the most (an emoji counts as two). It begins ${show(long)}. A command that takes a file or "-" reads a longer text from there.`)
    const [first, ...rest] = argv
    if (first === undefined || first === '--help' || first === '-h' || (first === 'help' && (rest[0] === undefined || rest[0].startsWith('-')))) {
      greet(io, wantsJson)
      io.out(topHelp())
      return EXIT.ok
    }
    if (first === '--version' || first === '-v' || first === '-V') {
      io.out(versionSaid(wantsJson))
      return EXIT.ok
    }
    if (first === 'help') {
      io.out(helpAsked(findCommand(rest[0]), rest.slice(1).filter((word) => !word.startsWith('-'))))
      return EXIT.ok
    }
    if (first.startsWith('-')) throw new UsageError(`The command comes first: ${commandName()} <command> [arguments] [options]. Got ${show(first)}.`)

    const command = findCommand(first)
    const options = { ...GLOBAL_OPTIONS, ...command.options }
    let parsed: Parsed
    let afterHelp: string[] = []
    try {
      const result = parseArgs({ args: joinNegativeValues(rest, options), options, allowPositionals: true, allowNegative: true, strict: true, tokens: true })
      parsed = { values: result.values as Parsed['values'], positionals: result.positionals }
      const help = result.tokens.find((token) => token.kind === 'option' && token.name === 'help')
      afterHelp = result.tokens.flatMap((token) => (help !== undefined && token.kind === 'positional' && token.index > help.index ? [token.value] : []))
    } catch (error) {
      throw usageFrom(error, command, options)
    }
    if (flag(parsed, 'help')) {
      io.out(helpAsked(command, afterHelp))
      return EXIT.ok
    }
    checkPositionals(command, parsed)

    // The folder is named in what many commands say: a text that cannot be a path is refused before any of them reads it.
    const dir = text(parsed, 'dir')
    if (dir !== undefined && !isPath(dir)) throw new UsageError(`--dir must be a folder; ${show(dir)} cannot be the path of one.`, command.name)
    const ctx: Context = { io, globals: { server: addressGiven(text(parsed, 'server'), command.name), dir }, json: flag(parsed, 'json') === true }
    let outcome
    try {
      outcome = await command.run(ctx, parsed)
    } catch (error) {
      // A value that is not one ("--part both", "--seed x") is refused by a reader that does not know which
      // command asked: the help that applies is this command's.
      if (error instanceof UsageError && error.command === null) throw new UsageError(error.message, command.name)
      throw error
    }
    if (outcome === null) return EXIT.ok
    if (ctx.json) {
      io.out(jsonSaid(withNext(outcome), 2))
    } else {
      io.out(outcome.text)
      for (const warning of outcome.warnings ?? []) io.err(`Warning: ${warning}`)
      const kept = keptSaid(outcome.kept)
      if (kept !== undefined) io.err(kept)
      if (outcome.next !== undefined) io.err(outcome.next.say)
    }
    return outcome.exit ?? EXIT.ok
  } catch (error) {
    const failure = toCliError(error)
    if (wantsJson) {
      io.err(jsonSaid({ error: failure.message, exit: failure.exit, ...failure.details }))
    } else {
      io.err(`${NAME.failure}${failure.message}`)
      if (failure instanceof UsageError) io.err(failure.command ? `Run "${commandName()} ${failure.command} --help" for its options.` : `Run "${commandName()} --help" for the commands.`)
    }
    return failure.exit
  } finally {
    await copiesFollowAtEnd(io).catch(() => undefined)
  }
}
