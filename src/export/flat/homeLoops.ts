import { layoutHomeLoops } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { hiddenHomeLoopTrip, homeLoopsOf } from '../../model/homeLoop'
import type { ArchDocument, Color, HomeLoop, ID, NodeItem, Vec3 } from '../../model/types'
import { drawnHomeLoop, HOME_LOOP_LOOK } from '../../scene/homeLoops/drawn'
import { headPath } from './connectors'
import { growBox, pathBox, unionBox } from './path'
import type { Box, PathCommand, Pt } from './path'
import { soundHomeLoopColor } from './sound'
import type { FlatHead, FlatHomeLoop } from './types'
import { xmlSafe } from './xml'

/**
 * The loops of a page: each as the 2D view draws it. How a loop lies and what is drawn of it is asked of the
 * functions that the stage asks (`layoutHomeLoops`, `drawnHomeLoop`): nothing here works out an ellipse, a gap or
 * where an arrowhead stands.
 */

/** A loop with how it lies among the shapes of a page. */
export interface LaidLoop {
  loop: HomeLoop
  laid: LaidHomeLoop
}

/**
 * The loops that a page draws, in the order the diagram holds them: those that are laid among the shapes that
 * the page shows and have something to draw. The 2D view draws by the same two conditions (`loopsToDraw` of
 * scene/homeLoops/sheaves.ts, which packs the arrays of the stage as well): a test holds the two equal.
 */
export function homeLoopsToDraw(doc: ArchDocument, shown: ReadonlySet<ID>): LaidLoop[] {
  const laid = layoutHomeLoops(doc, { shown })
  return homeLoopsOf(doc).flatMap((loop) => {
    const ring = laid.get(loop.id)
    return ring && !ring.unseen ? [{ loop, laid: ring }] : []
  })
}

/** What a loop is called in a file, by the names of its two shapes: it tells the loop from a connector between the same two. */
export function homeLoopName(home: string, end: string): string {
  return `Loop from ${home} to ${end}`
}

/** Seen from above: world (x, z) is plan (x, y). */
const plan = (p: Pick<Vec3, 'x' | 'z'>): Pt => ({ x: p.x, y: p.z })

/** Pairs of points as runs: a pair that begins where the pair before it ended goes on that run. */
function runsOf(pairs: readonly Vec3[]): Pt[][] {
  const runs: Pt[][] = []
  for (let at = 0; at < pairs.length; at += 2) {
    const from = pairs[at]
    const before = pairs[at - 1]
    if (!before || before.x !== from.x || before.z !== from.z) runs.push([plan(from)])
    runs[runs.length - 1].push(plan(pairs[at + 1]))
  }
  return runs
}

const finite = (p: Pt): boolean => Number.isFinite(p.x) && Number.isFinite(p.y)

/**
 * One loop of the page between its two shapes, in its own colour as a page of this background shows it. Null
 * for a loop of which a number is not finite or nothing is drawn: nothing reaches a file unchecked (./sound.ts).
 */
function flatHomeLoop({ loop, laid }: LaidLoop, home: NodeItem, end: NodeItem, background: Color, nameOf: (shape: NodeItem) => string): FlatHomeLoop | null {
  // Only what is seen from above is read, so the height of the layer does not matter.
  const drawn = drawnHomeLoop(laid, home, end, soundHomeLoopColor(loop.color), background, 0, hiddenHomeLoopTrip(loop))
  const stretches = runsOf(drawn.segments)
  const heads = drawn.heads.map(({ at, direction }) => ({ tip: plan(at), direction: plan(direction) }))
  if (stretches.length === 0 || ![...stretches.flat(), ...heads.flatMap(({ tip, direction }) => [tip, direction])].every(finite)) return null
  return {
    id: loop.id,
    name: xmlSafe(homeLoopName(nameOf(home), nameOf(end))),
    homeId: home.id,
    endId: end.id,
    crossLayer: home.layerId !== end.layerId,
    stretches,
    heads,
    color: drawn.color,
    width: HOME_LOOP_LOOK.width,
  }
}

/**
 * The loops of a page whose shapes are `nodes`, on a page of the colour `background`, each with the layer of
 * its home. The layout is asked with the shapes that the page draws, as the stage asks it with the shapes that
 * it shows: a loop of which a shape is not on the page takes no room among the others.
 */
export function flatHomeLoops(doc: ArchDocument, nodes: ReadonlyMap<ID, NodeItem>, background: Color, nameOf: (shape: NodeItem) => string): { layerId: ID; loop: FlatHomeLoop }[] {
  // The shapes of the page stand as the page draws them: every number of them finite.
  const page = { ...doc, nodes: { ...doc.nodes, ...Object.fromEntries(nodes) } }
  return homeLoopsToDraw(page, new Set(nodes.keys())).flatMap((laid) => {
    const home = page.nodes[laid.loop.home]
    const loop = flatHomeLoop(laid, home, page.nodes[laid.loop.end], background, nameOf)
    return loop ? [{ layerId: home.layerId, loop }] : []
  })
}

/** The outline of an arrowhead of a loop: the head that a file draws on a connector of that width. */
export function homeLoopHeadPath(head: FlatHead, width: number): PathCommand[] {
  return headPath('arrow', head.tip, head.direction, width) ?? []
}

/** Everything the loop draws, as a box in plan coordinates: its line and its arrowheads. */
export function homeLoopBox(loop: FlatHomeLoop): Box {
  let line: Box | null = null
  for (const p of loop.stretches.flat()) line = unionBox(line, { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y })
  let box = growBox(line as Box, loop.width / 2)
  for (const head of loop.heads) box = unionBox(box, pathBox(homeLoopHeadPath(head, loop.width))) as Box
  return box
}
