// @vitest-environment jsdom
import { act, createElement } from 'react'
import { Color as ThreeColor } from 'three'
import type { Mesh, MeshBasicMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Which painter writes the label of a connector: the real label on the real stores, each of the three painters of
 * words counted where it is asked, by the words that it is asked with. Names are no part by hand in the one
 * place, so every label keeps the usual letters; the rows that hold the way to the pen take the part as yes for
 * themselves and keep every other reason of the one place.
 */

/** The words that each painter was asked with, how often the weight of the names of a drawing was asked, and how often the one place was asked about the words of a label. */
const asked = vi.hoisted(() => ({ pen: [] as string[], seeds: [] as string[], renderer: [] as string[], system: [] as string[], weights: 0, words: 0 }))
/** What a row takes in the place of the one place: the part as yes, and a weight of the names of every drawing. */
const taken = vi.hoisted(() => ({ part: false, weight: null as number | null, weightOf: null as ((content: { edges: unknown }) => number) | null }))

vi.mock('@react-three/drei', async () => {
  const { drei } = await import('../nodes/ringLooks.testkit')
  const Text = (props: Parameters<typeof drei.Text>[0]) => {
    asked.renderer.push(String(props.children))
    return createElement(drei.Text, props)
  }
  return { ...drei, Text }
})
vi.mock('../nodes/systemText', () => ({
  SystemText: (props: { text: string }) => {
    asked.system.push(props.text)
    return null
  },
}))
vi.mock('../nodes/penText', async (original) => {
  const real = await original<typeof import('../nodes/penText')>()
  const PenText = (props: Parameters<typeof real.PenText>[0]) => {
    asked.pen.push(props.text)
    asked.seeds.push(props.shapeId)
    return createElement(real.PenText, props)
  }
  return { ...real, PenText }
})
vi.mock('../../freehand/on', async (original) => {
  const real = await original<typeof import('../../freehand/on')>()
  return {
    ...real,
    namesByHand: (...call: Parameters<typeof real.namesByHand>) => taken.part || real.namesByHand(...call),
    nameByHand: (...call: Parameters<typeof real.nameByHand>) => (asked.words++, taken.part ? real.usualLetters(true, ...call) === null : real.nameByHand(...call)),
    freehandNames: (...call: Parameters<typeof real.freehandNames>) => (asked.weights++, taken.weightOf?.(call[0]) ?? taken.weight ?? real.freehandNames(...call)),
  }
})
vi.mock('./EdgeHit', () => ({ EdgeHit: () => null }))
vi.mock('../stage/sheets/floorView', async (original) => ({ ...(await original<typeof import('../stage/sheets/floorView')>()), edgeThroughSheets: () => 1 }))
vi.mock('../../factory', async (original) => ({ ...(await original<typeof import('../../factory')>()), connectorLook: () => ({ tint: null, emphasis: 1, glow: 0 }), stagePicture: () => null }))

import { FREEHAND_SETS, SHIPPED_SETS } from '../../art/shippedSets'
import { FREEHAND_NAMES, freehandSet } from '../../freehand/on'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { connectorTextSize } from '../../model/textSize'
import type { ArchDocument, Color, ShapeFont } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { useDoc } from '../../store/docStore'
import { EdgesView } from '../EdgesView'
import { noteDocumentChange, resetLiveChanges } from '../liveChanges'
import { PEN_TEXT } from '../nodes/penText'
import { penTextLaid } from '../nodes/penTextLaid'
import { closeStage, frame, openStage, show, state } from '../nodes/ringStage.testkit'
import { EdgeLabel } from './EdgeLabel'
import { EdgeMesh } from './EdgeMesh'
import { FADED_ORDER } from './fade'

const sign = (code: number): string => String.fromCharCode(code)
const byHand = freehandSet()!
const INK = '#22303c'
const PAGE = '#f3f5f9'
const LENS = '#b3261e'
const SIZE = 13
const DEPTH = -28

/** What a row says of one label beside its words; the rest is as a connector hands it. */
interface Given {
  id?: string
  font?: ShapeFont
  fontSize?: number
  color?: Color
  opacity?: number
}

/** What the lens gives the label this frame, and the blocks that the label reported for its plate. */
let tint: Color | null = null
let measured: Array<[number, number]> = []

function label(text: string, { id, font, fontSize = SIZE, color = INK, opacity = 1 }: Given = {}, key = id ?? text) {
  return (
    <EdgeLabel
      key={key}
      text={text}
      at={{ x: 0, y: 0, z: 0 }}
      color={color}
      background={PAGE}
      fontSize={fontSize}
      font={font}
      penId={id}
      flat
      halfWidth={30}
      halfHeight={10}
      depthBias={DEPTH}
      fade={{ layers: { source: 'l', target: 'l' }, opacity }}
      tint={() => tint}
      onMeasure={(width, height) => measured.push([width, height])}
    />
  )
}

/** An empty drawing on the stores under a set, with nothing counted yet. */
function under(set: string | undefined): void {
  act(() => {
    useDoc.getState().setDocument(createDocument('Labels'))
    if (set) useDoc.getState().setShapeTheme(set)
  })
  forget()
}

function forget(): void {
  show(null)
  asked.pen = []
  asked.seeds = []
  asked.renderer = []
  asked.system = []
  asked.weights = 0
  asked.words = 0
  measured = []
}

/** One label on the stage, a frame drawn. */
function staged(text: string, given: Given = {}): void {
  show(label(text, given))
  frame()
}

const sorted = (words: readonly string[]): string[] => [...new Set(words)].sort()
const usualLetters = (): string[] => sorted([...asked.renderer, ...asked.system])
const strokes = (): Array<Mesh & { material: MeshBasicMaterial }> => state().scene.getObjectsByProperty('name', PEN_TEXT) as Array<Mesh & { material: MeshBasicMaterial }>
const positions = (mesh: Mesh): number[] => Array.from(mesh.geometry.getAttribute('position').array)

/** What the pen lays for the words of a label under a seed id, as the label asks the painter. */
const laid = (text: string, shapeId: string, fontSize = SIZE) => penTextLaid({ text, fontSize, bold: false, italic: false, maxWidth: 4000, anchorX: 'center', anchorY: 'middle', shapeId })!

beforeEach(async () => {
  await openStage()
  tint = null
})
afterEach(() => {
  taken.part = false
  taken.weight = null
  taken.weightOf = null
  resetLiveChanges()
  closeStage()
})

describe('names are no part by hand: every label keeps the usual letters', () => {
  it.each(SAMPLES.map(({ id }) => id))(
    'for the example %s the pen painter and the one place are asked 0 times about a label, as it stands and under the set by hand, and no label is walked for the weight of the names',
    (id) => {
      for (const set of [undefined, byHand]) {
        act(() => {
          useDoc.getState().setDocument(loadSample(id)!)
          if (set) useDoc.getState().setShapeTheme(set)
        })
        forget()
        const { edges, settings } = useDoc.getState().doc
        const labelled = Object.values(edges).filter((edge) => edge.label.trim() !== '')
        show(<>{labelled.map((edge) => label(edge.label.trim(), { id: edge.id, font: edge.style.font, fontSize: connectorTextSize(edge, settings) }))}</>)
        frame()
        expect([asked.pen, asked.words, asked.weights]).toEqual([[], 0, 0])
        expect(usualLetters()).toEqual(sorted(labelled.map((edge) => edge.label.trim())))
      }
    },
    240_000,
  )

  it('a label that the pen would write keeps the usual letters under the set by hand', () => {
    under(byHand)
    staged('ships to', { id: 'ab' })
    expect([asked.pen, asked.words, strokes().length]).toEqual([[], 0, 0])
    expect(usualLetters()).toEqual(['ships to'])
  })
})

describe('with names taken as a part by hand', () => {
  beforeEach(() => {
    taken.part = true
  })

  it('under the set by hand a label goes to the pen painter and to no usual painter, with the id of its connector as its seed', () => {
    under(byHand)
    staged('ships to', { id: 'ab' })
    expect([asked.pen, asked.seeds]).toEqual([['ships to'], ['ab']])
    expect(usualLetters()).toEqual([])
    expect(strokes()).toHaveLength(1)
    expect(positions(strokes()[0])).toEqual(Array.from(laid('ships to', 'ab').ribbon!.positions))
    expect(positions(strokes()[0])).not.toEqual(Array.from(laid('ships to', 'cd').ribbon!.positions))
  })

  it('the same label is written in the same strokes when it is put on the stage again', () => {
    under(byHand)
    staged('ships to', { id: 'ab' })
    const first = positions(strokes()[0])
    show(null)
    staged('ships to', { id: 'ab', color: LENS })
    expect(positions(strokes()[0])).toEqual(first)
  })

  it('a label that hands no id asks the one place nothing and keeps the usual letters', () => {
    under(byHand)
    staged('ships to')
    expect([asked.pen, asked.words, asked.weights]).toEqual([[], 0, 0])
    expect(usualLetters()).toEqual(['ships to'])
  })

  it('under two sets with exact lines, and in a drawing with no set said, the pen painter is asked 0 times', () => {
    const exact = SHIPPED_SETS.map((set) => set.id).filter((id) => !FREEHAND_SETS.has(id)).slice(0, 2)
    expect(exact).toHaveLength(2)
    for (const set of [...exact, undefined]) {
      under(set)
      staged('ships to', { id: 'ab' })
      expect([set, asked.pen]).toEqual([set, []])
      expect(usualLetters()).toEqual(['ships to'])
    }
  })

  it.each([
    ['in the monospace font', 'oven 3', { font: 'mono' as const }],
    ['drawn under the least size', 'proofs', { fontSize: 11 }],
    ['with a sign past ASCII', `caf${sign(233)}`, {}],
    ['with a sign of another writing', `${sign(1513)}${sign(1500)}${sign(1493)}${sign(1501)}`, {}],
    ['of 201 inked signs', 'w'.repeat(201), {}],
  ])('a label %s is printed whole by a painter of today', (_why, text, given) => {
    under(byHand)
    staged(text, { id: 'ab', ...given })
    expect([asked.pen, strokes().length]).toEqual([[], 0])
    expect(usualLetters()).toEqual([text])
  })

  it('in a drawing whose names weigh one cubic over the most a label keeps the painters of today, and at the most the pen writes it', () => {
    taken.weight = FREEHAND_NAMES + 1
    under(byHand)
    staged('ships to', { id: 'ab' })
    expect(asked.pen).toEqual([])
    expect(usualLetters()).toEqual(['ships to'])
    taken.weight = FREEHAND_NAMES
    under(byHand)
    staged('ships to', { id: 'ab' })
    expect(asked.pen).toEqual(['ships to'])
  })

  it('the plate is told the block that the pen reports: the widest line of the pen, and a line box for each line', () => {
    under(byHand)
    staged('ships to', { id: 'ab' })
    const [left, bottom, right, top] = laid('ships to', 'ab').block
    expect(measured.at(-1)).toEqual([right - left, top - bottom])
    expect(top - bottom).toBeCloseTo(1.2 * SIZE, 9)

    measured = []
    staged('weighed\nand packed by hand', { id: 'ab' })
    const two = laid('weighed\nand packed by hand', 'ab').block
    expect(measured.at(-1)).toEqual([two[2] - two[0], two[3] - two[1]])
    expect(two[3] - two[1]).toBeCloseTo(2 * 1.2 * SIZE, 9)
    expect(two[2] - two[0]).toBeGreaterThan(right - left)
    expect(strokes()).toHaveLength(1)
  })

  it('the pen strokes stand as far in front of the plate as the usual letters do', () => {
    under(byHand)
    staged('ships to', { id: 'ab' })
    const [written] = strokes()
    state().scene.updateMatrixWorld(true)
    // The label lies flat: in front of its plate is up.
    expect(written.getWorldPosition(written.position.clone()).y).toBeCloseTo(0.5, 9)
  })

  it('a faint label draws its pen strokes at the strength of its connector on every frame, after the faint plate, and in front of the plate in depth', () => {
    under(byHand)
    staged('ships to', { id: 'ab', opacity: 0.3 })
    const [written] = strokes()
    expect([written.material.opacity, written.renderOrder, written.material.polygonOffsetUnits]).toEqual([0.3, FADED_ORDER.text, DEPTH - 2])
    // Laid again by React (another colour): the strength of the fade stands on the next frame all the same.
    staged('ships to', { id: 'ab', opacity: 0.3, color: LENS })
    expect(strokes()[0].material.opacity).toBe(0.3)
    staged('ships to', { id: 'ab', opacity: 1, color: LENS })
    expect([strokes()[0].material.opacity, strokes()[0].renderOrder]).toEqual([1, 0])
  })

  it('a faint label whose words change keeps its strength before the next frame, and at no strength its strokes are not drawn', () => {
    under(byHand)
    staged('ships to', { id: 'ab', opacity: 0.22 })
    show(label('ships by', { id: 'ab', opacity: 0.22 }))
    expect(strokes()[0].material.opacity).toBeCloseTo(0.22, 6)
    staged('ships by', { id: 'ab', opacity: 0 })
    expect(strokes().map((mesh) => mesh.visible)).toEqual([false])
    staged('ships by', { id: 'ab' })
    expect(strokes().map((mesh) => [mesh.visible, mesh.material.opacity])).toEqual([[true, 1]])
  })

  it('the pen strokes take the colour of the lens when the lens gives one, the colour of the connector when it lets go, and the colour of a selected connector', () => {
    under(byHand)
    staged('ships to', { id: 'ab' })
    const ink = (): string => `#${strokes()[0].material.color.getHexString()}`
    const plain = `#${new ThreeColor(INK).getHexString()}`
    expect(ink()).toBe(plain)
    tint = LENS
    frame()
    frame()
    expect(ink()).toBe(LENS)
    const before = positions(strokes()[0])
    tint = null
    frame()
    frame()
    expect(ink()).toBe(plain)
    // Nothing is laid again for a colour.
    expect(asked.words).toBe(1)
    expect(positions(strokes()[0])).toEqual(before)
    staged('ships to', { id: 'ab', color: '#1a73e8' })
    expect(ink()).toBe('#1a73e8')
  })

  /** Two shapes with a connector between them that says a label, under the set by hand. */
  function pair(): ArchDocument {
    const doc = createDocument('pair')
    doc.settings.shapeTheme = byHand
    const layer = doc.layers[0].id
    doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: layer })
    doc.nodes.b = createNode({ id: 'b', x: 600, z: 0, layerId: layer })
    doc.edges.ab = { ...createEdge({ id: 'ab', source: 'a', target: 'b' }), label: 'ships to' }
    return doc
  }

  it.each<[string, number, readonly string[]]>([
    ['one cubic over the most keeps the painters of today', FREEHAND_NAMES + 1, []],
    ['at the most keeps the pen', FREEHAND_NAMES, ['ships to']],
  ])('the label of a connector that was removed from a drawing whose names weigh %s, whatever the drawing weighs without it', (_, weight, byPen) => {
    const doc = pair()
    const without: ArchDocument = { ...doc, edges: {} }
    act(() => useDoc.getState().setDocument(doc))
    forget()
    noteDocumentChange(doc, without, { now: performance.now(), animate: true })
    act(() => useDoc.setState({ doc: without }))
    taken.weightOf = ({ edges }) => (edges === doc.edges ? weight : FREEHAND_NAMES + 1 - weight)
    show(<EdgesView />)
    frame()
    expect(state().scene.getObjectByName('edge-leaving:ab')).toBeDefined()
    expect(sorted(asked.pen)).toEqual(byPen)
    expect(usualLetters()).toEqual(byPen.length > 0 ? [] : ['ships to'])
  })

  it('a connector on the stage hands its label its own id', () => {
    const doc = pair()
    const layer = doc.layers[0].id
    act(() => useDoc.getState().setDocument(doc))
    forget()
    const route = getRoutes(doc).get('ab')!
    show(<EdgeMesh key="ab" edge={doc.edges.ab} route={route} background={doc.settings.background} sheets={[]} sourceLayerId={layer} targetLayerId={layer} flat interactive plain={false} factory={false} order={0} departing={false} />)
    frame()
    // The connector lays its label again when the label has told its block: asked more than once, with one id.
    expect([sorted(asked.pen), sorted(asked.seeds)]).toEqual([['ships to'], ['ab']])
  })
})
