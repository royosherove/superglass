import { describe, expect, it } from 'vitest'
import { backgroundOf, canvasOf, documentBackground, hasOtherBackgrounds } from './backgroundOf'
import { createDocument, createNode } from './defaults'
import { diagramAsDocument, newSubDiagram } from './diagrams'
import type { ArchDocument, DocSettings } from './types'
import { useDoc } from '../store/docStore'

/** A drawing whose settings say this of the background. */
function drawnOn(background: string): ArchDocument {
  const doc = createDocument()
  return { ...doc, settings: { ...doc.settings, background } }
}

/** A drawing with a press, a pump inside the press and a valve inside the pump, each shape with a diagram of its own but the last. */
function threeDeep(background: string): ArchDocument {
  const doc = drawnOn(background)
  const shape = (id: string, layerId: string, explodesTo?: string) => ({ [id]: { ...createNode({ layerId, id }), ...(explodesTo && { explodesTo }) } })
  const press = newSubDiagram('Inside the press', 'g_press')
  const pump = newSubDiagram('Inside the pump', 'g_pump')
  press.nodes = shape('pump', press.layers[0].id, 'g_pump')
  pump.nodes = shape('valve', pump.layers[0].id)
  return { ...doc, nodes: shape('press', doc.layers[0].id, 'g_press'), diagrams: { g_press: press, g_pump: pump } }
}

/** That drawing with these colours under the two diagrams inside its shapes. */
function roomsOn(doc: ArchDocument, press?: string, pump?: string): ArchDocument {
  const { g_press, g_pump } = doc.diagrams!
  return { ...doc, diagrams: { g_press: { ...g_press, ...(press && { background: press }) }, g_pump: { ...g_pump, ...(pump && { background: pump }) } } }
}

/** The drawing as the stage has it at the root, inside the press and inside the pump. */
function openInTurn(doc: ArchDocument): ArchDocument[] {
  useDoc.getState().setDocument(doc)
  const open = [useDoc.getState().doc]
  for (const shape of ['press', 'pump']) {
    useDoc.getState().enterDiagram(shape)
    open.push(useDoc.getState().doc)
  }
  expect(open.map(({ nodes }) => Object.keys(nodes))).toEqual([['press'], ['pump'], ['valve']])
  return open
}

/** The words of a picture and of a run on the canvas, with the colour at the middle of the run. */
const CANVAS = { background: '#a08050', backgroundPicture: 'p1', backgroundPictureTile: 60, backgroundFrom: '#603010', backgroundTo: '#e0d090', backgroundDirection: 'left' }

const SAID: [string, string][] = [
  ['a colour of six digits', '#1f6f5c'],
  ['a colour of three digits', '#3a9'],
  ['a colour in capitals', '#C0FFEE'],
  ['a named colour', 'rebeccapurple'],
  ['a text that is no colour', 'the wall of the plant'],
  ['an empty text', ''],
]

describe('the background that the diagram on the stage is drawn on', () => {
  it.each(SAID)('is the value under the word as it stands: %s', (_, said) => {
    expect(backgroundOf(drawnOn(said))).toBe(said)
  })

  it('is nothing, and nothing is thrown, where the settings of a document made in memory say no background', () => {
    expect(backgroundOf({ settings: {} as DocSettings })).toBeUndefined()
  })

  it('is that of the settings where no diagram of a shape is open', () => {
    expect(backgroundOf({ settings: drawnOn('#204060').settings })).toBe('#204060')
    expect(backgroundOf(roomsOn(threeDeep('#204060'), '#101418', '#efe6d2'))).toBe('#204060')
  })

  it('is the colour that an open diagram of a shape says, and that of the document where it says none', () => {
    expect(openInTurn(roomsOn(threeDeep('#f4f1e8'), '#101418')).map(backgroundOf)).toEqual(['#f4f1e8', '#101418', '#f4f1e8'])
    expect(openInTurn(roomsOn(threeDeep('#f4f1e8'), undefined, '#1A2')).map(backgroundOf)).toEqual(['#f4f1e8', '#f4f1e8', '#1A2'])
  })

  it('is the ground of a look for every diagram while the settings say one, and each its own again without it', () => {
    const doc = roomsOn(threeDeep('#0b0f14'), '#efe6d2')
    for (const palette of ['dark', 'neon'] as const) expect(openInTurn({ ...doc, settings: { ...doc.settings, palette } }).map(backgroundOf)).toEqual(Array(3).fill('#0b0f14'))
    expect(openInTurn(doc).map(backgroundOf)).toEqual(['#0b0f14', '#efe6d2', '#0b0f14'])
  })

  it('is that of the document where the open diagram has the name of a word that every object has, or is gone', () => {
    const doc = roomsOn(threeDeep('#204060'), '#101418')
    for (const openDiagramId of ['constructor', '__proto__', 'g_gone', '', null]) expect(backgroundOf({ ...doc, openDiagramId })).toBe('#204060')
  })

  it('goes along with a diagram inside a shape that is made a document of its own: its colour, else that of the document', () => {
    const doc = roomsOn(threeDeep('#2b1d3a'), '#101418')
    const [press, pump] = ['g_press', 'g_pump'].map((id) => diagramAsDocument(doc, id)!)
    expect([press, pump].map(backgroundOf)).toEqual(['#101418', '#2b1d3a'])
    expect(pump.settings).toBe(doc.settings)
    const covered = diagramAsDocument({ ...doc, settings: { ...doc.settings, palette: 'dark' } }, 'g_press')!
    expect(backgroundOf(covered)).toBe('#2b1d3a')
  })

  it('is the background of the document for a diagram inside a shape that says none and is made a document of its own', () => {
    const doc = drawnOn('#2b1d3a')
    doc.nodes.press = { ...createNode({ layerId: doc.layers[0].id, id: 'press' }), explodesTo: 'g_press' }
    doc.diagrams = { g_press: newSubDiagram('Inside the press', 'g_press') }
    const inside = diagramAsDocument(doc, 'g_press')
    expect(inside?.id).toBe('g_press')
    expect(inside && backgroundOf(inside)).toBe('#2b1d3a')
  })
})

describe('the settings that say the canvas of the diagram on the stage', () => {
  it('are the settings of the document, the very object, at the root and with the diagram of a shape open', () => {
    useDoc.getState().setDocument(threeDeep('#5A3E1b'))
    const atTheRoot = useDoc.getState().doc
    useDoc.getState().enterDiagram('press')
    const inside = useDoc.getState().doc
    expect(Object.keys(inside.nodes)).toEqual(['pump'])
    expect([atTheRoot, inside].map((doc) => canvasOf(doc) === doc.settings)).toEqual([true, true])
  })
})

describe('the canvas of a diagram that says a colour of its own', () => {
  const canvasWords = (settings: DocSettings) => Object.fromEntries(Object.entries(settings).filter(([word]) => word.startsWith('background')))

  it.each([
    ['another colour than that of the document', '#101418'],
    ['the very middle of the run of the document', CANVAS.background],
  ])('is that colour alone, without the picture and the run of the document: %s', (_, own) => {
    const doc = roomsOn(threeDeep(CANVAS.background), own)
    Object.assign(doc.settings, CANVAS)
    const [root, press, pump] = openInTurn(doc)
    expect([root, press, pump].map((at) => canvasWords(canvasOf(at)))).toEqual([CANVAS, { background: own }, CANVAS])
    expect(canvasWords(diagramAsDocument(doc, 'g_press')!.settings)).toEqual({ background: own })
    expect(canvasOf(press).gridSize).toBe(doc.settings.gridSize)
    // The document keeps every word: only what is drawn is without them.
    expect(canvasWords(press.settings)).toEqual(CANVAS)
  })
})

describe('whether another diagram of the drawing has another background than the one on the stage', () => {
  it('is so at the root and inside, for a colour of its own that differs, and not under a look', () => {
    const doc = roomsOn(threeDeep('#f4f1e8'), '#101418')
    expect(openInTurn(doc).map(hasOtherBackgrounds)).toEqual([true, true, true])
    expect(openInTurn({ ...doc, settings: { ...doc.settings, palette: 'dark' } }).map(hasOtherBackgrounds)).toEqual([false, false, false])
    expect(openInTurn(threeDeep('#f4f1e8')).map(hasOtherBackgrounds)).toEqual([false, false, false])
    expect(openInTurn(roomsOn(threeDeep('#f4f1e8'), '#f4f1e8')).map(hasOtherBackgrounds)).toEqual([false, false, false])
  })
})

describe('the background that the document says', () => {
  it.each(SAID)('is the value under the word of its settings as it stands: %s', (_, said) => {
    expect(documentBackground(drawnOn(said))).toBe(said)
  })

  it('is nothing, and nothing is thrown, where the settings say no background', () => {
    expect(documentBackground({ settings: {} as DocSettings })).toBeUndefined()
  })

  it('is the word of the document for a diagram inside a shape that is made a document of its own', () => {
    const inside = diagramAsDocument(threeDeep('#2b1d3a'), 'g_press')
    expect(inside?.id).toBe('g_press')
    expect(inside && documentBackground(inside)).toBe('#2b1d3a')
  })

  it('is the word of the document at the root and with the diagram of a shape open one level down and two, whatever the open diagram says', () => {
    expect(openInTurn(roomsOn(threeDeep('#5A3E1b'), '#101418', '#efe6d2')).map(documentBackground)).toEqual(Array(3).fill('#5A3E1b'))
  })
})
