import { bodyOnStage, HIDDEN, hiderOfName, NAME_HIDDEN, placesOnName } from '../geometry/behindBodies'
import { zoneOfNode } from '../model/factory'
import { basesOf, leastAndMost } from '../model/geometry'
import { visibleNodes } from '../model/layers'
import type { ArchDocument, CameraPose, ID, NodeItem, Vec3 } from '../model/types'
import { checkSteps, withinSteps } from './checkBound'
import { firstOf } from './checkShared'
import { said as nameSaid, UNASKED_STEPS_AT_MOST } from './clearestView'
import { bodiesBefore } from './hiddenIn3d'
import { awayFrom, eyeFrom, turned } from './pictureEye'
import type { Eye, Frame } from './pictureEye'
import { labelLineWidth, namesOnTags, READ_FROM, zoneTitles } from './pictureNames'
import type { ZoneTitle } from './pictureNames'

/**
 * THE TITLES THAT A PICTURE OF SOME SHAPES IN 3D HIDES: the title of a zone lies in the corner of its zone, and a shape
 * that stands before it there is between the title and the eye. Turned to the camera the title stands up, and mostly
 * clears that shape: that is said where it is reckoned to.
 */

/** From one line of a title to the next, in heights of its letters (`LINE_HEIGHT` of src/scene/nodes/textFit.ts). */
const LINE = 1.2
/** How much wider the bold letters of a title are than the usual ones. */
const BOLD = 1.03
/** How far over its shape a name on a tag begins (`FLOAT_GAP` of src/scene/nodes/labelLayout.ts). */
const TAG_GAP = 10

/** A title that a picture hides. */
export interface TitleBehind {
  zone: NodeItem
  /** True where less than half of its letters is hidden. */
  inPart: boolean
  /** Whether the title is whole in the same picture where the names face the camera. */
  standsClear: boolean
}

/** The way a title is turned: along its lines, and from a line to the one under it. */
interface Ways {
  along: Vec3
  down: Vec3
}

/** On the ground, as the drawing has it. */
const LYING: Ways = { along: { x: 1, y: 0, z: 0 }, down: { x: 0, y: 0, z: 1 } }

/** Turned to the camera: along its picture and down it. */
function standing(pose: CameraPose): Ways {
  const { x, y, z } = awayFrom(pose)
  const { right, up } = turned({ x: -x, y: -y, z: -z })
  return { along: right, down: { x: -up.x, y: -up.y, z: -up.z } }
}

const moved = (from: Vec3, way: Vec3, by: number): Vec3 => ({ x: from.x + way.x * by, y: from.y + way.y * by, z: from.z + way.z * by })

/** The places on the letters of a title, line by line, that are looked at: its first line begins at `from`. */
function placesOn({ node, lines }: ZoneTitle, from: Vec3, { along, down }: Ways): Vec3[][] {
  const { fontSize, bold } = node.style
  const high = fontSize * LINE
  return lines.map((line, at) => {
    const wide = labelLineWidth(line, fontSize) * (bold ? BOLD : 1)
    const [top, foot] = [at * high, (at + 1) * high]
    const [places] = placesOnName({ corners: [{ x: 0, z: top }, { x: wide, z: top }, { x: wide, z: foot }, { x: 0, z: foot }], y: 0, lines: [line] })
    return places.map(({ x, z }) => moved(moved(from, along, x), down, z))
  })
}

/** Once the names face the camera the picture closes in on the shapes without the names under them: pictures of two shapes came out up to 1.15 times nearer. */
const NEARER = 1.2

/** Whether all of these places are in the picture, and in one that is so many times as near. */
const inPicture = (lines: readonly (readonly Vec3[])[], eye: Eye, { width, height }: Frame, nearer = 1): boolean =>
  lines.flat().every((place) => {
    const at = eye.seen(place)
    return at !== null && Math.abs(at.x - width / 2) * nearer <= width / 2 && Math.abs(at.y - height / 2) * nearer <= height / 2
  })

/** The boxes that the names of shapes take over them in the picture once they face the camera, each from the top of its shape on. */
function tagsSeen(view: ArchDocument, baseOf: (node: NodeItem) => number, eye: Eye): Array<(place: Vec3) => boolean> {
  return namesOnTags({ ...view, settings: { ...view.settings, labelMode: 'billboard' } }, baseOf).flatMap(({ at, drawnAt, lines }) => {
    const foot = eye.seen(at)
    if (!foot) return []
    const wide = leastAndMost(lines.map((line) => labelLineWidth(line, drawnAt))).most / 2 + drawnAt
    const tall = TAG_GAP + drawnAt * (lines.length * LINE + 1)
    return [(place: Vec3) => {
      const seen = eye.seen(place)
      return seen !== null && Math.abs(seen.x - foot.x) <= wide * foot.scale && seen.y <= foot.y && seen.y >= foot.y - tall * foot.scale
    }]
  })
}

/** The zones that these shapes stand in, each within the next. */
function zonesRound(view: ArchDocument, shapes: Iterable<ID>): Set<NodeItem> {
  const zones = new Set<NodeItem>()
  for (const id of shapes) {
    for (let zone = view.nodes[id] ? zoneOfNode(view, view.nodes[id]) : null; zone && !zones.has(zone); zone = zoneOfNode(view, zone)) zones.add(zone)
  }
  return zones
}

/**
 * The titles of the zones of `shapes` that lie behind a shape in a picture that closes in on those, from the camera
 * that took it. Left out is what cannot be told for certain: a title that the picture cuts, one that a shape of
 * another layer may hide, which the camera may look through, and a view so low that every name stands up.
 * `stage`: what the camera fills. `times`: how many times as large the file is.
 */
export function titlesBehind(view: ArchDocument, shapes: Iterable<ID>, pose: CameraPose, stage: Frame, times: number): TitleBehind[] {
  const eye = eyeFrom(pose, stage)
  const zones = eye ? zonesRound(view, shapes) : new Set<NodeItem>()
  const titles = zones.size > 0 ? zoneTitles(view).filter(({ node, floats }) => zones.has(node) && !floats) : []
  if (!eye || titles.length === 0) return []
  const baseOf = basesOf(view)
  const bodies = visibleNodes(view).flatMap((node) => bodyOnStage(node, baseOf(node)) ?? [])
  return withinSteps(() => {
    const before = bodiesBefore(bodies, eye, stage, checkSteps(UNASKED_STEPS_AT_MOST))
    const tags = tagsSeen(view, baseOf, eye)
    return titles.flatMap((title): TitleBehind[] => {
      const { node: zone, begins, lines } = title
      const from = { ...begins, y: baseOf(zone) + zone.size.height }
      const lying = placesOn(title, from, LYING)
      const hider = inPicture(lying, eye, stage) ? hiderOfName(lying, NAME_HIDDEN, (at) => before(at).flatMap(({ node }) => (node.layerId === zone.layerId ? [node] : []))) : null
      if (!hider) return []
      const ways = standing(pose)
      const high = zone.style.fontSize * LINE * lines.length
      const stands = placesOn(title, moved(from, ways.down, -high), ways)
      const readable = zone.style.fontSize * (eye.seen(from)?.scale ?? 0) * times >= READ_FROM
      const clear = readable && inPicture(stands, eye, stage, NEARER) && stands.flat().every((place) => before(place).length === 0 && !tags.some((covers) => covers(place)))
      return [{ zone, inPart: hider.share < HIDDEN, standsClear: clear }]
    })
  }) ?? []
}

/** The option that turns the names and the titles of a picture to the camera, as the API takes it. */
export const NAMES_TO_THE_CAMERA = '"options.labelMode": "billboard"'

/** What is said under a picture of the titles that it hides, with the option that shows them where that does; null where it hides none. */
export function titlesBehindSaid(behind: readonly TitleBehind[]): string | null {
  if (behind.length === 0) return null
  const named = (titles: readonly TitleBehind[]): string => firstOf(titles.map(({ zone }) => nameSaid(zone.label, zone.id)))
  const one = behind.length === 1
  const clear = behind.filter(({ standsClear }) => standsClear)
  const step = clear.length === 0 ? '' : ` ${NAMES_TO_THE_CAMERA} shows ${clear.length < behind.length ? named(clear) : one ? 'it' : 'them'}.`
  return `The ${one ? 'title of 1 zone is' : `titles of ${behind.length} zones are`} ${behind.some(({ inPart }) => inPart) ? 'partly ' : ''}hidden in this picture by the shapes before ${one ? 'it' : 'them'}: ${named(behind)}.${step}`
}
