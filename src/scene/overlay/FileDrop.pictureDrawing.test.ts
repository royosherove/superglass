// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { insertCommands } from '../../commands/defs/insert'
import { keyWord } from '../../commands/registry'
import { drawingOf, readDrawio } from '../../drawio'
import { DRAWIO_LIMITS } from '../../drawio/limits'
import { carrier, carrying, FILE_VALUE, pictureOf, SIZE } from '../../drawio/testing/carrier'
import { arrow, box, drawn, file, ONE_PAGE, packed, page } from '../../drawio/testing/file'
import { carriedSays, insideRefusedSays, openedSays } from '../../drawio/words'
import { ADD_ARTWORK, whileConverting } from '../../drop/words'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { takeChosenFiles } from './FileDrop'

/**
 * An SVG picture that carries a draw.io drawing, let go on the stage: alone and with no key held it opens as that
 * drawing in a tab of its own; in every other case it is the picture that any SVG is, with the words of any SVG.
 */

vi.mock('../../drawio', async (original) => {
  const real = await original<typeof import('../../drawio')>()
  return { ...real, drawingOf: vi.fn(real.drawingOf), readDrawio: vi.fn(real.readDrawio) }
})

const PLAN = drawn(box('a', 'Orders', 40, 40), box('b', 'Billing', 300, 40), box('c', 'Ledger', 560, 40), arrow('d', 'a', 'b'), arrow('e', 'b', 'c'))
const svg = (text: string, name = 'budget.svg', type = 'image/svg+xml'): File => new File([text], name, { type })
/** An SVG picture that carries nothing. */
const plain = (name = 'budget.svg'): File => svg(pictureOf(SIZE), name)

const said = () => useUI.getState().toasts.map((toast) => toast.message)
/** What is said of a picture whose drawing opened after a drop: the sentence of the opened file, then how the picture itself is added. */
const openedFrom = (picture: string): string => `${openedSays(picture, ONE_PAGE, [])} ${carriedSays({ key: keyWord('Alt'), command: ADD_ARTWORK })}`

/** A fresh, empty drawing in front, with nothing said and nothing counted. */
function fresh(): string {
  const doc = createDocument('Test')
  useDoc.setState({ doc })
  useUI.setState({ appMode: 'basic', activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
  vi.mocked(drawingOf).mockClear()
  vi.mocked(readDrawio).mockClear()
  return doc.id
}

/** What stands after files came to the drawing `front`: whether it is still in front, the diagram's name, its shapes, what was said, and how often a drawing was taken out of a picture. */
function after(front: string) {
  const { doc } = useDoc.getState()
  const shapes = Object.values(doc.nodes).map(({ kind, label }) => ({ kind, label }))
  return { stayed: doc.id === front, name: doc.name, shapes, said: said(), takings: vi.mocked(drawingOf).mock.calls.length }
}

/** Hands files to a fresh drawing as a drop with no key held does. */
async function dropped(...files: File[]) {
  const front = fresh()
  await takeChosenFiles(files)
  return after(front)
}

const labels = (shapes: ReadonlyArray<{ label: string }>) => shapes.map(({ label }) => label)

beforeEach(() => void fresh())

describe('an SVG picture that carries a draw.io drawing, let go alone with no key held', () => {
  it.each(['image/svg+xml', 'text/xml', ''])('opens as that drawing in a new diagram, whatever type "%s" the browser gave it, and adds no picture', async (type) => {
    const opened = await dropped(svg(carrying(PLAN), 'plan.drawio.svg', type))
    expect(opened).toMatchObject({ stayed: false, name: 'plan', takings: 1 })
    expect(labels(opened.shapes)).toEqual(['Orders', 'Billing', 'Ledger'])
    expect(Object.keys(useDoc.getState().doc.edges)).toHaveLength(2)
    expect(opened.said).toEqual([openedFrom('plan.drawio.svg')])
  })

  it('names the diagram as the picture without its ending, and says the name of the picture', async () => {
    const opened = await dropped(svg(carrying(PLAN)))
    expect([opened.name, opened.said]).toEqual(['budget', [openedFrom('budget.svg')]])
  })

  it('names in its sentence the key that adds the picture itself and the command that adds it with no pointer, by its title', () => {
    expect(insertCommands().find(({ id }) => id === 'insert.artwork')?.title).toBe(ADD_ARTWORK)
    expect(openedFrom('budget.svg')).toContain(`hold ${keyWord('Alt')} while you drop it for a flat picture, or use “${ADD_ARTWORK}”.`)
  })

  it('opens once where two such pictures are let go in the same moment: the second is told that nothing else was opened or added, and no picture is added to any diagram', async () => {
    const front = fresh()
    /** The most pictures that a diagram in front held at any time. */
    let pictures = 0
    const watched = useDoc.subscribe(({ doc }) => (pictures = Math.max(pictures, Object.values(doc.nodes).filter(({ kind }) => kind !== 'box').length)))
    await Promise.all(['alpha.svg', 'beta.svg'].map((name) => takeChosenFiles([svg(carrying(PLAN), name)])))
    watched()
    const both = after(front)
    expect(both).toMatchObject({ stayed: false, name: 'alpha', takings: 2 })
    expect([labels(both.shapes), pictures]).toEqual([['Orders', 'Billing', 'Ledger'], 0])
    // What the strip of tabs says of itself where it is full comes after these two.
    expect(both.said.slice(0, 2)).toEqual([whileConverting('alpha.svg'), openedFrom('alpha.svg')])
    expect(both.said.filter((sentence) => /beta/i.test(sentence))).toEqual([])
    expect(vi.mocked(readDrawio)).toHaveBeenCalledTimes(1)
  })

  it('opens a compressed page inside as it opens in a file', async () => {
    const compressed = file(await packed(page(box('a', 'Orders', 40, 40), box('b', 'Ledger', 300, 40), arrow('c', 'a', 'b'))))
    const opened = await dropped(svg(carrying(compressed)))
    expect([opened.stayed, labels(opened.shapes), opened.takings]).toEqual([false, ['Orders', 'Ledger'], 1])
  })
})

describe('an SVG picture that carries a draw.io drawing is the picture that any SVG is', () => {
  it('among other files: each is added as today, and no drawing is taken out', async () => {
    const two = await dropped(plain(), plain('rent.svg'))
    expect(two).toMatchObject({ stayed: true, shapes: [{ kind: 'art' }, { kind: 'art' }], takings: 0 })
    expect(await dropped(svg(carrying(PLAN)), plain('rent.svg'))).toEqual(two)
  })

  it('over the most bytes that are asked: no drawing is taken out', async () => {
    const padded = (text: string): File => new File([text, new Uint8Array(DRAWIO_LIMITS.pictureBytes + 1 - text.length)], 'budget.svg', { type: 'image/svg+xml' })
    const large = await dropped(padded(pictureOf(SIZE)))
    expect(large).toMatchObject({ stayed: true, takings: 0 })
    expect(await dropped(padded(carrying(PLAN)))).toEqual(large)
  })

  it('where no drawing is taken out of it, where the reader finds no draw.io file in what came out, and where it carries a picture that carries a drawing', async () => {
    const any = await dropped(plain())
    expect(any).toMatchObject({ stayed: true, shapes: [{ kind: 'art', label: 'Budget' }], takings: 0 })
    expect(any.said).toHaveLength(1)
    expect(await dropped(svg(carrier(`${FILE_VALUE}&nothing;`)))).toEqual({ ...any, takings: 1 })
    vi.mocked(readDrawio).mockResolvedValueOnce({ refused: { kind: 'notDrawio' } })
    expect(await dropped(svg(carrying(PLAN)))).toEqual({ ...any, takings: 1 })
    expect(vi.mocked(readDrawio)).toHaveBeenCalledTimes(1)
    expect(await dropped(svg(carrying(carrying(PLAN))))).toEqual(any)
  })

  it.each([
    ['holds nothing that is drawn', FILE_VALUE, { kind: 'nothingDrawn' }],
    ['is damaged', '&lt;mxfile host=&quot;hand&quot;&gt;', { kind: 'damaged' }],
  ] as const)('where the reader refuses the drawing, which %s: the picture is added, and the one sentence of its shape says why the drawing inside was not opened', async (_, value, refused) => {
    const any = await dropped(plain())
    expect(await dropped(svg(carrier(value)))).toEqual({ ...any, said: [`${any.said[0]} ${insideRefusedSays(refused)}`], takings: 1 })
  })

  it('says that one sentence to the letter', async () => {
    const refused = await dropped(svg(carrier(FILE_VALUE)))
    expect(refused.said).toEqual(['“budget.svg” was added as the shape “Budget”. The draw.io drawing inside it could not be opened: it has nothing drawn on it that Superglass can open.'])
  })

  it('where the reader refuses the drawing and the picture is not added either: after the sentence of the picture, why the drawing inside was not opened, by the name of the picture', async () => {
    const broken = (attributes: string): File => svg(pictureOf(attributes, '', '<g>'))
    const any = await dropped(broken(SIZE))
    expect(any).toMatchObject({ stayed: true, shapes: [], takings: 0 })
    expect(await dropped(broken(`${SIZE} content="${FILE_VALUE}"`))).toEqual({ ...any, said: [...any.said, insideRefusedSays({ kind: 'nothingDrawn' }, 'budget.svg')], takings: 1 })
  })
})
