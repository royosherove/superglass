import { afterEach, describe, expect, it, vi } from 'vitest'
import { layerInert, layerOutOfFocus, lineFaint, lineInert, loopFaint, shapeFaint, shapeInert } from './selectors'
import type { FaintState } from './selectors'
import { useUI } from './uiStore'

/** The one reader of "is it faint": the focus of layers and what stands out for a while, asked of a layer, a shape or a connector. */

const standing = (nodeIds: string[], edgeIds: string[] = []) => ({ nodeIds: new Set(nodeIds), edgeIds: new Set(edgeIds) })
const state = (focusLayerIds: string[] = [], standOut: FaintState['standOut'] = null, ghostLayerIds: string[] = []) => ({ focusLayerIds, standOut, ghostLayerIds })
const shape = (id: string, layerId = 'base') => ({ id, layerId })
const between = (source: string, target: string) => ({ source, target })
const startUi = useUI.getState()

afterEach(() => {
  vi.restoreAllMocks()
  useUI.setState(startUi, true)
})

describe('what is faint', () => {
  it('nothing, while no layer is in focus and nothing stands out', () => {
    const plain = state()
    expect(layerOutOfFocus(plain, 'base')).toBe(false)
    expect(shapeFaint(plain, shape('a'))).toBe(false)
    expect(lineFaint(plain, 'ab', between('base', 'upper'))).toBe(false)
    expect(loopFaint(plain, between('base', 'upper'))).toBe(false)
  })

  it('a layer that is not among the layers in focus, and every shape on it', () => {
    const focused = state(['upper'])
    expect(layerOutOfFocus(focused, 'base')).toBe(true)
    expect(layerOutOfFocus(focused, 'upper')).toBe(false)
    expect(shapeFaint(focused, shape('a', 'base'))).toBe(true)
    expect(shapeFaint(focused, shape('up', 'upper'))).toBe(false)
  })

  it('a shape that does not stand out while others do, on whatever layer', () => {
    const some = state([], standing(['a']))
    expect(shapeFaint(some, shape('a'))).toBe(false)
    expect(shapeFaint(some, shape('b'))).toBe(true)
    expect(shapeFaint(some, shape('up', 'upper'))).toBe(true)
  })

  it('a shape that stands out on a layer out of focus: the fainter of the two answers', () => {
    expect(shapeFaint(state(['upper'], standing(['a'])), shape('a', 'base'))).toBe(true)
  })

  it('a connector with either end on a layer out of focus', () => {
    const focused = state(['upper'])
    expect(lineFaint(focused, 'riser', between('base', 'upper'))).toBe(true)
    expect(lineFaint(focused, 'riser', between('upper', 'base'))).toBe(true)
    expect(lineFaint(focused, 'top', between('upper', 'upper'))).toBe(false)
  })

  it('a connector that does not stand out while others do, though both its shapes stand out', () => {
    const some = state([], standing(['a', 'b'], ['ab']))
    expect(lineFaint(some, 'ab', between('base', 'base'))).toBe(false)
    expect(lineFaint(some, 'ba', between('base', 'base'))).toBe(true)
  })

  it('a loop while anything stands out: a loop is no connector and stands in no set', () => {
    expect(loopFaint(state([], standing(['a', 'b'])), between('base', 'base'))).toBe(true)
    expect(loopFaint(state(['upper']), between('base', 'upper'))).toBe(true)
    expect(loopFaint(state(['upper']), between('upper', 'upper'))).toBe(false)
  })
})

describe('what ignores the pointer', () => {
  it('what is faint, and what the dive has made a ghost', () => {
    const ghost = state([], null, ['upper'])
    expect(layerInert(ghost, 'upper')).toBe(true)
    expect(layerInert(ghost, 'base')).toBe(false)
    expect(shapeInert(ghost, shape('up', 'upper'))).toBe(true)
    expect(shapeInert(state([], standing(['a'])), shape('b'))).toBe(true)
    expect(shapeInert(state([], standing(['a'])), shape('a'))).toBe(false)
    expect(lineInert(ghost, 'riser', between('base', 'upper'))).toBe(true)
    expect(lineInert(state([], standing([], ['ab'])), 'riser', between('base', 'base'))).toBe(true)
    expect(lineInert(state([], standing([], ['ab'])), 'ab', between('base', 'base'))).toBe(false)
  })
})

describe('what stands out for a while', () => {
  it('is nothing at the start, is kept as two sets, and ends with null', () => {
    expect(useUI.getState().standOut).toBeNull()
    useUI.getState().setStandOut({ nodeIds: ['a', 'b', 'a'], edgeIds: ['ab'] })
    expect([...useUI.getState().standOut!.nodeIds]).toEqual(['a', 'b'])
    expect([...useUI.getState().standOut!.edgeIds]).toEqual(['ab'])
    useUI.getState().setStandOut(null)
    expect(useUI.getState().standOut).toBeNull()
  })

  it('ending it where nothing stood out writes nothing: no shape is asked again', () => {
    const written = vi.fn()
    const stop = useUI.subscribe(written)
    useUI.getState().setStandOut(null)
    stop()
    expect(written).not.toHaveBeenCalled()
  })
})
