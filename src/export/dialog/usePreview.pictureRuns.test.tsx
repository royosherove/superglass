// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../../store/docStore'
import { drawingOfPictures, entriesOf, fillsNamed, kite, lantern, ROSE_TO_NAVY, TEAL_TO_OCHRE } from '../testing/lanterns'
import type { PreviewPlan } from './settings'
import { usePreview } from './usePreview'

/*
 * The export window's preview of the flat drawing shows a picture whose fill runs from one colour to the next
 * as the file of the chosen format holds it: with its gradient for an SVG, in one colour for a PDF and for
 * slides, which says so in the preview's own words.
 */

const FLAT: PreviewPlan = { source: 'flat', aspect: 1, background: 'document', framing: 'view', run: true }
const ONE_COLOUR = 'Each gradient of a picture is one colour in this preview: the colour at its middle.'

function Preview({ plan }: { plan: PreviewPlan }) {
  const { url, failed, leftOut } = usePreview(plan, false)
  return <output data-url={url ?? ''} data-failed={failed} data-left-out={leftOut} />
}

let host: HTMLDivElement
let root: Root
/** Every picture the preview has shown, oldest first. */
let shown: Blob[]

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  shown = []
  URL.createObjectURL = (blob) => `blob:preview-${shown.push(blob as Blob)}`
  URL.revokeObjectURL = () => undefined
  useDoc.getState().setDocument(drawingOfPictures([{ text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE) }, { text: kite(TEAL_TO_OCHRE) }, { text: kite(TEAL_TO_OCHRE) }]))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const textOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('the preview cannot be read'))
    reader.readAsText(blob)
  })

/** The first picture that the preview of a plan shows, as its text, and what the preview says with it. */
async function previewOf(plan: PreviewPlan): Promise<{ svg: string; said: string }> {
  act(() => root.render(<Preview plan={plan} />))
  await act(() => vi.waitFor(() => expect(shown.length).toBeGreaterThanOrEqual(1), { timeout: 20_000, interval: 20 }))
  expect(host.querySelector('output')?.dataset.failed).toBe('false')
  return { svg: await textOf(shown[0]), said: host.querySelector('output')?.dataset.leftOut ?? '' }
}

describe('the preview of the flat drawing of pictures that run', () => {
  it('of an SVG holds each gradient once, each fill names its own, and nothing is said', async () => {
    const { svg, said } = await previewOf(FLAT)
    expect(entriesOf(svg).map(({ id }) => id)).toEqual(['run-fill', 'run-fill-2'])
    expect(fillsNamed(svg)).toEqual(['run-fill', 'run-fill-2', 'run-fill-2', 'run-fill-2'])
    expect(said).toBe('')
  })

  it.each([
    ['a PDF', { pdf: true }],
    ['slides', { slides: true }],
  ] as const)('of %s holds no gradient, and says that each is one colour in the preview', async (_, format) => {
    const { svg, said } = await previewOf({ ...FLAT, ...format })
    expect(entriesOf(svg)).toEqual([])
    expect(fillsNamed(svg)).toEqual([])
    expect(svg).toContain('<polygon points="70,4 132,50 70,96 8,50" fill="#797543"/>')
    expect(said).toBe(ONE_COLOUR)
  })
})
