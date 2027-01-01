import { ownCopy } from '../model/ownCopy'
import type { DiagramContent, ID } from '../model/types'
import type { Count } from './layoutShapes'

/**
 * Other orders of an arrangement, tried until its connectors cross least. Pure: it is handed a way to lay an
 * order out and a way to count what that leaves, and lays nothing itself (./layout.ts does).
 *
 * An arrangement sets its units (a shape, a group, a zone with what stands in it) in lines: the ranks of each
 * connected part, and the parts of a layer in their row. The order it finds by itself untangles most of a flow,
 * but it reads neither the route of a connector nor the connectors between two lines of different layers. So an
 * arrangement whose connectors cross, as they are drawn, is laid again with two units of a line changed about,
 * or with a part mirrored, and the better of the two goes on. No unit leaves its line: not its rank, its layer
 * or its zone.
 *
 * What the arranger does by itself is kept where nothing crosses in it, and wherever no other order has fewer
 * crossings and no more to fix by hand. What follows a layout may turn that about: so the arrangement that the
 * tries end with is held beside the arranger's own once more, both finished (./layout.ts). The tries are made in one
 * fixed order and end at a bound of work, never at a time: the same drawing always gives the same arrangement.
 */

/** How the units of each line come into their order. */
export interface Ordering {
  /** As they stand in the drawing now, in place of the order that the arranger finds. */
  asTheyStand: boolean
  /** Then these pairs change places, one after another, each unit by the id of the shape that names it. */
  swaps: ReadonlyArray<readonly [ID, ID]>
}

export const FOUND_ORDER: Ordering = { asTheyStand: false, swaps: [] }

/** The lines of one arrangement, each unit by the id of the shape that names it: of a part its ranks, which are mirrored together. */
export type Lines = ID[][][]

/** What a layout is handed to try other orders: without it the order that the arranger finds stands. */
export interface OrdersAsked {
  /**
   * How often the connectors of an arrangement cross, as they are drawn once they have their sides: it gives them
   * those. Null where that takes more work than one count may.
   */
  crossings: (arranged: DiagramContent, moved: readonly ID[], told: Count) => number | null
  /** How many things an arrangement leaves to fix by hand, asked after its crossings. */
  toFix: (arranged: DiagramContent, told: Count) => number
  /**
   * What the drawing has once whoever asked has finished an arrangement: its connectors with their sides, cured
   * or tidied. `moved`: the shapes that stand elsewhere than before the layout. `arranged`: the shapes that it arranged.
   * Null where that takes more work than one such count may. Absent where nothing follows the sides. `taken`: this is
   * the arrangement that stands unless the other one is better, and `finishesTaken` held of it.
   */
  finished?: (content: DiagramContent, moved: readonly ID[], arranged: ReadonlySet<ID>, taken?: boolean) => Finished | null
  /**
   * Whether whoever asked finishes this arrangement to its end when it is taken, and keeps what it finished here. It is
   * then finished before the other one, which is finished only where this one took no more work than one count may.
   * Absent where an arrangement is finished anew at the end.
   */
  finishesTaken?: (content: DiagramContent, moved: readonly ID[]) => boolean
  /**
   * Whether the tries of a drawing go on after a gain from the pair behind it, and come to the first pair again at the
   * end. Absent, or for a drawing that it does not hold of, they begin anew at the first pair: in a drawing of many
   * units the bound would end them among the pairs that they asked before.
   */
  goesOn?: (drawing: DiagramContent) => boolean
  /** The tries of this layout end once they have told this much work, in the unit of `checkWork` (./check.ts). */
  workAtMost: number
  /** What the route of one connector is told as (`ROUTE_WORK`, ./check.ts). It is handed over, so that this file loads no check. */
  routeWork: number
  /** Hears the work of the tries. */
  told?: Count
}

/** What a finished arrangement leaves. */
export interface Finished {
  crossings: number
  toFix: number
}

/**
 * The most work that the tries of one layout do. A try of a drawing of 17 shapes and 17 connectors tells about
 * 100,000, and such a drawing takes about 25 of them.
 */
export const ORDERS_WORK_AT_MOST = 4_000_000

/** While a layout has more work than this left, its tries go on from orders that leave as much as the best one: in small drawings. */
const LEVEL_WHILE_LEFT = 3_000_000

/** Changes the places of the pairs of `swaps` that both stand in this line. */
export function swapped<T>(line: T[], nameOf: (one: T) => ID, swaps: Ordering['swaps']): void {
  if (swaps.length === 0) return
  const at = new Map(line.map((one, k) => [nameOf(one), k]))
  for (const [a, b] of swaps) {
    const from = at.get(a)
    const to = at.get(b)
    if (from === undefined || to === undefined) continue
    ;[line[from], line[to]] = [line[to], line[from]]
    at.set(a, to).set(b, from)
  }
}

type Swaps = Array<readonly [ID, ID]>

/** Every next step from an arrangement with these lines: two units of a line changed about, and a part mirrored. */
function* stepsFrom(lines: Lines): Generator<Swaps> {
  for (const ranks of lines) {
    for (const line of ranks) for (let i = 0; i < line.length; i++) for (let j = i + 1; j < line.length; j++) yield [[line[i], line[j]]]
    const mirrored = ranks.flatMap((line) => line.slice(0, line.length >> 1).map((unit, k) => [unit, line[line.length - 1 - k]] as const))
    // One pair alone is a step of its own already.
    if (mirrored.length > 1) yield mirrored
  }
}

/** Those steps with their numbers, from the one numbered `first` on and then those before it. */
function* stepsInTurn(lines: Lines, first: number): Generator<[number, Swaps]> {
  let number = 0
  for (const step of stepsFrom(lines)) if (number++ >= first) yield [number - 1, step]
  number = 0
  for (const step of stepsFrom(lines)) {
    if (number >= first) return
    yield [number++, step]
  }
}

/** An arrangement made on a copy of a drawing. */
export interface Tried {
  content: DiagramContent
  /** The shapes that stand elsewhere than before the layout: their connectors get their sides again. */
  moved: readonly ID[]
  /** The shapes that stand elsewhere than in the drawing that it was made of: the same ones, where that is the drawing before the layout. */
  movedHere: readonly ID[]
  lines: Lines
}

/** An arrangement and what it leaves. */
interface Counted extends Tried {
  crossings: number
  toFix: () => number
}

const stays = (one: Tried): boolean => one.movedHere.length === 0
const noWorse = (one: Counted, than: Counted): boolean => one.crossings <= than.crossings && one.toFix() <= than.toFix()
const better = (one: Counted, than: Counted): boolean => noWorse(one, than) && !noWorse(than, one)

/** An arrangement as a layout counts it before its cures: no connector has a bend, and each gets its sides again. */
function unbent(one: Tried): Tried {
  const content = ownCopy(one.content)
  for (const edge of Object.values(content.edges)) delete edge.waypoints
  return { ...one, content, moved: Object.keys(content.nodes) }
}

/**
 * The arrangement of `drawing` with the fewest crossings that the tries find. `lay` arranges a copy of a drawing in
 * an order. The one that is answered is asked whether it stands: laid out again it moves nothing, but in a few drawings
 * where the arranger does not come to rest by itself.
 */
export function fewestCrossings(drawing: DiagramContent, lay: (drawing: DiagramContent, ordering: Ordering) => Tried, asked: OrdersAsked): Tried {
  const own = lay(drawing, FOUND_ORDER)
  const connectors = Object.keys(drawing.edges).length
  // Where the bound has no room for the routes of two arrangements beside each other, none is counted.
  if (stays(own) || connectors < 2 || 4 * connectors * asked.routeWork > asked.workAtMost) return own
  let left = asked.workAtMost
  const told: Count = (units) => {
    left -= units
    asked.told?.(units)
  }
  const count = (tried: Tried): Counted | null => {
    const crossings = asked.crossings(tried.content, tried.moved, told)
    let toFix: number | undefined
    // The check is asked only of an arrangement whose crossings do not rule it out.
    return crossings === null ? null : { ...tried, crossings, toFix: () => (toFix ??= asked.toFix(tried.content, told)) }
  }

  /** The best arrangement of `from` that is found on the way from `start`, its own or the one in the order that its shapes stand in. */
  const search = (from: DiagramContent, start: Counted, asTheyStand = false): Counted => {
    let best = start
    // Orders that leave as much as the best one: in a small drawing the search goes on from them where no step leaves less.
    let level: Array<{ swaps: Swaps; tried: Counted }> = [{ swaps: [], tried: start }]
    const seen = new Set([JSON.stringify(start.lines)])
    const goesOn = asked.goesOn?.(from) === true
    let next = 0
    for (let at = level.shift(); at && best.crossings > 0; at = left > LEVEL_WHILE_LEFT || level[0]?.tried === best ? level.shift() : undefined) {
      for (const [number, step] of stepsInTurn(at.tried.lines, next)) {
        if (left <= 0) return best
        const swaps = [...at.swaps, ...step]
        const tried = count(lay(from, { asTheyStand, swaps }))
        if (!tried || seen.has(JSON.stringify(tried.lines)) || !noWorse(tried, best)) continue
        seen.add(JSON.stringify(tried.lines))
        if (noWorse(best, tried)) {
          level.push({ swaps, tried })
          continue
        }
        best = tried
        level = [{ swaps, tried }]
        if (goesOn) next = number + 1
        break
      }
    }
    return best
  }

  const first = count(own)
  if (!first || first.crossings === 0) return own
  // A drawing that stands as an earlier layout left it, in an order that its tries found, stays so.
  const stands = lay(drawing, { asTheyStand: true, swaps: [] })
  const stood = stays(stands) ? count(stands) : null
  if (stood && noWorse(stood, first)) return stood
  // The cures at the end of that layout led connectors round shapes, which may cross more: it chose before them. So
  // the crossings are compared without the bends, and what is left to fix with them.
  const chosen = stood && stood.toFix() <= first.toFix() ? count(unbent(stands)) : null
  if (stood && chosen && chosen.crossings <= first.crossings) return stood

  // The best one is laid out again from where its shapes stand, until that moves nothing or leaves no less.
  // Where the bound ends the tries they begin at the order that is nearer to a good one: at times that is the one of the drawing.
  const begun = asked.goesOn?.(drawing) ? (stood ?? count(stands)) : null
  for (let best = begun && better(begun, first) ? search(drawing, begun, true) : search(drawing, first); best !== first; ) {
    const again = lay(best.content, FOUND_ORDER)
    if (stays(again)) return best
    // A second layout would give their sides again to the connectors of the shapes that it moves, and to no other.
    const second = count({ ...again, content: ownCopy(again.content), moved: again.movedHere })
    const counted = count(again)
    if (!second || !counted) break
    if (second.crossings > 0 && noWorse(best, second) && stays(lay(best.content, { asTheyStand: true, swaps: [] }))) return best
    const next = search(best.content, counted)
    if (better(next, best)) best = next
    // Laid out again it would move, and to nothing better: what the arranger makes of it stands where it leaves no more.
    else return noWorse(counted, first) ? counted : first
  }
  return first
}
