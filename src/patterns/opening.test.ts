import { describe, expect, it } from 'vitest'
import { contentBounds } from '../model/geometry'
import { startViewOf } from '../model/startView'
import type { ArchDocument, SavedView } from '../model/types'
import { parseDocument } from '../model/validate'
import { connectorTextSize } from '../model/textSize'
import { blockDocument } from './block'
import { PARTS } from './parts'
import { PATTERNS } from './registry'
import { made } from './testing'
import type { Answers, Block, Pattern, Reference } from './types'

/** The view a made drawing opens with: one, the same for every door, readable in a small window. */

/** The stage of Build in a window of 1280 x 720, in pixels, and how much of its foot the bars there cover (measured in the app). */
const SMALL_STAGE = { width: 932, height: 614, foot: 50 }
/** How far south of a shape its name and the line under it reach, in units (measured in the app). */
const NAMES_UNDER = 60
/** The least height of a word on the screen that a person reads. */
const READABLE_PX = 11

/** The usual answers, and each choice of each question that offers choices, one at a time. */
function oneAnswerEach(pattern: Pattern): Answers[] {
  return [{}, ...pattern.questions.flatMap((question) => (question.kind === 'one' ? question.choices.map((choice): Answers => ({ [question.id]: choice.id })) : []))]
}

/** Every drawing these cases are held on, with what it was made of. */
const DRAWINGS = PATTERNS.flatMap((pattern) => oneAnswerEach(pattern).map((answers) => ({ of: `${pattern.id} ${JSON.stringify(answers)}`, doc: made({ pattern: pattern.id, answers }).doc })))

/** Where the shapes of the first `count` columns stand in a stage that looks through `view`: pixels from its middle, to the west, east, north and south. */
function firstColumnsOnStage(doc: ArchDocument, count: number, view: SavedView): { west: number; east: number; north: number; south: number } {
  const shapes = Object.values(doc.nodes)
  const last = [...new Set(shapes.map((shape) => shape.position.x))].sort((a, b) => a - b)[count - 1]
  const { min, max } = contentBounds(doc, shapes.filter((shape) => shape.position.x <= last).map((shape) => shape.id))
  const { target, zoom } = view.pose
  return { west: (target[0] - min.x) * zoom, east: (max.x - target[0]) * zoom, north: (target[2] - min.z) * zoom, south: (max.z + NAMES_UNDER - target[2]) * zoom }
}

describe('the view a made drawing opens with', () => {
  it('is the one saved view of every drawing made from a pattern, and its start view', () => {
    for (const { of, doc } of DRAWINGS) {
      expect(doc.views, of).toHaveLength(1)
      expect(startViewOf(doc.views), of).toBe(doc.views[0])
    }
  })

  it('looks straight down, flat, at a zoom where a connector’s words can be read', () => {
    for (const { of, doc } of DRAWINGS) {
      const { pose } = doc.views[0] as SavedView
      expect(pose.projection, of).toBe('orthographic')
      expect([pose.position[0], pose.position[2]], of).toEqual([pose.target[0], pose.target[2]])
      expect(pose.position[1], of).toBeGreaterThan(pose.target[1])
      expect(connectorTextSize(undefined, doc.settings) * pose.zoom, of).toBeGreaterThanOrEqual(READABLE_PX)
    }
  })

  it('holds the first four columns whole, with the names under them, in the stage of a window of 1280 x 720, clear of the bars at its foot', () => {
    for (const { of, doc } of DRAWINGS) {
      const seen = firstColumnsOnStage(doc, 4, doc.views[0] as SavedView)
      expect(Math.max(seen.west, seen.east), of).toBeLessThanOrEqual(SMALL_STAGE.width / 2)
      expect(Math.abs(seen.west - seen.east), `${of}: in the middle, west to east`).toBeLessThanOrEqual(1)
      expect(seen.north, of).toBeLessThanOrEqual(SMALL_STAGE.height / 2)
      expect(seen.south, of).toBeLessThanOrEqual(SMALL_STAGE.height / 2 - SMALL_STAGE.foot)
    }
  })

  it('is the same at every making, so that two makings of the same answers differ by the document’s id alone', () => {
    const [once, again] = [made({ pattern: PATTERNS[0].id }).doc, made({ pattern: PATTERNS[0].id }).doc]
    expect({ ...again, id: once.id }).toEqual(once)
  })

  it('is kept by a file that is read again', () => {
    const { doc } = DRAWINGS[0]
    expect(parseDocument(JSON.parse(JSON.stringify(doc))).doc.views).toEqual(doc.views)
  })

  it('is given to no block', () => {
    for (const part of PARTS) expect((blockDocument(part.id) as Block).doc.views, part.id).toEqual([])
  })

  it('is given to no reference of a drawing: its signer’s views stand as they were signed', () => {
    const document: ArchDocument = { ...made({ pattern: PATTERNS[0].id }).doc, views: [] }
    const reference: Reference = { id: 'a-drawing', name: 'A drawing of the test', industry: 'Testing', size: 'Small', about: 'A reference of this test.', notes: [], signedBy: 'The test', signedOn: '2026-11-27', document }
    expect(made({ reference }).doc.views).toEqual([])
  })
})
