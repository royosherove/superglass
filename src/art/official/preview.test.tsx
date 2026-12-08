// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PreviewPlan } from '../../export/dialog/settings'
import { usePreview } from '../../export/dialog/usePreview'
import { packArtwork } from '../registry'
import { setOfficialRestLoader } from './loader'
import { REST } from './rest'

/**
 * The export dialog's preview is a picture of the stage taken when the dialog opens. One taken while an official
 * picture was still its square alone is taken again when the pictures have come (the one line of this seat in
 * src/export/dialog/usePreview.ts): what a person is shown before a file is made is what the file will hold.
 */

const pictures = vi.hoisted(() => ({ taken: 0 }))
vi.mock('../../export/image', () => ({
  captureImage: async () => {
    pictures.taken++
    return { blob: new Blob(['picture'], { type: 'image/png' }) }
  },
}))

const PLAN: PreviewPlan = { source: 'view', aspect: 1.5, background: 'document', framing: 'view', run: true }

function Preview() {
  const { url } = usePreview(PLAN, false)
  return <span data-url={url ?? ''} />
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  pictures.taken = 0
  let urls = 0
  URL.createObjectURL = () => `blob:preview-${++urls}`
  URL.revokeObjectURL = () => undefined
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

/** Lets the preview's short pause pass and what it started settle. */
async function settle(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400)
  })
}

describe('the export dialog\'s preview', () => {
  it('is taken again when the official pictures that were on their way have come, and not again after that', async () => {
    let arrive: (texts: Readonly<Record<string, string>>) => void = () => undefined
    setOfficialRestLoader(
      () =>
        new Promise((resolve) => {
          arrive = resolve
        }),
    )
    // A shape of the rest is on the stage: it is its square alone, and its picture is on its way.
    expect(packArtwork('tiles/aws-braket')!.elements).toHaveLength(1)
    act(() => root.render(<Preview />))
    await settle()
    expect(pictures.taken).toBe(1)
    const first = host.querySelector('span')!.getAttribute('data-url')
    expect(first).toBe('blob:preview-1')

    await act(async () => {
      arrive(REST)
      await vi.advanceTimersByTimeAsync(0)
    })
    await settle()
    expect(packArtwork('tiles/aws-braket')!.elements).toHaveLength(2)
    expect(pictures.taken).toBe(2)
    expect(host.querySelector('span')!.getAttribute('data-url')).toBe('blob:preview-2')

    await settle()
    expect(pictures.taken).toBe(2)
  })
})
