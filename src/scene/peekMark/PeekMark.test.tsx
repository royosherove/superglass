// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { drawing, wire } from '../../model/testing/drawing'
import { sayPeeked } from '../../peek/peeked'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { aReaderLooks } from '../readersStage'
import { PEEK_LINE_NAME, PeekMark } from './PeekMark'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

/** The lines that the mark draws, for want of a stage: each by its name. */
const drawn = vi.hoisted(() => [] as string[])
vi.mock('@react-three/drei', () => ({
  Line: ({ name }: { name: string }) => {
    drawn.push(name)
    return null
  },
}))

/** What is drawn for a shape that the small map of a mill points at, under that interface: the oven, which the mill leads to, unless another is said. */
function marks(appMode: 'basic' | 'factory', peeked = { shape: 'oven', connectors: ['flour'] }): string[] {
  drawn.length = 0
  useDoc.getState().setDocument(drawing(['mill', 'oven'], [wire('flour', 'mill', 'oven')]))
  useUI.setState({ appMode })
  sayPeeked(peeked)
  const root = createRoot(document.createElement('div'))
  act(() => root.render(<PeekMark />))
  act(() => root.unmount())
  return [...new Set(drawn)]
}

afterEach(() => sayPeeked(null))

describe('the mark of the shape that a small map points at', () => {
  it('is drawn on the stage of the app under AI factory, and not under Basic', () => {
    expect([marks('basic'), marks('factory')]).toEqual([[], [PEEK_LINE_NAME]])
  })

  it('is drawn under Basic on the stage of a reader', () => {
    aReaderLooks()
    expect(marks('basic')).toEqual([PEEK_LINE_NAME])
  })

  it('draws nothing, and throws nothing, for a shape and a connector that the stage does not have', () => {
    expect(marks('factory', { shape: 'silo', connectors: ['chaff'] })).toEqual([])
  })
})
