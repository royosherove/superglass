// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Unshown } from '../loader/loaderStates'
import { SENTENCES } from '../loader/viewerSentences'
import { StageBoundary } from './stageBoundary'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

function Throws(): never {
  throw new Error('The stage threw.')
}

afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

/** What the box holds after a part was drawn inside the boundary, what the boundary said when it failed, and whether it asked why. */
function drawn(part: React.ReactNode, because: Unshown = 'no diagram'): { text: string; failed: unknown[][]; asked: boolean } {
  const failed = vi.fn()
  const why = vi.fn(() => because)
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(<StageBoundary why={why} failed={failed}>{part}</StageBoundary>))
  return { text: document.body.textContent, failed: failed.mock.calls, asked: why.mock.calls.length > 0 }
}

describe('the boundary round the stage', () => {
  it('shows what stands inside it while that draws, and asks nothing', () => {
    expect(drawn(<p>A drawing.</p>)).toEqual({ text: 'A drawing.', failed: [], asked: false })
  })

  it.each(['no diagram', 'no graphics'] as const)('shows the sentence of "%s" in the place of a stage that throws, and says the same word once', (because) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(drawn(<Throws />, because)).toEqual({ text: SENTENCES[because], failed: [[because]], asked: true })
  })
})
