import { homeLoopsOf } from '../model/homeLoop'
import { isLayerVisible } from '../model/layers'
import type { ArchDocument, DiagramContent, HomeLoop, ID } from '../model/types'
import { sameWay } from '../visited/history'
import { diagramAt, openWay } from '../visited/standing'
import { whatChanged } from './whatChanged'
import type { Changed } from './whatChanged'

/**
 * The rules of the flags on what others changed, pure: which changes are one run, what a later change does to a
 * flag that stands, which flags an Undo takes off, and whether a flagged item has a place on the stage. The
 * page's memory (src/store/flags.ts) keeps what these answer and decides nothing itself.
 *
 * A RUN is what others changed while the person sent nothing between (as the app's Undo has it: a run of
 * outside changes is one step). It keeps ONE drawing: the file as the run's last change left it, which is how
 * others left every item the run flagged. An Undo that changes a flagged item away from that takes the item's
 * flag off, by value, whatever object the Undo handed back and however far back it went.
 */

/** One item others changed, until it is clicked or cleared. */
export interface Flag {
  /** The item, among everything a drawing holds: `flagKey`. */
  key: string
  changed: Changed
  /** Who changed it, by the name the server gives; null where nobody is named. */
  by: string | null
}

export interface Run {
  /** The drawing as the run's last change left the file: the next change that starts from this very object goes on with the run. */
  after: ArchDocument
  flags: readonly Flag[]
  /** What the run removed and the page has not said yet, each with who removed it. */
  unsaid: readonly Flag[]
}

/** How long a run must be quiet before what it removed is said, once. */
export const QUIET_MS = 600

/** How many runs keep a drawing of their own: beyond it the two oldest become one, which keeps the newer drawing. */
export const MOST_RUNS = 8

/** An item among everything a drawing holds: its kind, the way to its diagram or its scenario, its id. */
export function flagKey(changed: Pick<Changed, 'kind' | 'id' | 'way' | 'scenario'>): string {
  return [changed.kind, changed.scenario?.id ?? changed.way.join('/'), changed.id].join(':')
}

/** A flag that stands and a later change of the same item, as one: what was added stays added, what was changed twice says both. */
function together(old: Changed, now: Changed): Changed {
  if (old.how === 'added' && now.how === 'changed') return { ...now, how: 'added', which: [] }
  if (old.how === 'changed' && now.how === 'changed') return { ...now, which: [...new Set([...old.which, ...now.which])] }
  return now
}

/** A run that still has something to keep a drawing for. */
const holds = (run: Run): boolean => run.flags.length > 0 || run.unsaid.length > 0

/** The two oldest runs as one, while there are more than `MOST_RUNS`. */
function bounded(runs: readonly Run[]): readonly Run[] {
  if (runs.length <= MOST_RUNS) return runs
  const [first, second, ...rest] = runs
  return bounded([{ after: second.after, flags: [...first.flags, ...second.flags], unsaid: [...first.unsaid, ...second.unsaid] }, ...rest])
}

/**
 * The runs after others changed the drawing from `before` to `after`. The change goes on with the last run
 * when it starts from the very drawing that run ended on (the person sent nothing between), else it begins a
 * run. An item that wears a flag already keeps ONE flag, which goes to the run of its newest change. A change
 * of nothing a flag stands for flags nothing.
 */
export function noted(runs: readonly Run[], before: ArchDocument, after: ArchDocument, by: string | null): readonly Run[] {
  const last = runs[runs.length - 1]
  const goesOn = last !== undefined && last.after === before
  const standing = new Map(runs.flatMap((run) => run.flags).map((flag) => [flag.key, flag]))
  const fresh = whatChanged(before, after).map((changed): Flag => {
    const key = flagKey(changed)
    const stands = standing.get(key)
    return { key, changed: stands ? together(stands.changed, changed) : changed, by }
  })
  if (fresh.length === 0) return goesOn ? [...runs.slice(0, -1), { ...last, after }] : runs
  const again = new Set(fresh.map((flag) => flag.key))
  // An item that changed again has its one flag in this change, and what was said of it is said anew: one removed and back is not said as removed.
  const untouched = (flag: Flag): boolean => !again.has(flag.key)
  const older = runs.map((run) => ({ ...run, flags: run.flags.filter(untouched), unsaid: run.unsaid.filter(untouched) }))
  const removed = fresh.filter((flag) => flag.changed.how === 'removed')
  const open = goesOn ? older[older.length - 1] : { flags: [], unsaid: [] }
  const run: Run = { after, flags: [...open.flags, ...fresh], unsaid: [...open.unsaid, ...removed] }
  return bounded([...(goesOn ? older.slice(0, -1) : older), run].filter(holds))
}

/** The runs with their flags sifted, and what a flag that goes had left to say with it: a run with no flag left is dropped with the drawing it kept. */
function sifted(runs: readonly Run[], keeps: (flag: Flag, run: Run) => boolean): readonly Run[] {
  const next = runs.map((run) => ({ ...run, flags: run.flags.filter((flag) => keeps(flag, run)), unsaid: run.unsaid.filter((flag) => keeps(flag, run)) }))
  const same = next.every((run, at) => run.flags.length === runs[at].flags.length)
  return same ? runs : next.filter(holds)
}

/** The runs without the flags of these items. */
export function withoutFlags(runs: readonly Run[], keys: ReadonlySet<string>): readonly Run[] {
  return sifted(runs, (flag) => !keys.has(flag.key))
}

/**
 * The runs after an Undo took the drawing from `was` to `now`: a flag goes when the Undo changed its item and
 * the item is no longer as others left it (their change, or more, was taken back), and when its item is gone
 * with the Undo. An Undo of the person's own later change of a flagged item puts the item back as others left
 * it: that flag stays.
 */
export function afterUndo(runs: readonly Run[], was: ArchDocument, now: ArchDocument): readonly Run[] {
  const stepped = new Set(whatChanged(was, now).map(flagKey))
  const left = new Map<Run, Set<string>>()
  const leftBehind = (run: Run): Set<string> => left.get(run) ?? left.set(run, new Set(whatChanged(run.after, now).map(flagKey))).get(run)!
  return withoutGone(sifted(runs, (flag, run) => !stepped.has(flag.key) || !leftBehind(run).has(flag.key)), now)
}

/**
 * Where a flagged item stands for the stage: `here` in the diagram that is open, on a layer that is shown; else
 * why it has no place there: on a `hidden` layer, `inside` a shape of the open diagram (or deeper), `elsewhere`
 * in a diagram that is not below the open one, `none` for what is no shape or connector of the drawing.
 */
export type Stands = 'here' | 'hidden' | 'inside' | 'elsewhere' | 'none'

/** Whether a change is of an item that stands in a diagram and that the stage can show: a shape, a connector or a loop that was not removed. */
const hasPlace = (changed: Changed): boolean => changed.how !== 'removed' && (changed.kind === 'shape' || changed.kind === 'connector' || changed.kind === 'loop')

/** The loops of a diagram by their ids, counted once for each version of it: a drawing may wear thousands of flags on loops, and each of them asks. */
const loopsById = new WeakMap<object, ReadonlyMap<ID, HomeLoop>>()

function loopOf(content: DiagramContent, id: ID): HomeLoop | undefined {
  const loops = loopsById.get(content) ?? new Map(homeLoopsOf(content).map((loop) => [loop.id, loop]))
  loopsById.set(content, loops)
  return loops.get(id)
}

/** The shapes by which an item stands in its diagram: a shape itself, the two ends of a connector or of a loop. None where the diagram holds no such item. */
function standsBy(changed: Changed, content: DiagramContent): ID[] | undefined {
  if (changed.kind === 'shape') return content.nodes[changed.id] && [changed.id]
  if (changed.kind === 'connector') {
    const edge = content.edges[changed.id]
    return edge && [edge.source.nodeId, edge.target.nodeId]
  }
  const loop = loopOf(content, changed.id)
  return loop && [loop.home, loop.end]
}

/** The two shapes of a flagged loop, by which the stage goes to it in its own diagram; none where the loop is gone. */
export function loopEnds(changed: Changed, doc: ArchDocument): ID[] {
  const content = diagramAt(doc, changed.way)?.content
  return (content && standsBy(changed, content)) ?? []
}

/**
 * Whether the stage can show a flagged item, as far as the drawing says: a shape, a connector or a loop of the
 * open diagram on layers whose eye is open. What was removed, a layer, a scenario, a step, a what-if, a decision
 * and the drawing itself have no place on the stage: the walk of the flags goes to a decision as the first shape
 * or connector that it is about (`Changed.about`), where one is in the drawing.
 */
export function standsOnStage(changed: Changed, doc: ArchDocument): Stands {
  if (!hasPlace(changed)) return 'none'
  const open = openWay(doc)
  if (!sameWay(changed.way, open)) return sameWay(changed.way.slice(0, open.length), open) ? 'inside' : 'elsewhere'
  const layers = standsBy(changed, doc)?.map((id) => doc.nodes[id]?.layerId)
  if (!layers || layers.some((id) => id === undefined)) return 'none'
  return layers.every((id) => isLayerVisible(doc, id)) ? 'here' : 'hidden'
}

/**
 * The runs without the flags of shapes, connectors and loops that are no longer in the drawing: whoever removed
 * an item, its flag goes with it. What others removed is flagged as removed and stays.
 */
export function withoutGone(runs: readonly Run[], now: ArchDocument): readonly Run[] {
  const stillThere = (changed: Changed): boolean => {
    if (!hasPlace(changed)) return true
    const content = diagramAt(now, changed.way)?.content
    return content !== undefined && standsBy(changed, content) !== undefined
  }
  return sifted(runs, (flag) => stillThere(flag.changed))
}

/** What the runs removed and did not say yet, and the runs with it said. */
export function saying(runs: readonly Run[]): { removed: readonly Flag[]; runs: readonly Run[] } {
  const removed = runs.flatMap((run) => run.unsaid)
  if (removed.length === 0) return { removed, runs }
  return { removed, runs: runs.map((run) => ({ ...run, unsaid: [] })).filter((run) => run.flags.length > 0) }
}
