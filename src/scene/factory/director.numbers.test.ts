import { afterEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { fitBox } from '../stage/bounds'
import { FIT_PADDING } from '../stage/constants'
import { keepLayerNames } from '../stage/sheets/nameTabs'
import { SHOT, takesIn, wholeShot } from './director'
import type { Lens } from './director'
import { ANGLE, FLAT, LENS } from './director.testkit'

/**
 * The numbers the story's camera is planned by, held to what the design says of them
 * (docs/design/ai-factory-story.md, 4.6). The director's own test measures every shot by `SHOT` itself and never
 * asks how much room the whole diagram is given, so its expectations follow a number that changes: these tests
 * are the ones that fail when a number of a shot, or a padding of the whole picture, is another.
 */

/** Shapes on two layers, spread wide, with the layer sheets on: too large for the closest zoom to decide its fit. */
function wideFactory(): ArchDocument {
  const doc = createDocument('Wide factory')
  doc.settings = { ...doc.settings, showLayerPlanes: true }
  doc.layers.push(createLayer('Upper', 1, 'l_upper'))
  const put = (id: string, layerId: string, x: number, z: number) => {
    doc.nodes[id] = createNode({ kind: 'roundedBox', layerId, id, label: id, x, z })
  }
  put('west', doc.layers[0].id, -1500, -900)
  put('east', doc.layers[0].id, 1500, 900)
  put('upper', 'l_upper', 0, 0)
  return doc
}

/**
 * Whether the picture of the whole diagram leaves `spare` of its box's own size free round it. The box is the
 * stage's own fit of everything; no layer fades and nothing is kept for a caption, so the fit alone decides.
 */
function leavesRound(doc: ArchDocument, lens: Lens, spare: number): boolean {
  const whole = wholeShot(doc, '', ANGLE, lens, { fades: false, captionRoom: 0 })
  if (!whole) throw new Error('the main diagram has no picture')
  return takesIn(whole.pose, lens, fitBox(doc, undefined, lens.spatial), spare, 0)
}

/** Each number of a shot, with the design's words for it (4.6: how close, through the layers, stillness, between two steps). */
const THE_DESIGN_SAYS = [
  ['spare', 0.45, 'the pose holds the box of a step with 45% to spare'],
  ['captionRoom', 150, '150 px are kept free at the bottom for the caption and the bars'],
  ['closest', 1.6, 'no closer than 160% zoom'],
  ['throughSpare', 0.12, 'the camera goes closer to pass a layer as far as the box still has 12% to spare'],
  ['stillSpare', 0.1, 'the pose is kept while the box of the next step lies inside its picture with 10% to spare'],
  ['arrive', 0.6, 'the pose is blended over the first six tenths of the glide'],
] as const

describe('the numbers of a shot, each as the design says it', () => {
  it.each(THE_DESIGN_SAYS)('%s is %d: %s', (name, number) => {
    expect(SHOT[name]).toBe(number)
  })

  it('are those six and no other', () => {
    expect(Object.keys(SHOT).sort()).toEqual(THE_DESIGN_SAYS.map(([name]) => name).sort())
  })
})

describe('the room round the whole diagram, as the stage fits everything', () => {
  afterEach(() => keepLayerNames(true))

  it("is the sheets' padding in the 3D view with the layer sheets on, and no more", () => {
    const doc = wideFactory()
    expect(leavesRound(doc, LENS, FIT_PADDING.sheets - 1e-6)).toBe(true)
    expect(leavesRound(doc, LENS, (FIT_PADDING.sheets + FIT_PADDING.content) / 2)).toBe(false)
  })

  it("is the sheets' padding too with the sheets hidden while the names of the layers stay, and the content's once a person switched the names off", () => {
    const doc = wideFactory()
    doc.settings.showLayerPlanes = false
    expect(leavesRound(doc, LENS, FIT_PADDING.sheets - 1e-6)).toBe(true)
    expect(leavesRound(doc, LENS, (FIT_PADDING.sheets + FIT_PADDING.content) / 2)).toBe(false)
    keepLayerNames(false)
    expect(leavesRound(doc, LENS, FIT_PADDING.content - 1e-6)).toBe(true)
    expect(leavesRound(doc, LENS, FIT_PADDING.content * 1.5)).toBe(false)
  })

  it("is the content's padding in the flat view, and no more", () => {
    const doc = wideFactory()
    expect(leavesRound(doc, FLAT, FIT_PADDING.content - 1e-6)).toBe(true)
    expect(leavesRound(doc, FLAT, FIT_PADDING.content * 1.5)).toBe(false)
  })
})
