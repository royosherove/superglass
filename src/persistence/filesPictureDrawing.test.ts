// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { drawingOf, readDrawio } from '../drawio'
import { DRAWIO_LIMITS } from '../drawio/limits'
import { carrier, carrying, FILE_VALUE, pictureOf, SIZE } from '../drawio/testing/carrier'
import { arrow, box, drawn, ONE_PAGE } from '../drawio/testing/file'
import { carriedSays, openedSays, refusedSays } from '../drawio/words'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { barGoes } from './converting'
import { showPicked } from './files'

/**
 * File, Open diagram with an SVG picture that carries a draw.io drawing: it opens as that drawing; where no
 * drawing opens, Open says of it what it says of any SVG picture.
 */

vi.mock('../drawio', async (original) => {
  const real = await original<typeof import('../drawio')>()
  return { ...real, drawingOf: vi.fn(real.drawingOf), readDrawio: vi.fn(real.readDrawio) }
})

const PLAN = drawn(box('a', 'Orders', 40, 40), box('b', 'Billing', 300, 40), arrow('c', 'a', 'b'))
const svg = (text: BlobPart, name = 'budget.svg', more: BlobPart[] = []): File => new File([text, ...more], name, { type: 'image/svg+xml' })

/** Picks a file in Open over a fresh, empty drawing, and says what stands after. */
async function picked(file: File) {
  barGoes()
  const doc = createDocument('Test')
  useDoc.setState({ doc })
  useUI.setState({ appMode: 'basic', activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
  vi.mocked(drawingOf).mockClear()
  const opened = await showPicked({ file, handle: null })
  const now = useDoc.getState().doc
  const said = useUI.getState().toasts.map((toast) => toast.message)
  return { opened, stayed: now.id === doc.id, name: now.name, labels: Object.values(now.nodes).map(({ label }) => label), said, takings: vi.mocked(drawingOf).mock.calls.length }
}

beforeEach(() => void vi.mocked(readDrawio).mockClear())

describe('File, Open diagram with an SVG picture that carries a draw.io drawing', () => {
  it('opens that drawing as a new diagram named as the picture without its endings, after one taking out, and says that the picture carried it', async () => {
    expect(await picked(svg(carrying(PLAN), 'plan.drawio.svg'))).toEqual({
      opened: true,
      stayed: false,
      name: 'plan',
      labels: ['Orders', 'Billing'],
      said: [`${openedSays('plan.drawio.svg', ONE_PAGE, [])} ${carriedSays()}`],
      takings: 1,
    })
  })

  it('says what it says of any SVG picture where no drawing is taken out, where the reader finds no draw.io file, and over the most bytes that are asked', async () => {
    const any = await picked(svg(pictureOf(SIZE)))
    expect(any).toMatchObject({ opened: false, stayed: true, labels: [], takings: 0 })
    expect(any.said).toHaveLength(1)
    expect(await picked(svg(carrier(`${FILE_VALUE}&nothing;`)))).toEqual({ ...any, takings: 1 })
    vi.mocked(readDrawio).mockResolvedValueOnce({ refused: { kind: 'notDrawio' } })
    expect(await picked(svg(carrying(PLAN)))).toEqual({ ...any, takings: 1 })
    expect(await picked(svg(carrying(carrying(PLAN))))).toEqual(any)
    const padding = (text: string): BlobPart[] => [new Uint8Array(DRAWIO_LIMITS.pictureBytes + 1 - text.length)]
    const large = await picked(svg(pictureOf(SIZE), 'budget.svg', padding(pictureOf(SIZE))))
    expect(await picked(svg(carrying(PLAN), 'budget.svg', padding(carrying(PLAN))))).toEqual(large)
  })

  it('ends at the sentence of the reader where the reader refuses the drawing: no second sentence says that the file is no diagram', async () => {
    expect(await picked(svg(carrier(FILE_VALUE)))).toMatchObject({ opened: false, stayed: true, said: [refusedSays('budget.svg', { kind: 'nothingDrawn' }, 'opened')], takings: 1 })
  })
})
