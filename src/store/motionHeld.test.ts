// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { serializeDocument } from '../model/validate'
import { useDoc } from './docStore'
import { motionIsHeld, switchMotionHeld, useMotionHeld } from './motionHeld'
import { useUI } from './uiStore'

afterEach(() => {
  useMotionHeld.setState(useMotionHeld.getInitialState(), true)
  vi.restoreAllMocks()
})

/** The text of the drawing on the page, as a save writes it. */
const saved = (): string => serializeDocument(useDoc.getState().doc)
/** How many keys the browser keeps for the page, in both of its memories. */
const keysKept = (): number => localStorage.length + sessionStorage.length

describe('the switch that holds what moves on the page', () => {
  it('lets the lines move when the page loads', () => {
    expect(useMotionHeld.getInitialState()).toEqual({ held: false })
    expect(motionIsHeld()).toBe(false)
  })

  it('is turned by one step, which answers how it stands, and stands as before after two', () => {
    const before = useMotionHeld.getState()
    expect(switchMotionHeld()).toBe(true)
    expect(motionIsHeld()).toBe(true)
    expect(switchMotionHeld()).toBe(false)
    expect(useMotionHeld.getState()).toEqual(before)
  })

  it('tells a listener each time it turns', () => {
    const heard: boolean[] = []
    const stop = useMotionHeld.subscribe((now) => void heard.push(now.held))
    switchMotionHeld()
    switchMotionHeld()
    stop()
    switchMotionHeld()
    expect(heard).toEqual([true, false])
  })

  it('is no word of the drawing: the drawing is the same object, a save writes the same text and Undo has no step of it', () => {
    const drawing = useDoc.getState().doc
    const text = saved()
    const steps = useDoc.getState().past.length
    switchMotionHeld()
    expect(useDoc.getState().doc).toBe(drawing)
    expect(saved()).toBe(text)
    expect(useDoc.getState().past).toHaveLength(steps)
    switchMotionHeld()
    expect(useDoc.getState().doc).toBe(drawing)
    expect(saved()).toBe(text)
    expect(useDoc.getState().past).toHaveLength(steps)
  })

  it('writes nothing into the store of the page and nothing to what the browser keeps', () => {
    const page = useUI.getState()
    const kept = keysKept()
    const writes = [vi.spyOn(Storage.prototype, 'setItem'), vi.spyOn(Storage.prototype, 'removeItem')]
    switchMotionHeld()
    switchMotionHeld()
    for (const write of writes) expect(write).not.toHaveBeenCalled()
    expect(useUI.getState()).toBe(page)
    expect(keysKept()).toBe(kept)
  })
})
