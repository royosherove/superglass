// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { serializeDocument } from '../model/validate'
import { useDoc } from './docStore'
import { switchWireframe, useWireframe } from './wireframeOn'

afterEach(() => {
  useWireframe.setState(useWireframe.getInitialState(), true)
  vi.restoreAllMocks()
})

/** The text of the drawing on the page, as a save writes it. */
const saved = (): string => serializeDocument(useDoc.getState().doc)

describe('the wireframe of the page', () => {
  it('is off when the page loads', () => {
    expect(useWireframe.getInitialState()).toEqual({ on: false })
    expect(useWireframe.getState().on).toBe(false)
  })

  it('is turned by one step, which answers how it stands, and stands as before after two', () => {
    const before = useWireframe.getState()
    expect(switchWireframe()).toBe(true)
    expect(useWireframe.getState().on).toBe(true)
    expect(switchWireframe()).toBe(false)
    expect(useWireframe.getState()).toEqual(before)
  })

  it('is no word of the drawing: a save writes the same text with it on and off, and Undo has no step of it', () => {
    const off = saved()
    const steps = useDoc.getState().past.length
    switchWireframe()
    expect(saved()).toBe(off)
    expect(useDoc.getState().past).toHaveLength(steps)
  })

  it('writes nothing to what the browser keeps', () => {
    const writes = [vi.spyOn(Storage.prototype, 'setItem'), vi.spyOn(Storage.prototype, 'removeItem')]
    switchWireframe()
    switchWireframe()
    for (const write of writes) expect(write).not.toHaveBeenCalled()
  })
})
