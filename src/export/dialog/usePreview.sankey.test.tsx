// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sankeysOf } from '../../model/sankey'
import type { ArchDocument } from '../../model/types'
import { loadSample } from '../../samples'
import { bandsDrawn } from '../../scene/sankey/bandArrays'
import { useDoc } from '../../store/docStore'
import type { PreviewPlan } from './settings'
import { usePreview } from './usePreview'

/*
 * The export window's preview of the flat drawing of a Sankey shows what the file of the chosen format holds:
 * the outline of each band where the file draws bands, a thin line for each where the file draws lines.
 */

const FLAT: PreviewPlan = { source: 'flat', aspect: 1, background: 'document', framing: 'view', run: true }

function Preview({ plan }: { plan: PreviewPlan }) {
  const { url, failed, leftOut } = usePreview(plan, false)
  return <output data-url={url ?? ''} data-failed={failed} data-left-out={leftOut} />
}

let host: HTMLDivElement
let root: Root
/** Every picture the preview has shown, oldest first. */
let shown: Blob[]
let doc: ArchDocument

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  shown = []
  URL.createObjectURL = (blob) => `blob:preview-${shown.push(blob as Blob)}`
  URL.revokeObjectURL = () => undefined
  doc = loadSample('household-budget') as ArchDocument
  useDoc.getState().setDocument(doc)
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

/** The first picture that the preview of a plan shows, as a document. */
async function previewOf(plan: PreviewPlan): Promise<Document> {
  act(() => root.render(<Preview plan={plan} />))
  await act(() => vi.waitFor(() => expect(shown.length).toBeGreaterThanOrEqual(1), { timeout: 20_000, interval: 20 }))
  expect(host.querySelector('output')?.dataset.failed).toBe('false')
  return new DOMParser().parseFromString(await textOf(shown[0]), 'image/svg+xml')
}

/** The bands that the stage draws of the drawing in hand, by their ids. */
const bandsOnStage = (): string[] => sankeysOf(useDoc.getState().doc).flatMap((sankey) => bandsDrawn(useDoc.getState().doc, sankey.id).map((band) => band.id))

const idsOf = (groups: NodeListOf<Element>): string[] => [...groups].map((group) => group.getAttribute('data-id') ?? '')

describe('the preview of the flat drawing of a Sankey', () => {
  it('of an SVG holds the outline of each band that the stage draws, and no line where a band is', async () => {
    const picture = await previewOf(FLAT)
    const bands = bandsOnStage()
    expect(bands.length).toBeGreaterThan(3)
    expect(idsOf(picture.querySelectorAll('g[data-band]')).toSorted()).toEqual(bands.toSorted())
    for (const band of bands) expect(picture.querySelectorAll(`g[id^="connector-"][data-id="${band}"]`).length).toBe(0)
  })

  it('of a PDF holds the outline of each band, as the file', async () => {
    const picture = await previewOf({ ...FLAT, pdf: true })
    expect(idsOf(picture.querySelectorAll('g[data-band]')).toSorted()).toEqual(bandsOnStage().toSorted())
    expect(picture.querySelectorAll('g[data-band] linearGradient').length).toBeGreaterThan(0)
  })

  it('of slides holds the outline of each band in one colour, as the file, and says so', async () => {
    const picture = await previewOf({ ...FLAT, slides: true })
    expect(idsOf(picture.querySelectorAll('g[data-band]')).toSorted()).toEqual(bandsOnStage().toSorted())
    expect(picture.querySelectorAll('linearGradient').length).toBe(0)
    for (const path of picture.querySelectorAll('g[data-band] path')) expect(path.getAttribute('fill')).toMatch(/^#[0-9a-f]{6}$/)
    expect(host.querySelector('output')?.dataset.leftOut).toBe('Each band of a Sankey has one colour in this preview: slides cannot blend two colours along a band.')
  })

  it('of an SVG and of a PDF says nothing of the bands', async () => {
    await previewOf({ ...FLAT, pdf: true })
    expect(host.querySelector('output')?.dataset.leftOut).toBe('')
  })
})
