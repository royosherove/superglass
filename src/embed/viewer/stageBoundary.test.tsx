// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NOT_SHOWN, StageBoundary } from './stageBoundary'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

function Throws(): never {
  throw new Error('The stage threw.')
}

afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

/** What the box holds after a part was drawn inside the boundary, and how often the boundary said that it failed. */
function drawn(part: React.ReactNode): { text: string; failed: number } {
  const failed = vi.fn()
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(<StageBoundary failed={failed}>{part}</StageBoundary>))
  return { text: document.body.textContent, failed: failed.mock.calls.length }
}

describe('the boundary round the stage', () => {
  it('shows what stands inside it while that draws', () => {
    expect(drawn(<p>A drawing.</p>)).toEqual({ text: 'A drawing.', failed: 0 })
  })

  it('shows one sentence in the place of a stage that throws, and says once that it failed', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(drawn(<Throws />)).toEqual({ text: NOT_SHOWN, failed: 1 })
  })
})
