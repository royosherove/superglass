import { idToCopy, isRecord, showSome } from '../../src/api/fields'
import { copiesLeftSaid } from '../../src/api/copiesCheck'
import { originalId, updatesCopies } from '../../src/api/originals'
import { lossesOf, updatedBy } from '../../src/api/updateFromOriginal'
import type { OpResult } from '../../src/api'
import { subDiagramsOf } from '../../src/model/diagrams'
import { TECH } from '../../src/name.mjs'
import { flag, names, text } from '../args'
import type { Parsed } from '../args'
import { identity } from '../command'
import type { Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { plural } from '../format'
import { commandName } from '../host/installed'
import { diagramsAsked, labelsSaid, linesToLookAt, MOST_NAMED, oneByOne, placeTyped, SEVERAL_OPTIONS } from '../many'
import type { DiagramAsked, Item, ToLookAt } from '../many'
import { exactId, idFound, inWorkspace, parseDiagramRef, resolveWhere } from '../where'
import type { AppliedDiagram, ApplyOptions, DiagramHandle, Where } from '../where'
import { heardStop } from './outputOfMany'

/**
 * `apply --all` and `apply --to a,b`: one batch for several diagrams. Each takes the whole of it or none, and one
 * that refuses it does not stop the others (cli/many has the runner). A batch that brings copies up to date goes
 * to the originals before the diagrams that hold their copies, so that one run is enough for a copy of a copy.
 */

export const APPLY_SEVERAL_OPTIONS = { ...SEVERAL_OPTIONS, to: { type: 'string' } } as const

export const appliesSeveral = (args: Parsed): boolean => flag(args, 'all') === true || text(args, 'to') !== undefined

/** What `--json` says of a batch that one diagram took. `results`: as the command line words them. */
export const appliedJson = (handle: DiagramHandle, applied: AppliedDiagram, results: readonly OpResult[], dryRun = false): Record<string, unknown> => ({
  ...identity(handle),
  revision: applied.revision,
  results,
  warnings: applied.warnings,
  ...applied.kept,
  summary: applied.summary,
  ...(dryRun ? { dryRun: true } : {}),
})

/** The diagrams that the command line names, each once: with `--to` a name that finds a diagram stands for its id. */
function asked(ctx: Context, args: Parsed, where: Where, there: ReadonlySet<string>): Promise<DiagramAsked[]> {
  const written = names(args, 'to')
  if (written === undefined) return diagramsAsked(ctx, { values: { all: true }, positionals: [] }, where)
  if (written.length === 0) throw new UsageError('--to takes the ids of diagrams with commas between them: --to town,harbour', 'apply')
  if (written.length > MOST_NAMED) throw new UsageError(`--to takes ${MOST_NAMED} diagrams at the most; --all is every one of the workspace.`, 'apply')
  const file = written.find((one) => parseDiagramRef(one, ctx.io.cwd, ctx.io.home).kind === 'file')
  if (file !== undefined) throw new UsageError(`--to takes the ids of diagrams of the workspace, not the paths of files. For one file: ${commandName()} apply ./town${TECH.drawing.written} <ops.json|->`, 'apply')
  return diagramsAsked(ctx, { values: {}, positionals: [...new Set(written.map((one) => idFound(one, there) ?? one))] }, where)
}

/** The originals that the copies in a diagram name: none where it cannot be read, which is said where the batch is applied to it. */
async function originalsIn(where: Where, id: string, cwd: string): Promise<string[]> {
  const read = await inWorkspace(where, exactId(id), cwd).read().catch(() => undefined)
  return read === undefined ? [] : [...new Set(Object.values(subDiagramsOf(read.document)).flatMap(({ copyOf }) => copyOf ?? []))]
}

/** Which diagram holds copies of which, for these diagrams and for all that theirs lead to. */
async function copiesFrom(where: Where, ids: readonly string[], there: ReadonlySet<string>, cwd: string): Promise<Map<string, string[]>> {
  const originals = new Map<string, string[]>()
  const met = new Set(ids.filter((id) => there.has(id)))
  // The set grows while it is walked.
  for (const id of met) {
    const named = (await originalsIn(where, id, cwd)).filter((one) => there.has(one))
    originals.set(id, named)
    for (const one of named) met.add(one)
  }
  return originals
}

/** The ids with each after those that it holds copies of. In a ring there is no such order: those stay as they come. */
export function originalsFirst(ids: readonly string[], originals: ReadonlyMap<string, readonly string[]>): string[] {
  const wanted = new Set(ids)
  const placed = new Set<string>()
  for (const id of ids) {
    const way = placed.has(id) ? [] : [id]
    while (way.length > 0) {
      const at = way[way.length - 1]
      const before = originals.get(at)?.find((one) => wanted.has(one) && !placed.has(one) && !way.includes(one))
      if (before !== undefined) way.push(before)
      else placed.add(way.pop() ?? at)
    }
  }
  return [...placed]
}

/** The shortest way from a diagram over the originals of its copies back to itself, that diagram first; undefined where there is none. `through`: whether the first step may go over this original. */
export function ringOf(id: string, originals: ReadonlyMap<string, readonly string[]>, through: (original: string) => boolean): string[] | undefined {
  const from = new Map<string, string>()
  const next = [id]
  // The list grows while it is walked.
  for (const at of next) {
    for (const one of originals.get(at) ?? []) {
      if (at === id && !through(one)) continue
      if (one === id) {
        const ring = [at]
        for (let back = from.get(at); back !== undefined; back = from.get(back)) ring.unshift(back)
        return ring
      }
      if (from.has(one)) continue
      from.set(one, at)
      next.push(one)
    }
  }
  return undefined
}

/** The most diagrams of a ring that its sentence names. */
const RING_NAMED = 6

function ringSaid(ring: readonly string[]): string {
  const [first, second = first, ...rest] = ring
  const steps = [`it holds a copy of ${second}`]
  let at = second
  for (const one of [...rest, ...(ring.length > 1 ? [first] : [])]) {
    steps.push(`${at} one of ${one}`)
    at = one
  }
  const more = steps.length - RING_NAMED
  return `${[...steps.slice(0, RING_NAMED), ...(more > 0 ? [`and so on over ${plural(more, 'more diagram')} back to ${first}`] : [])].join(', ')}. Each would grow at every update: take one of these copies out first.`
}

/** Which originals the operations bring copies up to date from: every one, where one of them names none. */
function originalsMeant(ops: readonly unknown[]): (original: string) => boolean {
  const froms = ops.flatMap((op) => (isRecord(op) && op.op === 'updateFromOriginal' ? [typeof op.from === 'string' ? originalId(op.from) : null] : []))
  return (original) => froms.includes(null) || froms.includes(original)
}

/** The way of a batch over several diagrams of a workspace. */
export interface WayOver {
  /** The ids in the order in which they take it. */
  order: string[]
  /** Which of them holds copies of which, where the batch brings copies up to date. */
  originals: ReadonlyMap<string, readonly string[]>
  /** @throws CliError for a diagram that holds a copy of one that holds a copy of it */
  refuseRing: (id: string) => void
}

/** Finds the way of a batch: one that brings copies up to date goes to an original before the diagrams that hold its copy. `there`: the diagrams of the workspace. */
export async function wayOver(where: Where, ops: readonly unknown[], ids: readonly string[], there: ReadonlySet<string>, cwd: string): Promise<WayOver> {
  if (!updatesCopies(ops)) return { order: [...ids], originals: new Map(), refuseRing: () => undefined }
  const originals = await copiesFrom(where, ids, there, cwd)
  const meant = originalsMeant(ops)
  const refuseRing = (id: string): void => {
    const ring = ringOf(id, originals, meant)
    if (ring) throw new CliError(ringSaid(ring), EXIT.refused, { changed: false })
  }
  return { order: originalsFirst(ids, originals), originals, refuseRing }
}

/** What one of the diagrams answered that took the batch. */
export interface Took {
  id: string
  label: string
  applied: Pick<AppliedDiagram, 'results' | 'warnings' | 'changed' | 'copies'>
}

/** The one sentence about a diagram, or the first of several. `count`: how many there are, in words. */
export const firstOf = (count: string, sentences: readonly string[]): string => `${count}${sentences.length === 1 ? '' : '. The first'}: ${sentences[0]}`

/** What an answer leaves to look at: what of the diagram's own work went, each on a line of its own, and the first of its other warnings. */
function leftToLookAt({ label, applied: { results, warnings } }: Took): { lost: ToLookAt[]; warned: ToLookAt[] } {
  const lost = [...new Set(lossesOf(results))]
  const others = warnings.filter((warning) => !lost.some((loss) => warning.includes(`: ${loss}`)))
  return {
    lost: lost.map((said) => ({ label, said })),
    warned: others.length === 0 ? [] : [{ label, said: firstOf(plural(others.length, lost.length === 0 ? 'warning' : 'more warning'), others) }],
  }
}

/** The most diagrams that the line of the changed ones names, and the most copies of each. */
const CHANGED_NAMED = 20
const COPIES_NAMED = 8

/** Names a changed diagram, with the original that each of its copies was brought up to date from. */
function changedNamed({ label, applied: { results } }: Took): string {
  const updated = updatedBy(results)
  return `${labelsSaid([label])}${updated.length === 0 ? '' : ` (${showSome(updated, ({ diagram, from }) => `${idToCopy(diagram)} from ${idToCopy(from)}`, COPIES_NAMED)})`}`
}

/** What a batch came to over several diagrams, in the words of the command and of the tools alike. */
export interface ToldOfSeveral {
  /** The line that counts. */
  head: string
  /** The line that names those that changed, where any did, then one for each that needs a look. */
  lines: string[]
  /** Those that hold copies which are behind after it. */
  left: string[]
}

/** `took`: in the order in which they took it. `refused`: those that did not, with why. */
export function toldOfSeveral(took: readonly Took[], refused: ReadonlyArray<{ id: string; label: string; said: string }>, { ops, originals, dryRun, notTried, stopped = false }: { ops: readonly unknown[]; originals: WayOver['originals']; dryRun: boolean; notTried: number; stopped?: boolean }): ToldOfSeveral {
  const updates = updatesCopies(ops)
  const meant = originalsMeant(ops)
  const changed = took.filter(({ applied }) => applied.changed)
  const known = took.every(({ applied }) => applied.changed !== undefined)
  const count = `${took.length} of ${plural(took.length + refused.length + notTried, 'diagram')}`
  const turned = !known || changed.length === took.length ? '' : changed.length === 0 ? ' Nothing in them changed.' : ` ${changed.length} ${dryRun ? 'would change' : 'changed'}.`
  const head = `${dryRun ? `Dry run: nothing was changed. The batch would be applied to ${count}.` : `Applied the batch to ${count}: each takes all of it or none.`}${turned}${notTried === 0 ? '' : stopped ? ` Stopped with ${notTried} left${dryRun ? '' : `: ${notTried === 1 ? 'that one is as it was' : 'those are as they were'}`}.` : ` ${notTried} not tried.`}`

  const looks = took.map((one) => ({ one, ...leftToLookAt(one) }))
  // One with a line has said what stays as it is.
  const waits = !dryRun ? [] : looks.flatMap(({ one: { id, label, applied }, lost, warned }) =>
    applied.changed || lost.length + warned.length > 0 || !originals.get(id)?.some((of) => changed.some((other) => other.id === of)) ? [] : [{ label, said: 'holds a copy of a diagram that would change, so more may come once that is changed.' }])
  const look = linesToLookAt([...looks.flatMap(({ lost }) => lost), ...refused.map(({ label, said }) => ({ label, said: `not changed: ${said}` })), ...looks.flatMap(({ warned }) => warned), ...waits])

  // By the diagram that holds them: the originals that were changed in this run and whose copies were not brought up to date after it.
  const behind = new Map<string, string[]>()
  for (const { id, applied } of took) {
    if (updates) behind.set(id, (behind.get(id) ?? []).filter((original) => !meant(original)))
    for (const holder of applied.copies?.behind ?? []) behind.set(holder, [...(behind.get(holder) ?? []), id])
  }
  // One that refused the update has said why.
  const refusedIds = new Set(updates ? refused.map(({ id }) => id) : [])
  const left = [...behind].flatMap(([id, from]) => (from.length > 0 && !refusedIds.has(id) ? [id] : [])).sort()
  return { head, lines: [...(changed.length === 0 ? [] : [`${dryRun ? 'Would change' : 'Changed'}: ${showSome(changed, changedNamed, CHANGED_NAMED)}.`]), ...look], left }
}

export async function applySeveral(ctx: Context, args: Parsed, ops: readonly unknown[], options: ApplyOptions): Promise<Outcome> {
  const where = await resolveWhere(ctx.globals, ctx.io)
  const there = new Set((where.kind === 'server' ? await where.client.list() : await where.workspace.list()).map(({ id }) => id))
  const byId = new Map((await asked(ctx, args, where, there)).map((one) => [one.named.id, one]))
  const { order, originals, refuseRing } = await wayOver(where, ops, [...byId.keys()], there, ctx.io.cwd)
  const diagrams = order.flatMap((id) => byId.get(id) ?? [])
  const { dryRun = false } = options

  // A batch for every diagram follows only the copies that the workspace put in; with --to somebody chose the diagrams.
  const notedCopies = updatesCopies(ops) && flag(args, 'all') === true

  const took: Took[] = []
  const stop = heardStop()
  const items = diagrams.map(({ label, named, open }): Item => ({
    label,
    named,
    run: () => stop.during(async ({ mayWrite }) => {
      refuseRing(named.id)
      const handle = await open()
      await mayWrite()
      const applied = await handle.apply(ops, { ...options, ...(notedCopies && { notedCopies }) })
      took.push({ id: named.id, label, applied })
      return { json: { ...appliedJson(handle, applied, applied.results, dryRun), ...(applied.changed === undefined ? {} : { changed: applied.changed }) }, text: '' }
    }),
  }))

  // Nothing is written while it runs: the answer counts first, and names those alone that changed or need a look.
  const outcome = await oneByOne({ ...ctx, json: true }, items, () => '', { stop: stop.signal }).finally(stop.noLonger)
  const { results, notTried = 0, stopped } = outcome.json as { results: Array<{ ok: boolean; error?: string }>; notTried?: number; stopped?: boolean }
  const refused = results.flatMap(({ ok, error = '' }, at) => (ok ? [] : [{ id: diagrams[at].named.id, label: diagrams[at].label, said: error }]))
  const { head, lines, left } = toldOfSeveral(took, refused, { ops, originals, dryRun, notTried, stopped })
  if (left.length > 0) lines.push(copiesLeftSaid(left, { door: 'cli', command: commandName(), place: placeTyped(ctx.globals) }))
  return { ...outcome, json: { ...(outcome.json as Record<string, unknown>), ...(left.length > 0 && { copies: { behind: left } }) }, text: [head, ...lines].join('\n') }
}
