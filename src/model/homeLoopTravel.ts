import { dropHomeLoops, homeLoopsOf, tallyHomeLoops, trueHomeLoop } from './homeLoop'
import { newId } from './ids'
import type { DiagramContent, HomeLoop, ID } from './types'
import { count, LIMITS } from './validate'

/**
 * Loops travel with their shapes: where shapes of one diagram go into another (a wrap, an Unwrap), a loop whose
 * home and end both go is moved with them, whole; a loop of which one of the two goes is let go. Where shapes are
 * copied (./copy.ts), a loop whose home and end are both copied is copied with them, and its original stays. The
 * one rule of it, in two halves: `homeLoopsTravel` reckons and changes nothing, `carryHomeLoops` moves what was
 * reckoned. And the sentences that count what was let go or not copied, for the app and for the answer of an
 * operation.
 */

type Loops = Pick<DiagramContent, 'nodes' | 'loops'>

/** What becomes of the loops of a diagram when shapes of it go into another. Nothing in it is an object of either diagram. */
export interface HomeLoopsTravel {
  /** The loops whose home and end both go, in the order the giving diagram holds them: the id each has there and the id it goes under. */
  go: Array<{ from: ID; id: ID }>
  /** The loops that are let go because their two shapes are no longer in one diagram. */
  split: ID[]
  /** The loops whose two shapes go and for which the taking diagram has no room: let go too, never kept past what a file keeps. */
  full: ID[]
}

/**
 * Reckons what becomes of the loops of `giving` when its shapes among `shapes` go into `taking` (null: a new
 * diagram), each under the id that `shapes` says for it, and changes nothing. A loop whose home and end both go
 * goes with them under its own id, or under a new one from `make` where the taking diagram holds something
 * under that id among its loops; one of which a single shape goes is let go; one of which neither goes is not
 * named. `taking` is that diagram with the shapes that will stand in it beside those that come: its loops are
 * counted against them. A loop that the rules of a loop would refuse there (a second one of its home and end) is
 * let go with the split ones, and one that would be more than a file keeps of one diagram is let go as `full`:
 * the first that come are the ones kept. With `copies` the loops that go are copies of loops that stay: each
 * goes under a new id from `make`, and no more go than `copies.room`, the loops that the whole document still
 * has room for: the rest are `full` too, and no id is made for them.
 */
export function homeLoopsTravel(giving: Loops, taking: Loops | null, shapes: ReadonlyMap<ID, ID>, make: () => ID = () => newId('h'), copies?: { room: number }): HomeLoopsTravel {
  const travel: HomeLoopsTravel = { go: [], split: [], full: [] }
  const loops = homeLoopsOf(giving).filter((loop) => shapes.has(loop.home) || shapes.has(loop.end))
  if (loops.length === 0) return travel
  const come = Object.fromEntries([...shapes].filter(([from]) => Object.hasOwn(giving.nodes, from)).map(([from, id]) => [id, giving.nodes[from]]))
  const tally = tallyHomeLoops({ nodes: { ...taking?.nodes, ...come }, loops: taking?.loops })
  const taken = new Set(Object.keys(taking?.loops ?? {}))
  for (const loop of loops) {
    const home = shapes.get(loop.home)
    const end = shapes.get(loop.end)
    if (home === undefined || end === undefined || tally.whyNot(home, end) !== null) travel.split.push(loop.id)
    else if (tally.held() >= LIMITS.loops || (copies !== undefined && travel.go.length >= copies.room)) travel.full.push(loop.id)
    else {
      let id = copies ? make() : loop.id
      while (taken.has(id)) id = make()
      taken.add(id)
      travel.go.push({ from: loop.id, id })
      tally.add({ ...loop, id, home, end })
    }
  }
  return travel
}

/**
 * Carries out what `homeLoopsTravel` reckoned, in place, once the shapes stand in `taking`: each loop that goes
 * is laid there after the loops that stand there, in the order it had, with its home, its end and the shapes
 * that it passes under the ids of `shapes`, and held to the rule of those shapes against the shapes of the
 * taking diagram (`trueHomeLoop`): a shape that it passed and that did not come leaves its list. Every loop that
 * goes or is let go leaves `giving`. A loop that the giving diagram no longer holds is passed over.
 */
export function carryHomeLoops(giving: Pick<DiagramContent, 'loops'>, taking: Loops, shapes: ReadonlyMap<ID, ID>, travel: HomeLoopsTravel): void {
  const held = giving.loops ?? {}
  // Only as much of a list as a loop may pass is read; an entry that names no shape that came is no shape there.
  const passed = (list: unknown): ID[] => (Array.isArray(list) ? list.slice(0, LIMITS.loopMembers).map((shape) => shapes.get(shape) as ID) : [])
  const came: Array<[ID, HomeLoop]> = []
  for (const { from, id } of travel.go) {
    const loop = Object.hasOwn(held, from) ? held[from] : undefined
    const home = shapes.get(loop?.home as ID)
    const end = shapes.get(loop?.end as ID)
    if (!loop || home === undefined || end === undefined) continue
    came.push([id, trueHomeLoop(taking.nodes, { ...loop, id, home, end, ...(loop.out === undefined ? {} : { out: passed(loop.out) }), ...(loop.back === undefined ? {} : { back: passed(loop.back) }) })])
  }
  if (came.length > 0) taking.loops = { ...taking.loops, ...Object.fromEntries(came) }
  dropHomeLoops(giving, [...travel.go.map((one) => one.from), ...travel.split, ...travel.full])
}

/** The loops of a diagram that leave this shape or end at it, by their ids: they go when the shape goes. */
export function homeLoopsAt(content: Loops, shape: ID): ID[] {
  return homeLoopsOf(content).filter((loop) => loop.home === shape || loop.end === shape).map((loop) => loop.id)
}

const counted = (n: number, why: string, whyOfOne: string): string => (n === 0 ? '' : n === 1 ? `1 loop was let go: ${whyOfOne}.` : `${count(n)} loops were let go: ${why}.`)

/**
 * What is said of the loops that a move of shapes into another diagram let go, by the app and in the answer of
 * the operation: those that were split, then those that found no room. Empty when none was let go.
 */
export function homeLoopsLetGoSentence({ split, full }: Pick<HomeLoopsTravel, 'split' | 'full'>): string {
  const room = `a diagram keeps ${count(LIMITS.loops)} loops at the most`
  return [counted(split.length, 'their two shapes are no longer in one diagram', 'its two shapes are no longer in one diagram'), counted(full.length, room, room)].filter((said) => said !== '').join(' ')
}

/**
 * What is said of the loops of copied shapes that were not copied because no room was left for them, by the app
 * and in the answer of the operation: the originals keep theirs, so none is let go. Empty when all were copied.
 */
export function homeLoopsNotCopiedSentence(past: number): string {
  const room = `a diagram keeps ${count(LIMITS.loops)} loops at the most, and a document ${count(LIMITS.loopsInAll)}`
  return past === 0 ? '' : past === 1 ? `1 loop was not copied: ${room}.` : `${count(past)} loops were not copied: ${room}.`
}

/**
 * What the answer of the operation says of the loops that a move of shapes into the diagram inside another shape
 * let go, each by its id in `named`. Empty when none was let go.
 */
export function homeLoopsLeftBehindSentence(gone: number, named: string): string {
  return gone === 0 ? '' : `${gone === 1 ? '1 loop' : `${count(gone)} loops`} (${named}) ${gone === 1 ? 'was' : 'were'} let go: a loop does not go inside with its shapes.`
}

/**
 * What is said of the loops after an Unwrap, by the app and in the answer of the operation: those of the diagram
 * inside that were let go, then those at the shape itself, which went with it. Empty when there was neither.
 */
export function homeLoopsUnwrappedSentence({ homeLoops, homeLoopsAtShape }: { homeLoops: Pick<HomeLoopsTravel, 'split' | 'full'>; homeLoopsAtShape: readonly ID[] }): string {
  const at = homeLoopsAtShape.length
  const went = at === 0 ? '' : at === 1 ? '1 loop of the unwrapped shape went with it.' : `${count(at)} loops of the unwrapped shape went with it.`
  return [homeLoopsLetGoSentence(homeLoops), went].filter((said) => said !== '').join(' ')
}
