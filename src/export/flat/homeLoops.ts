import { layoutHomeLoops } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { hiddenHomeLoopTrip, homeLoopsOf } from '../../model/homeLoop'
import type { ArchDocument, Color, HomeLoop, ID, NodeItem, Vec3 } from '../../model/types'
import { drawnHomeLoop, HOME_LOOP_LOOK } from '../../scene/homeLoops/drawn'
import { homeLoopTextsDrawn } from '../../scene/homeLoops/labelPlace'
import { headPath } from './connectors'
import { growBox, pathBox, unionBox } from './path'
import type { Box, PathCommand, Pt } from './path'
import { soundHomeLoopColor } from './sound'
import type { FlatHead, FlatHomeLoop, FlatLabel } from './types'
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

/** Makes the label of a text of a loop, centred on a place of the plan, in a colour: the page's own maker of the label of a line. */
export type LineLabelMaker = (text: string, at: Pt, color: Color) => FlatLabel

/**
 * One loop of the page between its two shapes, in its own colour as a page of this background shows it. Null
 * for a loop of which a number is not finite or nothing is drawn: nothing reaches a file unchecked (./sound.ts).
 */
function flatHomeLoop({ loop, laid }: LaidLoop, home: NodeItem, end: NodeItem, background: Color, nameOf: (shape: NodeItem) => string, labelOf: LineLabelMaker): FlatHomeLoop | null {
  // Only what is seen from above is read, so the height of the layer does not matter.
  const drawn = drawnHomeLoop(laid, home, end, soundHomeLoopColor(loop.color), background, 0, hiddenHomeLoopTrip(loop))
  const stretches = runsOf(drawn.segments)
  const heads = drawn.heads.map(({ at, direction }) => ({ tip: plan(at), direction: plan(direction) }))
  // The texts stand by the rule of the 2D view, in the colour of the loop: each label is made once, and the place
  // that the stage asks is asked for its plate as the page measures it, clear of the arrowheads.
  const texts = homeLoopTextsDrawn(loop, { laid, home, end, height: drawn.height, heads: drawn.heads }, (text) => {
    const label = labelOf(text, { x: 0, y: 0 }, drawn.color)
    return { label, halfWidth: label.width / 2 + (label.plate?.padX ?? 0), halfHeight: label.height / 2 + (label.plate?.padY ?? 0) }
  })
  const labels = texts.map(({ plate, at }) => ({ ...plate.label, ...plan(at) }))
  if (stretches.length === 0 || ![...stretches.flat(), ...heads.flatMap(({ tip, direction }) => [tip, direction]), ...labels].every(finite)) return null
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
    ...(labels.length > 0 ? { labels } : {}),
  }
}

/**
 * The loops of a page whose shapes are `nodes`, on a page of the colour `background`, each with the layer of
 * its home. The layout is asked with the shapes that the page draws, as the stage asks it with the shapes that
 * it shows: a loop of which a shape is not on the page takes no room among the others.
 */
export function flatHomeLoops(doc: ArchDocument, nodes: ReadonlyMap<ID, NodeItem>, background: Color, nameOf: (shape: NodeItem) => string, labelOf: LineLabelMaker): { layerId: ID; loop: FlatHomeLoop }[] {
  // The shapes of the page stand as the page draws them: every number of them finite.
  const page = { ...doc, nodes: { ...doc.nodes, ...Object.fromEntries(nodes) } }
  return homeLoopsToDraw(page, new Set(nodes.keys())).flatMap((laid) => {
    const home = page.nodes[laid.loop.home]
    const loop = flatHomeLoop(laid, home, page.nodes[laid.loop.end], background, nameOf, labelOf)
    return loop ? [{ layerId: home.layerId, loop }] : []
  })
}

/** The outline of an arrowhead of a loop: the head that a file draws on a connector of that width. */
export function homeLoopHeadPath(head: FlatHead, width: number): PathCommand[] {
  return headPath('arrow', head.tip, head.direction, width) ?? []
}

/** Everything the loop draws, as a box in plan coordinates: its line, its arrowheads and the plates of its texts. */
export function homeLoopBox(loop: FlatHomeLoop): Box {
  let line: Box | null = null
  for (const p of loop.stretches.flat()) line = unionBox(line, { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y })
  let box = growBox(line as Box, loop.width / 2)
  for (const head of loop.heads) box = unionBox(box, pathBox(homeLoopHeadPath(head, loop.width))) as Box
  for (const { x, y, width, height, plate } of loop.labels ?? []) {
    const [halfWidth, halfHeight] = [width / 2 + (plate?.padX ?? 0), height / 2 + (plate?.padY ?? 0)]
    box = unionBox(box, { minX: x - halfWidth, minY: y - halfHeight, maxX: x + halfWidth, maxY: y + halfHeight }) as Box
  }
  return box
}
