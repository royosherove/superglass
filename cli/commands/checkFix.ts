import { findingsApart, fixFor, operationWritten } from '../../src/api'
import type { CheckAnswer, CheckAsked, CuredFinding, FixOperation, OpResult } from '../../src/api'
import { MAIN_DIAGRAM } from '../../src/api/asked'
import { isPlainId } from '../../src/api/fields'
import type { Context } from '../command'
import { CliError, toCliError } from '../errors'
import { plural } from '../format'
import { commandName } from '../host/installed'
import { labelsSaid, placeOf, placeTyped } from '../many'
import { nextTyped } from '../nextTyped'
import { LONGEST_PATH } from '../pathSaid'
import { toCopy } from '../toCopy'
import { parseDiagramRef } from '../where'
import type { DiagramHandle } from '../where'

/**
 * `check --fix`: it sends the operation `fix` for what the check looked at, hands on what the operation says, and
 * checks again. What can be cured and what is said of it is the operation's (src/api/fixOperation.ts); here is how
 * often it is sent, how it is taken back, and the line under a check that names `--fix`.
 */

/** What a check does with what it finds: say it, fix it, or say what a fix would do. */
export type Fixing = 'no' | 'yes' | 'dry-run'

/** How often one `--fix` sends the operation: a large drawing is not cured in one go, and each go is a step of undo. */
export const MOST_FIX_RUNS = 3

type Checked = Awaited<ReturnType<DiagramHandle['check']>>

/** What a check with `--fix`, or its dry run, comes to. */
export interface FixRun {
  /** The check of the drawing as it is now. */
  after: Checked
  /** How many findings there were. */
  before: number
  /** How many of them went, or would by a dry run. */
  fixed: number
  /** Those that went. */
  gone: CuredFinding[]
  /** How many steps of undo it took: none where nothing was changed. */
  steps: number
  /** What to type for more, where the operation came to its bound the last time that it was sent. */
  more?: string
  /** What the operation said, a line for each time that it was sent. */
  say: string[]
  /** Why the rest stays, as the operation says it. */
  left: string[]
  /** What else the answer warned of. */
  warnings: string[]
}

/** What the operation says of itself stands in its warnings behind its place in the batch. */
const OF_THE_FIX = /^ops\[0\] \(fix\): /

/** Sends one `fix`. */
async function sendFix(handle: DiagramHandle, fix: FixOperation, dryRun: boolean): Promise<{ result: OpResult; left: string[]; warnings: string[] }> {
  const { results, warnings } = await handle.apply([fix], { dryRun })
  return {
    result: results[0],
    left: warnings.filter((warning) => OF_THE_FIX.test(warning)).map((warning) => warning.replace(OF_THE_FIX, '')),
    warnings: warnings.filter((warning) => !OF_THE_FIX.test(warning)),
  }
}

/** What is typed about one drawing: what takes a step back, and what fixes one level of it alone. */
export interface TypedOfOne {
  undo: string
  level: (diagram: string | null) => string
}

/** Fixes what `found` says and checks again, or tries it. A drawing with no finding is sent nothing. */
export async function fixFound(handle: DiagramHandle, found: Checked, asked: CheckAsked, { undo, level }: TypedOfOne, fixing: Exclude<Fixing, 'no'>): Promise<FixRun> {
  const run: FixRun = { after: found, before: found.findings.length, fixed: 0, gone: [], steps: 0, say: [], left: [], warnings: [] }
  if (run.before === 0) return run
  const fix = fixFor(found, asked.diagram !== undefined)
  if (fixing === 'dry-run') {
    const { result, left, warnings } = await sendFix(handle, fix, true)
    return { ...run, fixed: result.fixed ?? 0, left, warnings }
  }
  let ended: 'going' | 'stuck' | undefined
  try {
    for (let sent = 0; sent < MOST_FIX_RUNS; sent++) {
      const { result, left, warnings } = await sendFix(handle, fix, false)
      const fixed = result.fixed ?? 0
      Object.assign(run, { left, warnings })
      if (sent === 0 || fixed > 0) run.say.push(result.say ?? '')
      ended = result.ended ? (fixed > 0 ? 'going' : 'stuck') : undefined
      if (fixed === 0) break
      run.fixed += fixed
      run.steps += 1
      if (!result.ended) break
    }
    const after = run.steps === 0 ? found : await handle.check(asked)
    if (ended === 'going') run.more = 'The same command again goes on from here.'
    const next = after.findings.find(({ why }) => why === 'bound')
    if (ended === 'stuck' && next && fix.everywhere) run.more = `One level at a time goes further: ${level(next.diagram ?? null)}`
    return { ...run, after, gone: findingsApart(found.findings, after.findings).gone }
  } catch (error) {
    if (run.steps === 0) throw error
    const { message, exit, details } = toCliError(error)
    throw new CliError(`${message}\nWhat was fixed before that is saved. ${undoSaid(run.steps, undo)}`, exit, details)
  }
}

/** A drawing as a line to copy names it, and the place behind it that the name needs. */
export interface DrawingTyped {
  drawing: string
  place: string
  /** True where what the answer calls it, typed, may find another drawing. */
  notByLabel?: true
}

const THE_DIAGRAM = '<the diagram>'

const diagramTyped = (written: string): string => toCopy(written, THE_DIAGRAM, LONGEST_PATH)

/** The drawing of a command that names one, as it was typed: typed again it is read the same way. */
export const asTyped = (ctx: Context, written: string, handle: DiagramHandle): DrawingTyped => ({ drawing: diagramTyped(written), place: placeOf(handle, ctx.globals) })

/**
 * One of several drawings, named so that the name finds this one again. An id out of a list is opened to the
 * letter, and one that is typed is read as a name first: "Orders" finds `orders`, and an id that ends as a file
 * does is read as a path. So only a plain id stands as it is; any other drawing is named by the path of its file,
 * and where a server has it, by nothing. `label`: what the answer calls it.
 */
export function foundAgain(ctx: Context, label: string, handle: DiagramHandle): DrawingTyped {
  const [id, file] = [handle.id(), handle.file()]
  if (id !== null && isPlainId(id)) return asTyped(ctx, id, handle)
  if (id === null && isPathOf(label, file, ctx.io)) return asTyped(ctx, label, handle)
  const drawing = file === null ? THE_DIAGRAM : diagramTyped(file)
  return { drawing, place: id !== null && drawing === THE_DIAGRAM ? placeTyped(ctx.globals) : '', notByLabel: true }
}

/** Whether a text is read as the path of this file where the command is typed: a blank at its beginning is not. */
function isPathOf(written: string, file: string | null, { cwd, home }: Context['io']): boolean {
  const read = parseDiagramRef(written, cwd, home)
  return read.kind === 'file' && read.path === file
}

/** What is typed about one drawing. */
export const typedOf = ({ drawing, place }: DrawingTyped): TypedOfOne => ({
  undo: `${commandName()} undo ${drawing}${place}`,
  level: (inside) => `${commandName()} check ${drawing}${insideTyped(inside)} --fix${place}`,
})

const undoSaid = (steps: number, undo: string): string => (steps === 1 ? `${undo} takes it back.` : `That was ${steps} steps: ${undo} takes back one at a time.`)

/** A fix in words, before the check that follows it. */
export const fixSaid = ({ say, left, steps, more }: FixRun, undo: string): string => [...say, ...left, ...(more === undefined ? [] : [more]), ...(steps > 0 ? [undoSaid(steps, undo)] : [])].join('\n')

/** How many operations a dry run lists. */
const OPERATIONS_LISTED = 40

/** A dry run in words: how much would go, the operations one a line, and why the rest would stay. */
export function triedSaid({ after, fixed, before, left }: FixRun): string {
  const { operations = [], fixableAtLeast } = after
  const more = operations.length - OPERATIONS_LISTED
  return [
    `Would fix ${fixed === 0 ? 'none' : fixed} of ${plural(before, 'thing')}; nothing was changed.`,
    ...operations.slice(0, OPERATIONS_LISTED).map((operation) => `- ${operationWritten(operation)}`),
    ...(after.operations === undefined && fixed > 0 ? ['- The check did not say which operations: the server is of an earlier version, or the drawing is too large or too crowded to check whole.'] : []),
    ...(more > 0 ? [`- and ${more} more: --json has them, in "operations".`] : []),
    ...(fixableAtLeast ? ['- and what the fix finds after these: the drawing is large, and a dry run lists the first.'] : []),
    ...left,
  ].join('\n')
}

/** What `--json` says of a fix beside the check: how many findings there were, which went and in how many steps of undo, or how many would go; and why the rest stays. */
export function fixAnswer({ before, fixed, gone, steps, say, left, more }: FixRun, fixing: Fixing): Record<string, unknown> {
  if (fixing === 'dry-run') return { dryRun: true, before, wouldFix: fixed, left }
  return { before, fixed: gone.map(({ message: _said, cures: _cures, why: _why, ...finding }) => finding), steps, say, left: more === undefined ? left : [...left, more] }
}

/** One diagram of a run over several that something was fixed in, or would be. */
export interface FixedOne {
  label: string
  fixed: number
  steps: number
  typed: DrawingTyped
}

/** What finds the drawings that what the answer calls them may not: nothing where there are none. With one, the command, where it can be typed. */
function byPathSaid(ones: readonly FixedOne[]): string {
  const apart = ones.filter(({ typed }) => typed.notByLabel)
  if (apart.length === 0) return ''
  const labels = labelsSaid(apart.map(({ label }) => label))
  if (apart.length > 1) return ` ${labels} are found for sure only by the paths of their files.`
  const [{ typed }] = apart
  return ` ${labels} is found for sure only by the path of its file${typed.drawing === THE_DIAGRAM ? '' : `: ${typedOf(typed).undo}`}.`
}

/** What a run over several fixed in all, and how it is taken back. */
export function severalFixedSaid(ctx: Context, ones: readonly FixedOne[], fixing: Fixing): string {
  const much = `${plural(ones.reduce((sum, { fixed }) => sum + fixed, 0), 'thing')} in ${plural(ones.length, 'diagram')}`
  if (fixing === 'dry-run') return `Would fix ${much}; nothing was changed.`
  if (ones.length === 1) return `Fixed ${much}. ${undoSaid(ones[0].steps, typedOf(ones[0].typed).undo)}${ones[0].typed.drawing === THE_DIAGRAM ? byPathSaid(ones) : ''}`
  const longer = ones.filter(({ steps }) => steps > 1).map(({ label, steps }) => `${label}: ${steps} steps`)
  return `Fixed ${much}. ${commandName()} undo <diagram>${placeTyped(ctx.globals)} takes back one step of one diagram${longer.length > 0 ? ` (${labelsSaid(longer)})` : ''}.${byPathSaid(ones)}`
}

/** As many diagrams as the line under a check of several names again. */
const NAMED_AGAIN = 5

/** What a command line named, as it is typed once more: a place for more diagrams than a line should hold. `inside`: the one level that was asked for, null for the main one. */
export function typedAgain({ positionals, all, inside }: { positionals: readonly string[]; all?: boolean; inside?: string | null }): string {
  const named = all ? '--all' : positionals.length > NAMED_AGAIN ? '<the same diagrams>' : positionals.map(diagramTyped).join(' ')
  return inside === undefined ? named : `${named}${insideTyped(inside)}`
}

const insideTyped = (inside: string | null): string => ` --in ${toCopy(inside ?? MAIN_DIAGRAM, '<the diagram inside>')}`

/** The last line of a check that found something that `--fix` cures: how much, and the command. `count`: how many things it found, `place`: what stands behind the command. */
export function fixLine(place: string, found: Pick<CheckAnswer, 'fixable' | 'fixableAtLeast'>, count: number, typed: string): string | undefined {
  return found.fixable ? nextTyped({ id: 'check-fix', count: found.fixable, of: count, ...(found.fixableAtLeast && { atLeast: true }) }, typed, place).say : undefined
}
