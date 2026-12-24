import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import type { SetupCause, TrialAnswer } from '../../src/api/agentSetup'
import { seemsSecret } from '../../src/fromFile/secrets'
import { causeOf } from './causes'
import { addressVariables } from './childEnv'
import { AS_SET_UP, commandOf, stripAnsi, uses } from './harnesses'
import type { AgentConfig, AgentLimits, HarnessRecipe, Place, PlaceValues } from './harnesses'
import { startProgram } from './process'
import type { RunningProgram } from './process'
import { carryScrubber, complaintOf, scrubbedParser, scrubWhole } from './scrub'
import type { Setup } from './setup'

/**
 * The trial of an agent: its program is asked one short fixed question on the road of a turn, and the answer
 * says in one word of a closed list whether it answers, or why not (`TRIAL_KINDS`). A call names the id of a
 * harness and nothing else: the program, its arguments, its environment and the question are this server's.
 * The program is handed no tools of the app and not its address (`withoutTools`).
 */

/** The whole prompt of a trial: one sentence of the app, which asks for one word. */
export const TRIAL_QUESTION = 'Answer with one word: ready'
/** What a recipe's place for standing instructions holds in a trial. */
export const TRIAL_STANDING = 'This is a check that you answer. Use no tool and change nothing.'
/** How long a trial may take; a server whose turns are held shorter holds a trial to that (`trialSeconds`). */
export const TRIAL_SECONDS = 60
/** How much the program of a trial may write, on both of its streams together: a thirty-second of what a turn may by default. */
export const TRIAL_OUTPUT_BYTES = 256 * 1024
/** The trial's folder in the server's scratch folder. No chat bears the name: a chat's id holds no dot, and its name on a disk gains none. */
export const TRIAL_FOLDER = 'agent.trial'
/** How long this server waits after a trial before it begins the next: one count for the whole server, whichever agent was tried. */
export const TRIAL_REST_SECONDS = 10
/** How long the line of a fault is at the most. */
const LINE_MOST = 200
/** What the rule for a secret in a text is asked with in the place of a file's name: a name that says nothing. */
const NO_NAME = ''

/** The places that a recipe hands the tools of the app by: their file, their program and its script, the address of the app, the chat. */
export const TOOLS_PLACES: readonly Place[] = ['mcpConfig', 'node', 'mcpEntry', 'serverUrl', 'chatId']
/** The names under which an environment holds the address of the app. */
const ADDRESS_NAMES = Object.keys(addressVariables(''))
/** A recipe of nothing, to ask `uses` of one value alone. */
const NO_RECIPE: HarnessRecipe = { id: '', name: '', program: '', args: [], output: 'text' }
/** Whether a text holds a place of the tools. */
const ofTools = (text: string): boolean => TOOLS_PLACES.some((place) => uses({ ...NO_RECIPE, args: [text] }, place))
/** The strings a value holds itself: the value, or the members of a list. */
const ownStrings = (value: unknown): string[] => (typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [])
const holdsTools = (value: unknown): boolean => ownStrings(value).some(ofTools)
/** The table of a setting that an argument writes as `table.name=value`. */
const tableOf = (arg: string): string | undefined => /^([\w.-]+\.)[\w-]+=/.exec(arg)?.[1]

/**
 * The arguments without those of the tools: one that holds a place of the tools goes, and with it every other
 * setting of the same table (half a table would name a server with no command) and the option before it whose
 * value it was.
 */
function argsWithoutTools(args: readonly string[]): string[] {
  const tables = new Set(args.filter(ofTools).flatMap((arg) => tableOf(arg) ?? []))
  const kept: string[] = []
  for (const arg of args) {
    const table = tableOf(arg)
    if (!ofTools(arg) && (table === undefined || !tables.has(table))) kept.push(arg)
    else if (!arg.startsWith('-') && kept.at(-1)?.startsWith('-')) kept.pop()
  }
  return kept
}

/** A JSON value without the tools: a member that holds a place of the tools goes, and so does an object with such a member, whole. */
function jsonWithoutTools(value: unknown): unknown {
  const stays = (item: unknown): boolean => !holdsTools(item) && !(typeof item === 'object' && item !== null && !Array.isArray(item) && Object.values(item).some(holdsTools))
  if (Array.isArray(value)) return value.filter(stays).map(jsonWithoutTools)
  if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).flatMap(([key, item]) => (stays(item) ? [[key, jsonWithoutTools(item)]] : [])))
  return value
}

/**
 * The recipe as a trial starts it: with no tools of the app and without its address. Whatever holds a place of
 * the tools (`TOOLS_PLACES`) is left out, not emptied: of the arguments, of the JSON files and of the variables;
 * a file of plain text that holds one is not written. So no file of the tools is written either. The lists of
 * tool names that a recipe allows stay: they name what no server offers then.
 */
export function withoutTools(recipe: HarnessRecipe): HarnessRecipe {
  return {
    ...recipe,
    args: argsWithoutTools(recipe.args),
    ...(recipe.resumeArgs ? { resumeArgs: argsWithoutTools(recipe.resumeArgs) } : {}),
    ...(recipe.files ? { files: recipe.files.flatMap((file) => (file.text !== undefined ? (ofTools(file.text) ? [] : [file]) : [{ ...file, json: jsonWithoutTools(file.json) }])) } : {}),
    ...(recipe.env ? { env: Object.fromEntries(Object.entries(recipe.env).filter(([, value]) => !ofTools(value))) } : {}),
  }
}

/** The seconds one trial may take under the limits in force. */
export const trialSeconds = (limits: AgentLimits): number => Math.min(TRIAL_SECONDS, limits.turnSeconds)

/** The causes that say the agent was refused: its key, its credentials or its rights were not taken. */
const REFUSED: readonly SetupCause[] = ['no-key', 'key-refused', 'no-credentials', 'not-allowed', 'no-model-access', 'needs-profile', 'denied-by-organization']

/** How the program of a trial ended, once it is gone. */
export interface TrialEnd {
  /** It ended as a turn that went well ends. */
  well: boolean
  /** It said at least one letter. */
  said: boolean
  /** What its words name (causes.ts). */
  cause: SetupCause
  /** The first line of what it complained of (`faultLine`). */
  line: string | undefined
}

/** The word for an end, with the cause beside a refusal and a fault, and the line beside a fault alone. */
export function trialKind(end: TrialEnd): Omit<TrialAnswer, 'harness'> {
  if (end.well && end.said) return { kind: 'answers' }
  if (end.cause === 'signed-out') return { kind: 'signed-out' }
  if (REFUSED.includes(end.cause)) return { kind: 'refused', cause: end.cause }
  return { kind: 'fault', cause: end.cause, ...(end.line !== undefined ? { line: end.line } : {}) }
}

/**
 * A character that draws nothing: a control character, one that only steers how a text is laid out, or one that
 * a text may leave undrawn (a variation selector, a filler letter).
 */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu
/** What ends a line: a line feed, and the separators of lines and of paragraphs. */
const LINE_ENDS = /[\n\p{Zl}\p{Zp}]/u
/** Combining marks piled on one letter: the third and every one after it. */
const PILED = /(\p{M}{2})\p{M}+/gu
/** How a line says the home of the server's user. */
const HOME_SAID = '~'

/** The line with the home said short, where the home is a folder under the root and stands as a whole name of a path. */
function homeSaid(line: string, home: string): string {
  if (home.length < 2) return line
  return line.replace(new RegExp(`${home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w.-])`, 'g'), HOME_SAID)
}

/**
 * The line of a fault: the first line that is not empty of `words`, which come scrubbed of the keys in use
 * (scrub.ts). Without the codes of a terminal and without any character that draws nothing, with two combining
 * marks on a letter at the most, without the paths that `off` takes away, with the home said short, and cut to
 * its length. The rule for a secret in a text is asked of the whole line, before its paths are said and after:
 * where it finds one, there is no line, so the cut never leaves a part of one.
 */
export function faultLine(words: string, off: (line: string) => string, home: string = homedir()): string | undefined {
  const first = stripAnsi(words)
    .split(LINE_ENDS)
    .map((line) => line.replace(UNSEEN, '').replace(PILED, '$1').trim())
    .find((line) => line !== '')
  if (first === undefined) return undefined
  const whole = homeSaid(off(first), home)
  if ([first, whole].some((text) => seemsSecret(NO_NAME, text) !== null)) return undefined
  // Cut between two characters, never within one.
  return Array.from(whole.slice(0, 2 * LINE_MOST)).slice(0, LINE_MOST).join('')
}

/** The folder of one trial, as the agent service made it in its scratch folder. */
export interface TrialFolder {
  folder: string
  /** A line without the paths of the folder and of the scratch folder above it. */
  off: (line: string) => string
  /** Takes the folder away, where it lies in the scratch folder as that was just looked at. */
  remove: () => Promise<void>
}

/** What only the agent service has, lent once: each is what a turn goes by. */
export interface TrialDeps {
  /** The recipes and limits in force. */
  config: () => Promise<AgentConfig>
  setup: Pick<Setup, 'envFor' | 'noHarness'>
  /** Whether a recipe's program is there, and its file. */
  statusOf: (recipe: HarnessRecipe, recipes: HarnessRecipe[]) => Promise<{ installed: boolean; file: string | null }>
  /** Makes the trial's folder, for this user alone. */
  makeFolder: () => Promise<TrialFolder>
  /** Writes what the recipe needs into the folder and answers the values of its places: with the id of no chat and of no diagram. */
  prepare: (workdir: string, recipe: HarnessRecipe, prompt: string, system: string, session: string) => Promise<PlaceValues>
  /** The programs that the exit of the server ends. */
  live: Set<RunningProgram>
  /** The while that a program which said its result gets to end by itself. */
  grace: () => Promise<void>
  /** The clock of the server, in milliseconds. */
  now: () => number
}

/** A trial that the server does not begin, as the doors of the chat say a refusal. */
export interface TrialRefusal {
  status: number
  error: string
  code: string
  /** The whole seconds after which to ask again, where waiting is what helps. */
  seconds?: number
}

export const TRIAL_RUNS: TrialRefusal = { status: 409, error: 'This server is trying an agent right now, and it tries one at a time. Ask again when that has ended.', code: 'trial-running' }

/** The refusal of a trial that is asked for while the server waits after the last one, with the whole seconds left. */
export function trialRests(seconds: number): TrialRefusal {
  return {
    status: 429,
    error: `This server waits ${TRIAL_REST_SECONDS} seconds after a trial of an agent before it begins the next. Ask again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`,
    code: 'trial-resting',
    seconds,
  }
}

export interface Trials {
  /**
   * One trial of the harness of that id. `whenGone` is handed what ends the trial early, for an asker that goes
   * away before the answer. `closing`: the server closes, and no trial was begun.
   */
  ask: (id: string, whenGone: (end: () => void) => void) => Promise<TrialAnswer | TrialRefusal | 'closing'>
  /** Begins no further trial, ends the one that runs, and settles when its program and its folder are gone. */
  close: () => Promise<void>
}

/** Why a trial was ended before its program ended by itself. */
type Stop = 'timeout' | 'output' | 'closing' | 'gone'
type Said = Omit<TrialAnswer, 'harness'>

/** What a trial that was ended says. One that wrote too much, and one that its asker or the closing server ended, left no line of its own. */
const STOPPED: Record<Stop, Said> = {
  timeout: { kind: 'timed-out' },
  output: { kind: 'fault', cause: 'unknown' },
  closing: { kind: 'fault', cause: 'stopped' },
  gone: { kind: 'fault', cause: 'stopped' },
}

const LETTER = /\p{L}/u

export function createTrials(deps: TrialDeps): Trials {
  /** The one slot: taken before anything waits. */
  let busy = false
  /** Ends the trial whose program may run. */
  let stopRunning: ((why: Stop) => void) | null = null
  /** Settles when the trial that holds the slot is all over. */
  let over: Promise<void> = Promise.resolve()
  let closed = false
  /** What the clock said when the last trial ended; null before the first. */
  let ended: number | null = null

  /** The milliseconds of the wait after the last trial that are left. A clock that was set back counts the wait anew, so that it is one whole wait at the most. */
  const left = (): number => {
    if (ended === null) return 0
    const now = deps.now()
    if (now < ended) ended = now
    return TRIAL_REST_SECONDS * 1000 - (now - ended)
  }

  /**
   * One trial, from the folder to its program and its folder being gone. The road of a turn (index.ts, `run`):
   * the recipe's own command with nothing chosen, the environment made for the recipe, the scrubbed parser and
   * complaint, the one way to start a program. Never rejects.
   */
  const tryOne = async (whole: HarnessRecipe, program: string, limits: AgentLimits, whenGone: (end: () => void) => void): Promise<Said> => {
    const recipe = withoutTools(whole)
    let started: RunningProgram | null = null
    let made: TrialFolder | null = null
    let timer: ReturnType<typeof setTimeout> | null = null
    let stopped: Stop | null = null
    const stop = (why: Stop): void => {
      if (stopped !== null) return
      stopped = why
      started?.kill()
    }
    const endedEarly = (): Said | null => (stopped === null ? null : STOPPED[stopped])
    stopRunning = stop
    whenGone(() => stop('gone'))
    try {
      made = await deps.makeFolder()
      const { off } = made
      const values = await deps.prepare(made.folder, recipe, TRIAL_QUESTION, TRIAL_STANDING, randomUUID())
      // The recipe's own command, argument for argument: nothing is chosen, no session is taken up, and the
      // program is given no folder of a person and nothing of the web.
      const { args, env: extra } = commandOf(recipe, false, AS_SET_UP, values)
      // The environment of a turn, without the address of the app under any of its names.
      const { env, keys } = await deps.setup.envFor(recipe, extra, '')
      for (const name of ADDRESS_NAMES) delete env[name]
      // A trial that was ended in those waits starts nothing.
      if (endedEarly() !== null) return endedEarly() ?? STOPPED.gone

      let result: { ok: boolean; message?: string } | null = null
      const outcome = (): { ok: boolean; message?: string } | null => result
      let said = false
      let announce: () => void = () => undefined
      const announced = new Promise<void>((resolve) => {
        announce = resolve
      })
      // Of what the program says, the trial keeps that it said a letter, and its failing sentence.
      const parser = scrubbedParser(recipe.output, keys, {
        text: (delta) => {
          if (result === null && LETTER.test(delta)) said = true
        },
        activity: () => undefined,
        session: () => undefined,
        result: (ok, message) => {
          // The first result alone counts.
          if (result !== null) return
          result = { ok, message }
          announce()
        },
      })
      const complaint = complaintOf(keys)
      // The complaint whole, scrubbed as it comes: its first line is asked for, which the kept end of a long one no longer holds.
      const carried = carryScrubber(keys)
      let complained = ''
      let bytes = 0
      /** Counts what the program wrote on either stream. False from the chunk on that is over the bound, which ends the trial. */
      const within = (chunk: string): boolean => {
        bytes += Buffer.byteLength(chunk)
        if (bytes > TRIAL_OUTPUT_BYTES) stop('output')
        return stopped === null
      }

      const child = startProgram(program, args, { cwd: values.workdir, env, stdin: recipe.stdin === 'prompt' ? TRIAL_QUESTION : undefined })
      started = child
      deps.live.add(child)
      timer = setTimeout(() => stop('timeout'), trialSeconds(limits) * 1000)
      child.onOutput((chunk) => {
        if (within(chunk) && result === null) parser.push(chunk)
      })
      child.onErrorOutput((chunk) => {
        if (!within(chunk)) return
        complaint.push(chunk)
        complained += carried.push(chunk)
      })

      // Over when the process is gone, or a little after it said so itself (then it is made to go).
      const exit = await Promise.race([child.exited, announced.then(deps.grace).then(() => null)])
      if (exit === null) child.kill()
      const ended = await child.exited
      if (endedEarly() !== null) return endedEarly() ?? STOPPED.gone
      if (outcome() === null) parser.end()
      // A sentence beside a result that went well is none of failing: nothing of what the agent said is kept.
      const failing = outcome()?.ok === false ? outcome()?.message : undefined
      const well = outcome()?.ok ?? (ended.error === undefined && ended.code === 0)
      // A program that could not be started complained of nothing.
      const line = ended.error !== undefined ? undefined : faultLine(failing ?? scrubWhole(complained + carried.end(), []), off)
      return trialKind({ well, said, cause: complaint.cause(failing), line })
    } catch (error) {
      // A throw of the server's own (its tools are not built, the folder could not be made): the words are not
      // the program's, and name the cause where the table knows them.
      return endedEarly() ?? { kind: 'fault', cause: causeOf(error instanceof Error ? error.message : String(error)) }
    } finally {
      if (timer) clearTimeout(timer)
      stopRunning = null
      if (started) {
        // Whatever the end: nothing of the trial runs on.
        started.kill()
        await started.exited
        deps.live.delete(started)
      }
      await made?.remove()
    }
  }

  return {
    async ask(id, whenGone) {
      if (busy) return TRIAL_RUNS
      const wait = left()
      if (wait > 0) return trialRests(Math.ceil(wait / 1000))
      busy = true
      let release: () => void = () => undefined
      over = new Promise<void>((resolve) => {
        release = resolve
      })
      try {
        const settings = await deps.config()
        // The id picks one of the server's own recipes, as a turn picks it. Nothing else of a call has any say in what is started.
        const recipe = settings.harnesses.find((item) => item.id === id)
        if (!recipe) return { status: 400, error: deps.setup.noHarness(settings, id), code: 'unknown-harness' }
        const status = await deps.statusOf(recipe, settings.harnesses)
        // The server may have begun to close while this waited: what it started now nothing would end.
        if (closed) return 'closing'
        if (!status.installed || status.file === null) return { harness: recipe.id, kind: 'not-installed' }
        try {
          return { harness: recipe.id, ...(await tryOne(recipe, status.file, settings.limits, whenGone)) }
        } finally {
          // The wait follows every trial that was begun, whatever its end; a call that began none is followed by none.
          ended = deps.now()
        }
      } finally {
        busy = false
        release()
      }
    },

    close() {
      closed = true
      stopRunning?.('closing')
      return over
    },
  }
}
