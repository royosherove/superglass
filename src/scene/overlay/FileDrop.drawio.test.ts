// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { carrying, pictureOf, SIZE } from '../../drawio/testing/carrier'
import { arrow, box, drawn, ONE_PAGE } from '../../drawio/testing/file'
import { openedSays } from '../../drawio/words'
import { isNoDiagram } from '../../drop/noDiagram'
import { createDocument } from '../../model/defaults'
import { convert } from '../../persistence/converting'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { takeDropped } from '../../ui/factory/traces/drop'
import { takeChosenFiles } from './FileDrop'

/**
 * A draw.io file goes the road of a diagram: it is opened as File, Open diagram opens it. Its whole text is not
 * asked whether it is a diagram, and in AI factory it is not asked whether it is a recorded run.
 */

vi.mock('../../drop/noDiagram', async (original) => {
  const real = await original<typeof import('../../drop/noDiagram')>()
  return { ...real, isNoDiagram: vi.fn(real.isNoDiagram) }
})
vi.mock('../../ui/factory/traces/drop', async (original) => {
  const real = await original<typeof import('../../ui/factory/traces/drop')>()
  return { ...real, takeDropped: vi.fn(real.takeDropped) }
})

const PLAN = drawn(box('a', 'Orders', 40, 40), box('b', 'Billing', 300, 40), box('c', 'Ledger', 560, 40), arrow('d', 'a', 'b'), arrow('e', 'b', 'c'))
const plan = (name = 'plan.drawio', type = ''): File => new File([PLAN], name, { type })

const said = () => useUI.getState().toasts.map((toast) => toast.message)
const labels = () => Object.values(useDoc.getState().doc.nodes).map((shape) => shape.label)

let open: string

beforeEach(() => {
  vi.mocked(isNoDiagram).mockClear()
  vi.mocked(takeDropped).mockClear()
  const doc = createDocument('Test')
  open = doc.id
  useDoc.setState({ doc })
  useUI.setState({ appMode: 'basic', activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
})

describe('a draw.io file that is let go on the drawing', () => {
  it.each(['basic', 'factory'] as const)('opens as a new diagram named as the file in %s, and says what File, Open diagram says', async (appMode) => {
    useUI.setState({ appMode })
    await takeChosenFiles([plan()])
    const { doc } = useDoc.getState()
    expect([doc.id === open, doc.name]).toEqual([false, 'plan'])
    expect(labels()).toEqual(['Orders', 'Billing', 'Ledger'])
    expect(Object.keys(doc.edges)).toHaveLength(2)
    expect(said()).toEqual([openedSays('plan.drawio', ONE_PAGE, [])])
    expect(vi.mocked(isNoDiagram)).toHaveBeenCalledTimes(0)
    expect(vi.mocked(takeDropped)).toHaveBeenCalledTimes(0)
  })

  it('opens under a name that ends in .xml, and beside a picture says which file was left out', async () => {
    await takeChosenFiles([plan('plan.xml', 'text/xml'), new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'photo.png', { type: 'image/png' })])
    expect(useDoc.getState().doc.name).toBe('plan')
    expect(said()).toEqual([openedSays('plan.xml', ONE_PAGE, []), expect.stringContaining('Only the diagram was opened.')])
  })

  it('an SVG picture that carries a draw.io file goes the same road where it is handed alone: it opens as that drawing, where any other SVG adds one shape', async () => {
    const dropped = async (file: File) => {
      const doc = createDocument('Test')
      useDoc.setState({ doc })
      useUI.setState({ activeLayerId: doc.layers[0].id, toasts: [] })
      await takeChosenFiles([file])
      const now = useDoc.getState().doc
      return { stayed: now.id === doc.id, shapes: Object.values(now.nodes).map(({ kind, label }) => ({ kind, label })), said: said() }
    }
    const anySvg = await dropped(new File([pictureOf(SIZE)], 'budget.svg', { type: 'image/svg+xml' }))
    expect(anySvg).toMatchObject({ stayed: true, shapes: [{ kind: 'art', label: 'Budget' }] })
    expect(anySvg.said).toHaveLength(1)
    const drawing = { stayed: false, shapes: [{ label: 'Orders' }, { label: 'Billing' }, { label: 'Ledger' }] }
    for (const type of ['image/svg+xml', 'text/xml', '']) expect(await dropped(new File([carrying(PLAN)], 'budget.svg', { type })), type).toMatchObject(drawing)
  })

  it('an XML text that is no draw.io file is kept as a file, as before', async () => {
    await takeChosenFiles([new File(['<?xml version="1.0"?><notes><note>Call back</note></notes>'], 'notes.xml', { type: 'text/xml' })])
    expect(useDoc.getState().doc.id).toBe(open)
    expect(Object.values(useDoc.getState().doc.nodes)).toMatchObject([{ kind: 'image', label: 'Notes' }])
  })

  it('a file that is only named plan.drawio is what its bytes are: a text is kept as a file', async () => {
    await takeChosenFiles([new File(['Three boxes and two arrows.'], 'plan.drawio', { type: '' })])
    expect(useDoc.getState().doc.id).toBe(open)
    expect(Object.values(useDoc.getState().doc.nodes)).toMatchObject([{ kind: 'image' }])
    expect(Object.values(useDoc.getState().doc.files ?? {})).toMatchObject([{ name: 'plan.drawio' }])
  })

  it('takes nothing that is let go while a file is being read, a picture no more than a diagram, and says which file is read', async () => {
    const reading = convert('plan.drawio', 'Converting “plan.drawio”', { frame: async () => undefined, rest: async () => undefined, now: () => 0 })
    await takeChosenFiles([new File(['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>'], 'photo.svg', { type: 'image/svg+xml' })])
    await takeChosenFiles([plan('second.drawio')])
    const still = '“plan.drawio” is still being converted, so nothing else was opened or added. Try again when it is done.'
    expect([useDoc.getState().doc.id, labels(), said()]).toEqual([open, [], [still]])
    await reading.ends(false)
    await takeChosenFiles([plan('second.drawio')])
    expect(useDoc.getState().doc.name).toBe('second')
  })
})
