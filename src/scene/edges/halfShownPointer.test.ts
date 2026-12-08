// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'

const door = vi.hoisted(() => ({ showShape: vi.fn(() => true) }))
vi.mock('../../ui/neighbours/shows', () => door)

import { interaction } from '../interaction'
import { halfShownHandlers, pointedHalfShown } from './halfShownPointer'

/**
 * The pointer on a connector of which one end is shown: which one it is on, and what a press there does. The
 * door that shows a shape stands in; the press is the interaction module's `takePress`, held by a stand-in that
 * says what it was handed.
 */

const PRESS = {} as ThreeEvent<PointerEvent>
const ab = halfShownHandlers('ab', 'b')
const cd = halfShownHandlers('cd', 'd')
const AT_REST = { hoveredNodeId: null, tool: 'select', gesture: null, panHeld: false } as const

let taken: Array<() => void>

beforeEach(() => {
  taken = []
  useUI.setState(AT_REST)
  vi.spyOn(interaction, 'takePress').mockImplementation((_event, onClick) => {
    taken.push(() => onClick?.({} as Parameters<NonNullable<typeof onClick>>[0]))
    return true
  })
})

afterEach(() => {
  ab.leave()
  cd.leave()
  useUI.setState(AT_REST)
  door.showShape.mockClear()
  vi.restoreAllMocks()
})

describe('the half-shown connector the pointer is on', () => {
  it('is said from the enter of its target to its leave', () => {
    expect(pointedHalfShown()).toBeNull()
    ab.enter()
    expect(pointedHalfShown()).toBe('ab')
    ab.leave()
    expect(pointedHalfShown()).toBeNull()
  })

  it('is the one entered last, and the leave of another does not take the word from it', () => {
    ab.enter()
    cd.enter()
    ab.leave()
    expect(pointedHalfShown()).toBe('cd')
  })

  it('is none while a shape has the pointer: a shape that such a line crosses keeps its click', () => {
    ab.enter()
    useUI.setState({ hoveredNodeId: 'a' })
    expect(pointedHalfShown()).toBeNull()
    useUI.setState({ hoveredNodeId: null })
    expect(pointedHalfShown()).toBe('ab')
  })

  it('is none while a press there would not be a click of its own: another tool, a drag in hand, a held pan', () => {
    ab.enter()
    for (const busy of [{ tool: 'connect' }, { gesture: 'marquee' }, { panHeld: true }] as const) {
      useUI.setState(busy)
      expect(pointedHalfShown()).toBeNull()
      useUI.setState(AT_REST)
    }
    expect(pointedHalfShown()).toBe('ab')
  })

  it('is never the interaction module’s hovered connector', () => {
    ab.enter()
    expect(useUI.getState().hoveredEdgeId).toBeNull()
  })
})

describe('a press on a half-shown connector', () => {
  it('is taken by the one the pointer is on, as a click that shows the shape at the end that is not shown', () => {
    ab.enter()
    ab.down(PRESS)
    expect(interaction.takePress).toHaveBeenCalledTimes(1)
    expect(vi.mocked(interaction.takePress).mock.calls[0][0]).toBe(PRESS)
    // Nothing is shown by the press itself: by the click, when the press is let go where it went down.
    expect(door.showShape).not.toHaveBeenCalled()
    taken[0]()
    expect(door.showShape).toHaveBeenCalledWith('b')
  })

  it('is left alone by any other: it goes on to what lies behind', () => {
    ab.enter()
    cd.down(PRESS)
    expect(interaction.takePress).not.toHaveBeenCalled()
    useUI.setState({ hoveredNodeId: 'a' })
    ab.down(PRESS)
    expect(interaction.takePress).not.toHaveBeenCalled()
    expect(door.showShape).not.toHaveBeenCalled()
  })
})
