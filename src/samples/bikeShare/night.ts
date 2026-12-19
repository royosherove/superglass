import { withKept } from '../../look/kept'
import { applyLook } from '../../look/palette'
import type { ArchDocument } from '../../model/types'
import { linkSpec, startDiagram } from '../builder'
import type { LinkSpec, ShapeSpec } from '../builder'
import { background, fill, layerTint, lineColor } from '../palette'

/**
 * "A bike share at night": what the systems of a city's bike share do while the riders sleep. A timer starts
 * three jobs, one each hour. Each job reads the rentals database. The backup goes to a store of its own, the
 * report goes to the managers and the plan for the vans goes to the depot.
 *
 * The drawing shows four things of the look of a drawing working together: it comes in the drawing look
 * Dark, the two lines that leave the systems glow, its title is set in the monospace font, and its icons are
 * drawn in one colour. The look is laid by the rule that lays it on any drawing, so the look "As drawn" gives
 * the light drawing back, where the two lines glow as well.
 *
 * The timer stands west of the jobs and the database east of them, so no two lines cross. The backup store
 * stands between the lines, and what leaves the systems runs along their north and south edge to two plain
 * boxes east of them. No line meets the south side of an icon, where its name stands. The middle of the
 * drawing is the origin.
 *
 * The drawing is marked as a picture: it shows what runs at night, and is no factory to run.
 */

const TITLE = 'Night jobs, 1 to 4 a.m.'
const NOTE = 'All three finish before the first riders at 5 a.m.'

/** West to east (x): the timer, where its lines turn, the jobs, the backup store, the database, and what stands outside the systems. */
const X = { timer: -600, turn: -420, jobs: -240, backup: 0, database: 200, outside: 620 } as const

/** North to south (z): the title, the three rows of the jobs with the two rows between them, and the note. */
const Z = { title: -520, north: -300, between: -160, middle: 0, below: 160, south: 300, note: 480 } as const

/** From the middle of a shape to the edge of the zone round it: beside it, and north and south of it, where the lines that leave the systems run. */
const ROOM = { beside: 140, deep: 120 } as const

/** How far from the middle of a side a second line leaves or arrives, as a part of half the side. */
const ASIDE = 0.6

/** Every icon of the drawing is drawn in one colour. */
const inOneColour = { style: { iconMode: 'mono' } } as const

const job = (label: string, z: number): ShapeSpec => ({ concept: 'function', label, at: [X.jobs, z], ...inOneColour })

/** A plain line inside the systems. */
const inside: LinkSpec = { style: { dash: 'solid' } }
/** A line that leaves the systems: it glows, in a colour that reads on a light and on a dark canvas. */
const leaves: LinkSpec = { style: { dash: 'solid', color: lineColor('violet'), glow: 0.8 } }

/** The drawing in its light colours on a light canvas, as it is before a look is laid on it. */
export function nightJobsAsDrawn(theme?: string): ArchDocument {
  const d = startDiagram('A bike share at night', { background: background('paper'), shapeTheme: theme, picture: true })

  d.layer('night', { name: 'Night jobs', color: layerTint('blue') })

  d.shape('night', 'title', { kind: 'text', label: TITLE, at: [0, Z.title], size: { width: 480, depth: 60 }, style: { font: 'mono', fontSize: 28 } })

  // The zone is drawn before what it holds.
  const [west, east] = [X.timer - ROOM.beside, X.database + ROOM.beside]
  const [north, south] = [Z.north - ROOM.deep, Z.south + ROOM.deep]
  d.shape('night', 'systems', { kind: 'zone', label: 'Bike share systems', at: [(west + east) / 2, (north + south) / 2], size: { width: east - west, depth: south - north } })

  d.shape('night', 'timer', { concept: 'schedule', label: 'Night timer', at: [X.timer, Z.middle], ...inOneColour })
  d.shape('night', 'report', job('Daily report', Z.north))
  d.shape('night', 'backup', job('Back up rentals', Z.middle))
  d.shape('night', 'plan', job('Van plan', Z.south))
  d.shape('night', 'database', { concept: 'database', label: 'Rentals database', at: [X.database, Z.middle], ...inOneColour })
  d.shape('night', 'store', { concept: 'storage', label: 'Backup store', at: [X.backup, Z.between], ...inOneColour })

  d.shape('night', 'inbox', { kind: 'box', label: "Managers' inbox", at: [X.outside, Z.between], style: { fill: fill('white') } })
  d.shape('night', 'screen', { kind: 'box', label: 'Depot screen', at: [X.outside, Z.below], style: { fill: fill('smoke') } })
  d.shape('night', 'note', { kind: 'note', label: NOTE, at: [X.outside, Z.note], size: { width: 240, depth: 120 } })

  // The timer starts a job each hour: the first straight ahead, the others from beside it on the same side, each turning half way to its job.
  d.link('timer', 'backup', linkSpec(inside, { label: '1 a.m.', from: 'e', to: 'w' }))
  d.link('timer', 'report', linkSpec(inside, { label: '2 a.m.', from: 'e', to: 'w', fromOffset: -ASIDE, via: [[X.turn, Z.north]] }))
  d.link('timer', 'plan', linkSpec(inside, { label: '3 a.m.', from: 'e', to: 'w', fromOffset: ASIDE, via: [[X.turn, Z.south]] }))

  // Every job reads the database: the middle one straight ahead, the northern one from the database's north side, the southern one round under the backup store.
  d.link('database', 'backup', linkSpec(inside, { from: 'w', to: 'e' }))
  d.link('database', 'report', linkSpec(inside, { from: 'n', to: 'e', toOffset: ASIDE }))
  d.link('database', 'plan', linkSpec(inside, { from: 'w', to: 'e', fromOffset: ASIDE, via: [[X.backup, Z.south]] }))

  // What a job sends on: the copy round one corner, and what leaves the systems from beside the line of the database, on the side away from the middle.
  d.link('backup', 'store', linkSpec(inside, { label: 'Copy', from: 'n', to: 'w', via: [[X.jobs, Z.between]] }))
  d.link('report', 'inbox', linkSpec(leaves, { label: 'Report', from: 'e', to: 'n', fromOffset: -ASIDE }))
  d.link('plan', 'screen', linkSpec(leaves, { label: 'Plan', from: 'e', to: 's', fromOffset: ASIDE }))

  return d.build()
}

/** The drawing as its card opens it: in the drawing look Dark, as the look turns the drawing as drawn. */
export function bikeShareAtNight(theme?: string): ArchDocument {
  const turn = applyLook(nightJobsAsDrawn(theme), 'dark')
  return { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
}
