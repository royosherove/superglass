// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { imageRefused } from '../../art/imageText'
import { TOO_MANY_PIXELS } from '../../commands/images'
import { FILE_LIMITS } from '../../files/limits'
import { namedTableOf } from '../../files/tableTestkit'
import { fileWords, shapePictureWords } from '../../files/words'
import { createDocument, createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { PICTURE_TILE } from '../../model/pictureFill'
import { JPEG_ONE_PIXEL, PNG } from '../../model/testing/pictures'
import type { ArchDocument, ID, NodeItem, ShapeKind } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { chooseShapePicture, pressedNow, shapePictureFromFile, shapesThatTakeAPicture } from './shapePictureHand'

/** A picture on the top of shapes as a person's hand lays it: one file, one entry, every asked shape that draws one, one step. */

/** What the page draws of any picture in this test (jsdom draws none): a picture of one pixel. A row may say what the door of pictures answers instead. */
const door = vi.hoisted(() => ({ encode: vi.fn() }))
vi.mock('../../commands/images', async (original) => ({
  ...(await original<typeof import('../../commands/images')>()),
  encode: door.encode,
}))

const drawnAs = (dataUrl: string) => ({ dataUrl, natural: { width: 320, height: 200 } })

/** The shapes of the drawing "Orchard": three plain ones, then an icon shape and a cylinder, which draw no picture on a top. */
const SHAPES: ReadonlyArray<{ id: ID; kind?: ShapeKind; art?: string }> = [{ id: 'crate', kind: 'box' }, { id: 'pond', kind: 'ellipse' }, { id: 'hive', kind: 'hexagon' }, { id: 'sign', art: 'tiles/planning' }, { id: 'silo', kind: 'cylinder' }]
const PLAIN = ['crate', 'pond', 'hive']

function orchard(): ArchDocument {
  const drawing = createDocument('Orchard')
  const layerId = drawing.layers[0].id
  const shapes = SHAPES.map((shape, at) => createNode({ ...shape, layerId, x: at * 200, z: 0, label: shape.id }))
  return { ...drawing, nodes: Object.fromEntries(shapes.map((one) => [one.id, one])) }
}

/**
 * "Orchard" with a shed that holds a diagram of its own: in it a crate, which bears the id of the crate of the
 * main diagram (an id is one shape within its diagram only), and a stool.
 */
function orchardWithShed(): ArchDocument {
  const drawing = orchard()
  const within = newSubDiagram('In the shed', 'g-shed')
  for (const id of ['crate', 'stool']) within.nodes[id] = createNode({ id, kind: 'box', layerId: within.groundLayerId, label: id })
  const shed = { ...createNode({ id: 'shed', kind: 'box', layerId: drawing.layers[0].id, x: 1000, z: 0, label: 'shed' }), explodesTo: within.id }
  return { ...drawing, nodes: { ...drawing.nodes, shed }, diagrams: { [within.id]: within } }
}

const intoTheShed = (): void => void useDoc.getState().enterDiagram('shed')
const outOfTheShed = (): void => void useDoc.getState().exitDiagram()

const doc = () => useDoc.getState().doc
/** The drawing as its file would hold it, whichever of its diagrams has the stage. */
const bytes = (): string => serializeDocument(doc())
const steps = () => useDoc.getState().past.length
const said = () => useUI.getState().toasts.map((toast) => toast.message)
const entries = () => Object.keys(doc().files ?? {})
const styleOf = (id: ID): NodeItem['style'] => doc().nodes[id].style
/** The two words of each of these shapes, as their styles say them. */
const words = (ids: readonly ID[]) => ids.map((id) => [styleOf(id).picture, styleOf(id).pictureTile])
const keyed = (id: ID): boolean => 'picture' in styleOf(id) || 'pictureTile' in styleOf(id)

const bark = (name = 'bark.png'): File => new File(['\x89PNG bark'], name, { type: 'image/png' })
const CARD = { hash: 'b7'.repeat(32), bytes: 70, type: 'image/png', name: 'bark.png', known: false }
/** Lays the file on these shapes, asked for where the stage is at this call. */
const lays = (file: File, ids: readonly ID[]): Promise<boolean> => shapePictureFromFile(file, ids, pressedNow())

/** The Superglass server as the page meets it: every request is kept, and answered as told. `meanwhile`: what happens while a request is on its way. */
function server(status: number, answer: unknown, meanwhile: () => void = () => {}): unknown[] {
  const sent: unknown[] = []
  vi.stubGlobal('fetch', (address: unknown) => {
    sent.push(address)
    meanwhile()
    return Promise.resolve(new Response(JSON.stringify(answer), { status }))
  })
  useRemote.setState({ connected: true })
  return sent
}

/** A page with no server, where every request would be kept. */
function noServer(): unknown[] {
  const sent: unknown[] = []
  vi.stubGlobal('fetch', (address: unknown) => {
    sent.push(address)
    return Promise.reject(new Error('no server'))
  })
  return sent
}

beforeEach(() => {
  door.encode.mockReset()
  door.encode.mockImplementation(() => Promise.resolve(drawnAs(PNG)))
  useUI.setState({ toasts: [] })
  useDoc.getState().setDocument(orchard())
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useRemote.setState({ connected: false })
})

describe('shapesThatTakeAPicture: which of some shapes a picture is laid on', () => {
  it('answers the shapes that stand in the drawing and draw a picture on their top, in the order asked', () => {
    expect(shapesThatTakeAPicture(['hive', 'sign', 'felled', 'crate', 'silo', 'toString'])).toEqual(['hive', 'crate'])
  })
})

describe('shapePictureFromFile: one picture file on the top of several shapes', () => {
  it('with no server lays 1 entry and the two words on each of 3 shapes in 1 step with 0 requests, and one Undo takes all of it back', async () => {
    const sent = noServer()
    const before = doc()
    expect(await lays(bark(), PLAIN)).toBe(true)
    expect(entries()).toHaveLength(1)
    expect(words(PLAIN)).toEqual(PLAIN.map(() => [entries()[0], PICTURE_TILE.usual]))
    expect(steps()).toBe(1)
    expect(sent).toEqual([])
    expect(said()).toEqual([])
    useDoc.getState().undo()
    expect(doc()).toBe(before)
    expect(PLAIN.some(keyed)).toBe(false)
  })

  it('where the Superglass server is, sends 1 request and lays an entry without bytes', async () => {
    const sent = server(201, CARD)
    expect(await lays(bark(), PLAIN)).toBe(true)
    expect(sent).toHaveLength(1)
    expect(doc().files?.[entries()[0]].data).toBeUndefined()
    expect(words(PLAIN)).toEqual(PLAIN.map(() => [entries()[0], PICTURE_TILE.usual]))
    expect(steps()).toBe(1)
  })

  it('writes no fill, no colour and no other word of a style: the colour stays under the picture', async () => {
    noServer()
    const { picture: _, pictureTile: __, ...before } = { ...styleOf('crate') }
    await lays(bark(), ['crate'])
    const { picture, pictureTile, ...after } = styleOf('crate')
    expect(after).toEqual(before)
    expect([picture, pictureTile]).toEqual([entries()[0], PICTURE_TILE.usual])
  })

  it('the same bytes chosen a second time for other shapes are still 1 entry', async () => {
    noServer()
    await lays(bark(), ['crate'])
    await lays(bark('bark-again.png'), ['pond', 'hive'])
    expect(entries()).toHaveLength(1)
    expect(words(PLAIN)).toEqual(PLAIN.map(() => [entries()[0], PICTURE_TILE.usual]))
    expect(steps()).toBe(2)
  })

  it('a second picture over shapes that wear one takes its place in 1 step and keeps the width that stood', async () => {
    noServer()
    await lays(bark(), ['crate', 'pond'])
    const [first] = entries()
    useDoc.getState().apply((draft) => void (draft.nodes.crate.style.pictureTile = 64))
    door.encode.mockResolvedValue(drawnAs(JPEG_ONE_PIXEL))
    const stepsBefore = steps()
    await lays(bark('moss.png'), ['crate', 'pond'])
    const second = entries().find((id) => id !== first)
    expect(second).toBeDefined()
    expect(words(['crate', 'pond'])).toEqual([[second, 64], [second, PICTURE_TILE.usual]])
    expect(steps()).toBe(stepsBefore + 1)
  })

  it('a box and an icon shape asked: the box wears it and the icon shape has neither key', async () => {
    noServer()
    expect(await lays(bark(), ['crate', 'sign'])).toBe(true)
    expect(styleOf('crate').picture).toBe(entries()[0])
    expect(keyed('sign')).toBe(false)
  })

  it.each([
    ['of more pixels than are drawn here', imageRefused(TOO_MANY_PIXELS), 'That picture is too large to add here'],
    ['whose bytes are no picture', new Error('The picture could not be decoded'), 'That picture could not be read. Try saving it as a PNG or JPEG first.'],
  ])('a file %s is said in the sentence of the door of pictures: 0 steps, 0 words, 0 requests', async (_, why, sentence) => {
    const sent = server(201, CARD)
    door.encode.mockRejectedValue(why)
    const before = doc()
    expect(await lays(bark(), PLAIN)).toBe(false)
    expect(said()).toHaveLength(1)
    expect(said()[0]).toContain(sentence)
    expect(sent).toEqual([])
    expect(doc()).toBe(before)
  })

  it('a store that refuses says so by its sentence: 0 steps and 0 words', async () => {
    server(429, { error: fileWords.tooMany })
    const before = doc()
    expect(await lays(bark(), PLAIN)).toBe(false)
    expect(said()).toEqual([fileWords.tooMany])
    expect(doc()).toBe(before)
  })

  it.each([
    ['with no server', false],
    ['where the Superglass server is', true],
  ])('%s a full table says so by the name of the file before anything is stored or sent: 0 steps and 0 words', async (_, connected) => {
    useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries)))
    const sent = connected ? server(201, CARD) : noServer()
    const before = doc()
    expect(await lays(bark(), PLAIN)).toBe(false)
    expect(sent).toEqual([])
    expect(said()).toEqual([fileWords.tableFullNamed('bark.png')])
    expect(doc()).toBe(before)
  })

  it('with no server a drawing of more bytes than a drawing keeps inside says the sentence of the store: 0 steps and 0 words', async () => {
    noServer()
    door.encode.mockResolvedValue(drawnAs(`data:image/png;base64,${btoa('p'.repeat(FILE_LIMITS.inside + 1))}`))
    const before = doc()
    expect(await lays(bark(), PLAIN)).toBe(false)
    expect(said()).toEqual([fileWords.tooLargeInside('bark.png', FILE_LIMITS.inside + 1)])
    expect(doc()).toBe(before)
  })

  it('lays nothing in a drawing that did not ask: where another took the stage while the file was on its way, 1 sentence says so and no drawing has a word', async () => {
    let other: ArchDocument | undefined
    const asked = doc()
    server(201, CARD, () => {
      useDoc.getState().setDocument(orchard())
      other = doc()
    })
    expect(await lays(bark(), PLAIN)).toBe(false)
    expect(doc()).toBe(other)
    expect(entries()).toEqual([])
    expect(PLAIN.some(keyed)).toBe(false)
    expect(PLAIN.some((id) => 'picture' in asked.nodes[id].style)).toBe(false)
    expect(said()).toEqual([shapePictureWords.otherDrawing('bark.png')])
  })

  it('lays nothing where every asked shape is gone, or draws no picture any more, when the store has answered: 1 sentence, 0 steps', async () => {
    server(201, CARD, () => {
      useDoc.getState().apply((draft) => {
        delete draft.nodes.crate
        draft.nodes.pond.kind = 'cylinder'
      })
    })
    const stepsBefore = steps()
    expect(await lays(bark(), ['crate', 'pond'])).toBe(false)
    expect(steps()).toBe(stepsBefore + 1)
    expect(entries()).toEqual([])
    expect(keyed('pond')).toBe(false)
    expect(said()).toEqual([shapePictureWords.shapesGone('bark.png')])
  })

  it('two of three asked shapes left: the two wear it in 1 step', async () => {
    server(201, CARD, () => useDoc.getState().apply((draft) => void delete draft.nodes.hive))
    const stepsBefore = steps()
    expect(await lays(bark(), PLAIN)).toBe(true)
    expect(steps()).toBe(stepsBefore + 2)
    expect(words(['crate', 'pond'])).toEqual([[entries()[0], PICTURE_TILE.usual], [entries()[0], PICTURE_TILE.usual]])
    expect(said()).toEqual([])
  })

  it('a file written after the hand and read again holds the same two words on the same shapes and the one entry, with no warning', async () => {
    noServer()
    await lays(bark(), PLAIN)
    const read = parseDocument(serializeDocument(doc()))
    expect(read.warnings).toEqual([])
    expect(Object.keys(read.doc.files ?? {})).toEqual(entries())
    expect(SHAPES.map(({ id }) => [id, read.doc.nodes[id].style.picture, read.doc.nodes[id].style.pictureTile])).toEqual(
      SHAPES.map(({ id }) => (PLAIN.includes(id) ? [id, entries()[0], PICTURE_TILE.usual] : [id, undefined, undefined])),
    )
  })
})

describe('shapePictureFromFile: the diagram that the picture was asked for', () => {
  beforeEach(() => useDoc.getState().setDocument(orchardWithShed()))

  it.each([
    ['asked on the main diagram, with the stage inside a shape once the file has come', () => {}, intoTheShed, ['crate', 'pond']],
    ['asked inside a shape, with the stage back on the main diagram once the file has come', intoTheShed, outOfTheShed, ['crate', 'stool']],
  ])('%s, lays nothing: the drawing is the same bytes, 0 steps, 1 sentence', async (_, first, meanwhile, ids) => {
    first()
    const before = bytes()
    const stepsBefore = steps()
    server(201, CARD, meanwhile)
    expect(await lays(bark(), ids)).toBe(false)
    expect(bytes()).toBe(before)
    expect(steps()).toBe(stepsBefore)
    expect(said()).toEqual([shapePictureWords.otherDiagram('bark.png')])
  })

  it('with the stage gone inside a shape and back before the file has come, lays the picture on the asked shapes in 1 step with no sentence', async () => {
    server(201, CARD, () => {
      intoTheShed()
      outOfTheShed()
    })
    expect(await lays(bark(), ['crate', 'pond'])).toBe(true)
    expect(words(['crate', 'pond'])).toEqual([[entries()[0], PICTURE_TILE.usual], [entries()[0], PICTURE_TILE.usual]])
    expect(steps()).toBe(1)
    expect(said()).toEqual([])
    intoTheShed()
    expect(['crate', 'stool'].some(keyed)).toBe(false)
  })
})

describe('chooseShapePicture: the file chooser of the command', () => {
  /** The choosers that the page opened, in place of the one of the system. */
  function opened(): () => HTMLInputElement[] {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})
    return () => click.mock.contexts as HTMLInputElement[]
  }

  /** Gives the chooser these files, as a person who chose them. */
  function give(chooser: HTMLInputElement, files: File[]): void {
    Object.defineProperty(chooser, 'files', { value: files })
    chooser.dispatchEvent(new Event('change'))
  }

  const select = (nodeIds: ID[]): void => useUI.setState({ selection: { nodeIds, edgeIds: [] } })

  it('opens a chooser of pictures that takes ONE file at the press itself, and lays the chosen file on the shapes that were selected then', async () => {
    noServer()
    select(['crate', 'pond', 'sign'])
    const choosers = opened()
    const chosen = chooseShapePicture()
    expect(choosers()).toHaveLength(1)
    expect(choosers()[0]).toMatchObject({ type: 'file', accept: 'image/*', multiple: false })
    select(['hive'])
    give(choosers()[0], [bark()])
    await chosen
    expect(words(['crate', 'pond'])).toEqual([[entries()[0], PICTURE_TILE.usual], [entries()[0], PICTURE_TILE.usual]])
    expect(['hive', 'sign'].some(keyed)).toBe(false)
    expect(steps()).toBe(1)
  })

  it('takes the diagram on the stage at the press: with the stage inside a shape once the file is chosen it lays nothing, the drawing is the same bytes, 0 steps, 1 sentence', async () => {
    noServer()
    useDoc.getState().setDocument(orchardWithShed())
    select(['crate', 'pond'])
    const before = bytes()
    const choosers = opened()
    const chosen = chooseShapePicture()
    intoTheShed()
    give(choosers()[0], [bark()])
    await chosen
    expect(bytes()).toBe(before)
    expect(steps()).toBe(0)
    expect(said()).toEqual([shapePictureWords.otherDiagram('bark.png')])
  })

  it('lays nothing where the chooser is closed with no file', async () => {
    select(['crate'])
    const choosers = opened()
    const chosen = chooseShapePicture()
    choosers()[0].dispatchEvent(new Event('cancel'))
    await chosen
    expect(steps()).toBe(0)
    expect(said()).toEqual([])
  })

  it.each([
    ['only shapes that draw no picture', ['sign', 'silo']],
    ['nothing', []],
  ])('with %s selected a press opens no chooser, writes nothing and sends 0 requests', async (_, selected) => {
    const sent = server(201, CARD)
    select(selected)
    const choosers = opened()
    const before = doc()
    await chooseShapePicture()
    expect(choosers()).toEqual([])
    expect(sent).toEqual([])
    expect(doc()).toBe(before)
  })
})

/** The drawing "Vineyard": a zone (the terrace), a box (the press) and an icon shape (the bell), which draws no picture. */
function vineyard(): ArchDocument {
  const drawing = createDocument('Vineyard')
  const layerId = drawing.layers[0].id
  const shapes = [
    createNode({ id: 'terrace', kind: 'zone', layerId, x: 0, z: 0, label: 'terrace' }),
    createNode({ id: 'press', kind: 'box', layerId, x: 0, z: 0, label: 'press' }),
    createNode({ id: 'bell', art: 'tiles/planning', layerId, x: 600, z: 0, label: 'bell' }),
  ]
  return { ...drawing, nodes: Object.fromEntries(shapes.map((one) => [one.id, one])) }
}

describe('shapePictureFromFile: a zone takes the picture on its floor as a plain shape takes it on its top', () => {
  const slate = (): File => new File(['\x89PNG slate'], 'slate.png', { type: 'image/png' })
  beforeEach(() => useDoc.getState().setDocument(vineyard()))

  it('a zone is among the shapes that a picture is laid on, and an icon shape is not', () => {
    expect(shapesThatTakeAPicture(['bell', 'terrace', 'press'])).toEqual(['terrace', 'press'])
  })

  it('a zone alone: 1 entry and the two words on the zone in 1 step with 0 sentences, and 1 Undo leaves the bytes of before', async () => {
    noServer()
    const before = bytes()
    expect(await lays(slate(), ['terrace'])).toBe(true)
    expect(entries()).toHaveLength(1)
    expect(words(['terrace'])).toEqual([[entries()[0], PICTURE_TILE.usual]])
    expect(steps()).toBe(1)
    expect(said()).toEqual([])
    useDoc.getState().undo()
    expect(bytes()).toBe(before)
  })

  it('a zone with a box and an icon shape: 1 entry, the two words on the zone and on the box, no word on the icon shape, 1 step; 1 Undo leaves the bytes of before', async () => {
    noServer()
    const before = bytes()
    expect(await lays(slate(), ['terrace', 'press', 'bell'])).toBe(true)
    expect(entries()).toHaveLength(1)
    expect(words(['terrace', 'press'])).toEqual([[entries()[0], PICTURE_TILE.usual], [entries()[0], PICTURE_TILE.usual]])
    expect(keyed('bell')).toBe(false)
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(bytes()).toBe(before)
    expect(['terrace', 'press'].some(keyed)).toBe(false)
  })

  it('a zone that said a width keeps it under a second picture, in 1 step more', async () => {
    noServer()
    await lays(slate(), ['terrace'])
    const [first] = entries()
    useDoc.getState().apply((draft) => void (draft.nodes.terrace.style.pictureTile = 85))
    door.encode.mockResolvedValue(drawnAs(JPEG_ONE_PIXEL))
    const stepsBefore = steps()
    expect(await lays(new File(['\x89PNG gravel'], 'gravel.png', { type: 'image/png' }), ['terrace'])).toBe(true)
    const second = entries().find((id) => id !== first)
    expect(second).toBeDefined()
    expect(words(['terrace'])).toEqual([[second, 85]])
    expect(steps()).toBe(stepsBefore + 1)
  })
})
