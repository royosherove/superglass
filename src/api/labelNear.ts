import { measurePath, pointAtDistance } from '../geometry/path'
import { LABEL_PLACES } from '../geometry/labelPlaces'
import { exactRoutes } from '../geometry/routing'
import { rectsOverlap as meets } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { visibleEdges } from '../model/layers'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../model/types'
import { crowdedIn, onShapes, readAsOne, sayTheSame, TRIED_AT_MOST, wordsSeen } from './crowdedWords'
import type { CrowdedWords, Sight } from './crowdedWords'
import { STEPS_OF_A_PAIR } from './checkBound'
import type { CheckSteps } from './checkBound'
import { burdenOf, drawnLines } from './wordsOnLines'

/**
 * A label of a connector that nearly touches a shape, the edge of a zone or another label in the flat view, and the
 * place along its line that takes it away from there. Such a place is tried on the drawing before it is said.
 */

/** A label nearly touches what is nearer to it than this, in units of the drawing: a picture from above has a pixel for each, or less. */
const NEAR = 4

/** A shape or a zone of the flat view. */
export interface Taken {
  node: NodeItem
  /** The part of the picture that it takes up. */
  box: Rect2
  /** What of it a label lies on when the two meet; null for a zone, which has labels on it. */
  body: Rect2 | null
}

export interface LabelNear {
  one: EdgeItem
  /** What the label of `one` nearly touches: the label of another connector, or a shape or a zone. */
  other: EdgeItem | NodeItem
  /** What takes it away from there: tried after those before it in the list. Null where no place along the line does. */
  cure: CrowdedWords['cure']
}

type Words = ReturnType<typeof wordsSeen>[number]

/** Whether an edge of the flat view runs along a side of a label, no further from it than `NEAR` on either side. An edge that crosses the label lies under it. */
const alongSide = (edge: number, least: number, most: number): boolean => Math.abs(edge - least) < NEAR || Math.abs(edge - most) < NEAR

function nearlyTouches(label: Rect2, { box, body }: Taken): boolean {
  if (!meets(label, box, NEAR)) return false
  if (body) return !meets(label, body)
  const beside = label.minZ < box.maxZ && label.maxZ > box.minZ
  const over = label.minX < box.maxX && label.maxX > box.minX
  return (beside && [box.minX, box.maxX].some((edge) => alongSide(edge, label.minX, label.maxX))) || (over && [box.minZ, box.maxZ].some((edge) => alongSide(edge, label.minZ, label.maxZ)))
}

/** The labels that nearly touch something, by the ids of the two. A label is named with one shape or zone at the most: the place that is said is clear of them all. */
function nearIn(words: readonly Words[], taken: readonly Taken[], steps?: CheckSteps): Map<ID, Pick<LabelNear, 'one' | 'other'>> {
  return new Map(
    words.flatMap((label, i) => {
      steps?.take(taken.length + words.length - i)
      const by = taken.find((one) => nearlyTouches(label.box, one))
      const beside = words.slice(i + 1).filter((other) => meets(label.box, other.box, NEAR) && !readAsOne(label, other) && !sayTheSame(label.edge, other.edge))
      steps?.take(STEPS_OF_A_PAIR * beside.length)
      return [...(by ? [by.node] : []), ...beside.map(({ edge }) => edge)].map((other): [ID, Pick<LabelNear, 'one' | 'other'>] => [`${label.edge.id} ${other.id}`, { one: label.edge, other }])
    }),
  )
}

type Cure = NonNullable<CrowdedWords['cure']>

/** The same drawing in each view with these labels moved: every line is laid anew. */
function withPlaces(sights: readonly Sight[], places: readonly Cure[]): Sight[] {
  const laid = new Map<ArchDocument, Omit<Sight, 'eye'>>()
  return sights.map(({ view, eye }) => {
    let now = laid.get(view)
    if (!now) {
      const edges = { ...view.edges }
      for (const { connector, labelAlong } of places) edges[connector] = { ...edges[connector], labelAlong }
      const next = { ...view, edges }
      laid.set(view, (now = { view: next, routes: exactRoutes(next) }))
    }
    return { ...now, eye }
  })
}

/** Whether a drawing has something that it had not before; what it had is asked only where it has anything. */
const news = (now: { keys(): Iterable<ID>; size: number }, was: () => { has(key: ID): boolean }): boolean => {
  if (now.size === 0) return false
  const had = was()
  return [...now.keys()].some((key) => !had.has(key))
}

/**
 * The labels that nearly touch something in the flat view, at most `most` of them. `solid`: the same diagram by the
 * eye of its 3D picture. `placed`: the places that were said for labels before these. A place that takes a label
 * away from what it nearly touches lays none on a shape, brings none near to anything else and crowds no two in
 * either view: each is measured on its line, and then the drawing is laid once with all of them.
 * @throws CheckStopped where that takes more than `steps` has left
 */
export function labelsNear(flat: Sight, solid: Sight | null, taken: readonly Taken[], placed: readonly Cure[], most: number, steps?: CheckSteps): LabelNear[] {
  // Two that read as one in 3D are said as that.
  const asOne = solid && crowdedIn(solid, steps)
  const seen = wordsSeen(flat)
  const all = nearIn(seen, taken, steps)
  const found = [...all].filter(([pair]) => !asOne?.has(pair)).slice(0, most)
  const bare = (): LabelNear[] => found.map(([, two]) => ({ ...two, cure: null }))
  if (found.length === 0 || visibleEdges(flat.view).length > TRIED_AT_MOST) return bare()
  const bodies = taken.flatMap(({ body }) => body ?? [])
  const asGiven = solid ? [flat, solid] : [flat]
  const sights = placed.length > 0 ? withPlaces(asGiven, placed) : asGiven
  const words = sights.map((sight) => (sight === flat ? seen : wordsSeen(sight)))
  const near = placed.length > 0 ? nearIn(words[0], taken, steps) : all
  const said = new Map(placed.map((cure) => [cure.connector, cure]))

  /** The words of a connector in one view with its label at this share of its line. */
  const wordsAt = ({ view, routes, eye }: Sight, id: ID, share: number): Words | undefined => {
    const route = routes.get(id)
    if (!route) return undefined
    const path = measurePath(route.samples)
    const labelAt = pointAtDistance(path, share * path.length)
    return wordsSeen({ view: { ...view, edges: { [id]: view.edges[id] } }, routes: new Map([[id, { ...route, labelAt }]]), eye })[0]
  }
  const drawn = drawnLines(visibleEdges(sights[0].view), sights[0].routes)
  /** The nearest place along its line where a label is clear of everything, off the lines of others and off arrowheads where it can be. */
  const cureOf = ({ id }: EdgeItem): LabelNear['cure'] => {
    steps?.take(LABEL_PLACES.length * drawn.length)
    const places = LABEL_PLACES.flatMap((labelAlong) => {
      const above = wordsAt(sights[0], id, labelAlong)
      return above ? [{ labelAlong, above, burden: burdenOf(above.box, id, drawn) }] : []
    })
    for (const { labelAlong, above } of places.sort((a, b) => a.burden - b.burden)) {
      const inside = solid ? wordsAt(sights[1], id, labelAlong) : undefined
      if (solid && !inside) continue
      if (bodies.some((body) => meets(above.box, body)) || taken.some((one) => nearlyTouches(above.box, one))) continue
      if (words[0].some((other) => other.edge.id !== id && (meets(above.box, other.box, NEAR) || readAsOne(above, other)))) continue
      if (inside && words[1].some((other) => other.edge.id !== id && readAsOne(inside, other))) continue
      for (const [i, moved] of [above, inside].entries()) if (moved) words[i] = words[i].map((one) => (one.edge.id === id ? moved : one))
      const cure = { connector: id, labelAlong }
      said.set(id, cure)
      return cure
    }
    return null
  }
  const answer = found.map(([pair, { one, other }]): LabelNear => {
    const labels = 'source' in other ? [one, other] : [one]
    // What was said for a label before may have parted these two as well: it is said again.
    const known = labels.map(({ id }) => said.get(id)).find((cure) => cure !== undefined)
    if (known) return { one, other, cure: near.has(pair) && placed.includes(known) ? null : known }
    // A label that somebody placed is asked last.
    const inTurn = labels.toSorted((a, b) => Number(a.labelAlong !== undefined) - Number(b.labelAlong !== undefined))
    return { one, other, cure: cureOf(inTurn[0]) ?? (inTurn[1] ? cureOf(inTurn[1]) : null) }
  })
  const cures = [...said.values()].filter((cure) => !placed.includes(cure))
  if (cures.length === 0) return answer
  const after = withPlaces(sights, cures)
  const nearAfter = nearIn(wordsSeen(after[0]), taken, steps)
  // Other labels may give way to one that is moved: where that brings a new fault no place is said.
  const fails = news(nearAfter, () => near) || after.some((sight, i) => news(crowdedIn(sight, steps), () => crowdedIn(sights[i], steps))) || news(onShapes(after[0], bodies), () => onShapes(sights[0], bodies))
  return fails ? bare() : answer.map((note, i) => (nearAfter.has(found[i][0]) ? { ...note, cure: null } : note))
}
