// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setOfficialResourcesLoader } from '../../art/official/loader'
import { useDoc } from '../../store/docStore'
import { signIn, zoneDrawing } from '../testing/accountSign'
import type { PreviewPlan } from './settings'
import { usePreview } from './usePreview'

/*
 * The export window's preview of the flat drawing of an AWS account zone, where nothing has asked for the
 * pictures of parts yet: it waits for them, so the first preview holds the picture of an account. Where they
 * cannot be had the preview is drawn all the same, with the zone as a plain zone.
 */

const FLAT: PreviewPlan = { source: 'flat', aspect: 1, background: 'document', framing: 'view', run: true }

function Preview() {
  const { url, failed } = usePreview(FLAT, false)
  return <output data-url={url ?? ''} data-failed={failed} />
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
  useDoc.getState().setDocument(zoneDrawing('aws-account'))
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

/** The first picture that the preview shows, as text. */
async function firstPreview(): Promise<string> {
  act(() => root.render(<Preview />))
  await act(() => vi.waitFor(() => expect(shown.length).toBeGreaterThanOrEqual(1), { timeout: 20_000, interval: 20 }))
  expect(host.querySelector('output')?.dataset.failed).toBe('false')
  return textOf(shown[0])
}

describe('the preview of the flat drawing of an AWS account zone', () => {
  it('holds the picture of an account the first time it is drawn, and no square in its place', async () => {
    expect(signIn(await firstPreview())).toEqual({ outlines: 1, squares: 0, uses: 1 })
  })

  it('is drawn with the zone as a plain zone where the pictures of parts cannot be had', async () => {
    let asked = 0
    setOfficialResourcesLoader(() => {
      asked++
      return Promise.reject(new Error('unreadable'))
    })
    const svg = await firstPreview()
    expect(asked).toBeGreaterThanOrEqual(1)
    expect(svg).toContain('Payments')
    expect(signIn(svg)).toEqual({ outlines: 0, squares: 0, uses: 0 })
    expect(svg).not.toContain('picture-')
  })
})
