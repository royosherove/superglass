// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NOTHING_WORN } from '../../factory/story/looksAt'
import { createDocument, createNode } from '../../model/defaults'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import type { ArchDocument, ID } from '../../model/types'
import { setTextBoxes } from '../../scene/factory/stageText'
import { layFilmModel, endFilmModels, sayFilmModelKeeps } from '../../scene/miniature/filmModelLaid'
import { hold, moved } from '../../scene/stage/testing/laterPlace'
import { useDoc } from '../../store/docStore'
import type { FilmCardLaid } from '../../store/filmCardLaid'
import { wearOnStage, withShapesOnStage } from '../../store/shapeOnStage'
import { aroundOnScreen, besideShapes, connectorOnScreen, drawnInFilm, labelOnScreen, shapeOnScreen, textsOnScreen } from './onStage'

/**
 * What is asked of the stage about a shape in hand: its own box, and apart from it where the scene wrote its
 * readable name and the lines under shapes. The stage here is a box of 800 by 600 at 10, 20 of the window, seen
 * straight from above.
 */

const stage = vi.hoisted(() => ({ root: null as unknown }))

vi.mock('../../scene/bridge', async (original) => ({
  ...(await original<typeof import('../../scene/bridge')>()),
  bridge: stage,
  worldToScreen: (p: { x: number; y: number; z: number }) => ({ x: 400 + p.x, y: 300 + p.z - p.y, behind: false }),
}))

/** The drawing that each asking for the points of shapes was handed, in the order of the askings. */
const measured = vi.hoisted(() => ({ of: [] as unknown[] }))
vi.mock('../inspector/anchor', async (original) => {
  const anchor = await original<typeof import('../inspector/anchor')>()
  const selectionWorldPoints: typeof anchor.selectionWorldPoints = (doc, ...rest) => {
    measured.of.push(doc)
    return anchor.selectionWorldPoints(doc, ...rest)
  }
  return { ...anchor, selectionWorldPoints }
})

beforeEach(() => {
  stage.root = { gl: { domElement: { getBoundingClientRect: () => ({ left: 10, top: 20, width: 800, height: 600 }) } } }
  const drawing = createDocument()
  drawing.nodes.a = createNode({ id: 'a', layerId: drawing.layers[0].id, kind: 'roundedBox' })
  useDoc.setState({ doc: drawing })
})

afterEach(() => {
  setTextBoxes('hand', [])
  setTextBoxes('badges', [])
  hold(null)
  wearOnStage(NOTHING_WORN)
  measured.of.length = 0
})

describe('what the scene writes at shapes, as boxes of the window', () => {
  it('is where it wrote the readable names in hand and the lines under shapes, moved by the stage’s corner', () => {
    setTextBoxes('hand', [{ x: 465, y: 390, width: 56, height: 16 }])
    setTextBoxes('badges', [{ x: 418, y: 427, width: 92, height: 18 }])
    expect(textsOnScreen('hand')).toEqual([{ left: 475, top: 410, width: 56, height: 16 }])
    expect(textsOnScreen('badges')).toEqual([{ left: 428, top: 447, width: 92, height: 18 }])
  })

  it('is nothing where the scene wrote none, and where there is no stage', () => {
    expect(textsOnScreen('hand')).toEqual([])
    setTextBoxes('hand', [{ x: 465, y: 390, width: 56, height: 16 }])
    stage.root = null
    expect(textsOnScreen('hand')).toEqual([])
  })
})

describe('what a recording draws that its card keeps off', () => {
  it('is what the small 3D model of the recording keeps, moved by the stage’s corner, for as long as one is laid', () => {
    const card: FilmCardLaid = { item: { node: 'a' }, came: 500, stands: 'corner', pointer: { x: 0.5, y: 0.5 }, neighbour: null, viewMayBeOut: false, arrow: null, theme: 'dark', seen: false }
    const asked = () => drawnInFilm({ left: 10, top: 20, width: 800, height: 600 }, card)
    const without = asked()
    layFilmModel({ shape: 'a', came: 300, ms: 500, size: 1, turned: 0, grown: 0, inHand: false, goes: false, selected: false })
    sayFilmModelKeeps([{ x: 300, y: 40, width: 200, height: 90 }])
    expect(asked()).toEqual([...without, { left: 310, top: 60, width: 200, height: 90 }])
    endFilmModels()
    expect(asked()).toEqual(without)
  })

  it('is the corner of Record with its bar too where the card is seen on the page, and never in a video', () => {
    const card: FilmCardLaid = { item: { node: 'a' }, came: 500, stands: 'corner', pointer: { x: 0.5, y: 0.5 }, neighbour: null, viewMayBeOut: false, arrow: null, theme: 'dark', seen: false }
    const asked = (seen: boolean) => drawnInFilm({ left: 10, top: 20, width: 800, height: 600 }, { ...card, seen })
    const without = asked(true)
    const record = document.createElement('div')
    record.className = 'record-corner'
    record.getBoundingClientRect = () => new DOMRect(500, 28, 300, 36)
    document.body.append(record)
    expect(asked(true)).toEqual([...without, { left: 500, top: 28, width: 300, height: 36 }])
    expect(asked(false)).toEqual(without)
    record.remove()
  })

  it('is the bar of the data flow and the line over it too where the card is seen on the page, and never in a video', () => {
    const card: FilmCardLaid = { item: { node: 'a' }, came: 500, stands: 'corner', pointer: { x: 0.5, y: 0.5 }, neighbour: null, viewMayBeOut: false, arrow: null, theme: 'dark', seen: false }
    const asked = (seen: boolean) => drawnInFilm({ left: 10, top: 20, width: 800, height: 600 }, { ...card, seen })
    const without = asked(true)
    const parts = [
      { name: 'flowbar__readout', box: { left: 320, top: 540, width: 180, height: 20 } },
      { name: 'flowbar__bar', box: { left: 300, top: 566, width: 220, height: 40 } },
    ].map(({ name, box }) => {
      const part = document.createElement('div')
      part.className = name
      part.getBoundingClientRect = () => new DOMRect(box.left, box.top, box.width, box.height)
      document.body.append(part)
      return { part, box }
    })
    expect(asked(true)).toEqual([...without, ...parts.map(({ box }) => box)])
    expect(asked(false)).toEqual(without)
    for (const { part } of parts) part.remove()
  })

  it('is the open list of the kept recordings too, which hangs under that corner, where the card is seen on the page', () => {
    const card: FilmCardLaid = { item: { node: 'a' }, came: 500, stands: 'corner', pointer: { x: 0.5, y: 0.5 }, neighbour: null, viewMayBeOut: false, arrow: null, theme: 'dark', seen: false }
    const asked = (seen: boolean) => drawnInFilm({ left: 10, top: 20, width: 800, height: 600 }, { ...card, seen })
    const without = asked(true)
    const list = document.createElement('div')
    list.className = 'take-list'
    list.getBoundingClientRect = () => new DOMRect(450, 68, 350, 120)
    document.body.append(list)
    expect(asked(true)).toEqual([...without, { left: 450, top: 68, width: 350, height: 120 }])
    expect(asked(false)).toEqual(without)
    list.remove()
  })
})

describe('the box of a shape on the screen', () => {
  it('is the same with a readable name and a line at the shape as without: who wants those asks for them', () => {
    const alone = shapeOnScreen('a')
    expect(alone).not.toBeNull()
    setTextBoxes('hand', [{ x: 300, y: 200, width: 56, height: 16 }])
    setTextBoxes('badges', [{ x: 300, y: 420, width: 92, height: 18 }])
    expect(shapeOnScreen('a')).toEqual(alone)
  })
})

describe('where a menu about shapes opens', () => {
  it('is beside the upper right-hand corner of the shapes together, a small gap away', () => {
    const drawing = useDoc.getState().doc
    drawing.nodes.far = createNode({ id: 'far', layerId: drawing.layers[0].id, kind: 'roundedBox', x: 300, z: 200 })
    useDoc.setState({ doc: { ...drawing } })
    const [near, far] = [shapeOnScreen('a')!, shapeOnScreen('far')!]
    expect(far.left).toBeGreaterThan(near.left)
    expect(far.top).toBeGreaterThan(near.top)
    expect(besideShapes(['a', 'far'])).toEqual({ x: far.left + far.width + 8, y: near.top })
    expect(besideShapes(['a'])).toEqual({ x: near.left + near.width + 8, y: near.top })
  })

  it('is the upper middle of the window where the stage shows none of them', () => {
    expect(besideShapes([])).toEqual({ x: window.innerWidth / 2, y: window.innerHeight / 3 })
    expect(besideShapes(['gone'])).toEqual({ x: window.innerWidth / 2, y: window.innerHeight / 3 })
  })
})

describe('with a phase shown, what the card asks of the stage', () => {
  const { today: FIRST, pilot: LATER } = FIXTURE_PHASES
  /** A shape of every phase of the drawing of three phases, a free place north-east of its row, and a larger size. */
  const WANDERS = 'n_review'
  const NORTH_EAST = { x: 310, z: -205 }
  const WIDER = { width: 260, depth: 170 }
  /** A shape that no phase moves, the connector from the wanderer on, and a shape that is there from the later phase on. */
  const RESTS = 'n_build'
  const ONWARD = 'e_review_manual_deploy'
  const ONWARD_ENDS = [WANDERS, 'n_manual_deploy']
  const ARRIVES_LATER = 'n_reviewer_agent'

  /** The drawing of three phases in which the wanderer has another size: of a phase on, or in the file itself. */
  function grown(from: ID | null): ArchDocument {
    const drawing = phasesFixture()
    if (from === null) Object.assign(drawing.nodes[WANDERS].size, WIDER)
    else drawing.nodes[WANDERS].later = [{ from, size: { ...WIDER } }]
    return drawing
  }
  const carried = (from: ID | null): ArchDocument => moved(WANDERS, NORTH_EAST, from)

  /** What is asked of `drawing` with `phase` shown; no phase for null. */
  function asked<Answer>(drawing: ArchDocument, phase: ID | null, ask: () => Answer): Answer {
    useDoc.getState().setDocument(drawing)
    hold(phase)
    return ask()
  }

  const differings = [
    ['stands in another place', carried],
    ['has another size', grown],
  ] as const

  it.each(differings)('the box of a shape that %s from the phase shown on is the box of a drawing whose file has the shape so', (_, differing) => {
    const box = (): unknown => shapeOnScreen(WANDERS)
    const drawn = asked(differing(LATER), LATER, box)
    expect(drawn).not.toBeNull()
    expect(drawn).toEqual(asked(differing(null), LATER, box))
    expect(drawn).not.toEqual(asked(phasesFixture(), LATER, box))
  })

  it.each([
    ['no phase', null],
    ['the first phase', FIRST],
  ])('with %s shown the box of such a shape is, to the number, the box of the drawing without the entry', (_, phase) => {
    const box = (): unknown => shapeOnScreen(WANDERS)
    const plain = asked(phasesFixture(), phase, box)
    expect(plain).not.toBeNull()
    for (const [, differing] of differings) expect(asked(differing(LATER), phase, box)).toEqual(plain)
  })

  it('a menu about two shapes opens beside the upper right-hand corner of the shapes where the phase shown draws them', () => {
    const beside = (): unknown => besideShapes([RESTS, WANDERS])
    const drawn = asked(carried(LATER), LATER, beside)
    const [rests, wanders] = [shapeOnScreen(RESTS)!, shapeOnScreen(WANDERS)!]
    expect(drawn).toEqual({ x: wanders.left + wanders.width + 8, y: wanders.top })
    expect(wanders.top).toBeLessThan(rests.top)
    expect(drawn).toEqual(asked(carried(null), LATER, beside))
    expect(drawn).not.toEqual(asked(phasesFixture(), LATER, beside))
  })

  it('a connector stands by the two shapes that it joins, and its card is placed round them, where the phase shown draws them', () => {
    const joined = (): unknown => [connectorOnScreen(ONWARD), aroundOnScreen(ONWARD_ENDS)]
    const drawn = asked(carried(LATER), LATER, joined)
    expect(drawn).toEqual(asked(carried(null), LATER, joined))
    expect(drawn).not.toEqual(asked(phasesFixture(), LATER, joined))
    expect(asked(carried(LATER), FIRST, joined)).toEqual(asked(phasesFixture(), FIRST, joined))
  })

  it('the text of a connector stands on the route that the stage draws to a shape of another place', () => {
    const text = (): unknown => labelOnScreen(ONWARD)
    const drawn = asked(carried(LATER), LATER, text)
    expect(drawn).not.toBeNull()
    expect(drawn).toEqual(asked(carried(null), LATER, text))
    expect(drawn).not.toEqual(asked(phasesFixture(), LATER, text))
  })

  it('a hundred askings with a later phase shown measure one drawing, the one that the stage draws; with no phase shown the very drawing of the store', () => {
    asked(carried(LATER), LATER, () => {
      for (let asking = 0; asking < 100; asking++) shapeOnScreen(WANDERS)
    })
    const { doc } = useDoc.getState()
    expect(measured.of).toHaveLength(100)
    expect(new Set(measured.of)).toEqual(new Set([withShapesOnStage(doc)]))
    expect(measured.of[0]).not.toBe(doc)

    measured.of.length = 0
    hold(null)
    shapeOnScreen(WANDERS)
    expect(measured.of).toEqual([doc])
    expect(measured.of[0]).toBe(doc)
  })

  it('while a story has a shape wear another name, its box is round the name that it wears', () => {
    const WORN = 'Second reading of every change by two people'
    const named = phasesFixture()
    named.nodes[WANDERS].label = WORN
    const box = (): unknown => shapeOnScreen(WANDERS)
    const plain = asked(phasesFixture(), null, box)
    wearOnStage(new Map([[WANDERS, { label: WORN }]]))
    expect(box()).toEqual(asked(named, null, box))
    expect(box()).not.toEqual(plain)
  })

  it('a shape that is not there in the phase shown is answered where the file has it, as with no phase shown', () => {
    const box = (): unknown => shapeOnScreen(ARRIVES_LATER)
    const whereTheFileHasIt = asked(phasesFixture(), null, box)
    expect(whereTheFileHasIt).not.toBeNull()
    expect(asked(phasesFixture(), FIRST, box)).toEqual(whereTheFileHasIt)
  })
})
