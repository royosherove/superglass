import type { Color, DiagramContent, HomeLoop, ID } from './types'

/**
 * Loops as people mean them: a thing that runs from its home shape out to its end shape and back (`HomeLoop`).
 * This file is the one way to a diagram's loops: nothing outside src/model reads the key `loops` itself.
 */

/** The colours a loop takes when none is given, in the order they are handed out at one shape. */
export const HOME_LOOP_COLORS: readonly Color[] = ['#41e0ff', '#3ddc97', '#c4a7ff', '#ff8fb1', '#ff9d5c', '#8fb4ff']

type Loops = Pick<DiagramContent, 'nodes' | 'loops'>

/**
 * The loops of a diagram in the order they were made: those whose home and end are both shapes of it. A loop
 * that lost a shape is not handed on, so no reader has to ask. Nor is what memory holds in a loop's place and is
 * none (nothing at all, a home that is no text): the writer asks here and must not throw.
 */
export function homeLoopsOf(content: Loops): HomeLoop[] {
  const isShape = (id: unknown) => typeof id === 'string' && Object.hasOwn(content.nodes, id)
  return Object.values(content.loops ?? {}).filter((loop: HomeLoop | null) => isShape(loop?.home) && isShape(loop?.end))
}

/** Adds the loop to the diagram it is handed, after the loops that are there. The diagram itself is changed. */
export function putHomeLoop(content: Pick<DiagramContent, 'loops'>, loop: HomeLoop): void {
  content.loops = { ...content.loops, [loop.id]: loop }
}

/** Why there can be no loop from this home to this end, or null when there can. */
export type NoHomeLoop = { why: 'noHome' } | { why: 'noEnd' } | { why: 'same' } | { why: 'taken'; by: ID }

/** What the rules of a loop ask of the loops that are there. */
export interface HomeLoopTally {
  /**
   * The rules of a loop, in one place: its home and its end are shapes of the diagram, they are two shapes, and
   * no other loop runs from this home to this end. A loop from B to A beside one from A to B is allowed.
   */
  whyNot(home: ID, end: ID): NoHomeLoop | null
  /** The colour of a new loop at this home: the first that no loop at the shape wears, and round again after the last. */
  nextColor(home: ID): Color
  /** Counts a loop that was added to the diagram since. */
  add(loop: HomeLoop): void
}

/**
 * The loops of a diagram counted once, so that a question costs the same however many loops there are: which
 * pairs of home and end are taken, and at each shape how many loops it has and which colours they wear. Whoever
 * adds many loops one after another (the reader of a file) asks one tally and tells it of each loop it keeps.
 */
export function tallyHomeLoops(content: Loops): HomeLoopTally {
  const taken = new Map<ID, Map<ID, ID>>()
  const worn = new Map<ID, { loops: number; colors: Set<string> }>()
  const wears = (shape: ID, color: Color) => {
    const at = worn.get(shape) ?? { loops: 0, colors: new Set() }
    at.loops++
    at.colors.add(color.toLowerCase())
    worn.set(shape, at)
  }
  const add = (loop: HomeLoop) => {
    const ends = taken.get(loop.home) ?? new Map<ID, ID>()
    // Of two loops of one pair, the first is the one that took it.
    if (!ends.has(loop.end)) ends.set(loop.end, loop.id)
    taken.set(loop.home, ends)
    wears(loop.home, loop.color)
    if (loop.end !== loop.home) wears(loop.end, loop.color)
  }
  for (const loop of homeLoopsOf(content)) add(loop)
  return {
    whyNot(home, end) {
      if (!Object.hasOwn(content.nodes, home)) return { why: 'noHome' }
      if (!Object.hasOwn(content.nodes, end)) return { why: 'noEnd' }
      if (home === end) return { why: 'same' }
      const by = taken.get(home)?.get(end)
      return by === undefined ? null : { why: 'taken', by }
    },
    nextColor(home) {
      const at = worn.get(home)
      const free = HOME_LOOP_COLORS.find((color) => !at?.colors.has(color))
      return free ?? HOME_LOOP_COLORS[(at?.loops ?? 0) % HOME_LOOP_COLORS.length]
    },
    add,
  }
}

/** Why there can be no loop from this home to this end among the loops of this diagram, or null when there can. */
export function whyNoHomeLoop(content: Loops, home: ID, end: ID): NoHomeLoop | null {
  return tallyHomeLoops(content).whyNot(home, end)
}

/** The colour of a new loop at this home among the loops of this diagram. */
export function nextHomeLoopColor(content: Loops, home: ID): Color {
  return tallyHomeLoops(content).nextColor(home)
}
