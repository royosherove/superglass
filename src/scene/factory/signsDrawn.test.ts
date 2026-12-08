import { afterEach, describe, expect, it, vi } from 'vitest'
import namesDrawing from '../names/ShapeNames.tsx?raw'
import namesRule from '../names/nameRules.ts?raw'
import { noteSignsDrawn, signsDrawn, watchSignsDrawn } from './signsDrawn'

/** What the last drawing drew of the signs of "When", as the legend reads it. */

describe('the outcomes whose ring the last drawing drew', () => {
  afterEach(() => noteSignsDrawn([]))

  it('none until a drawing says some', () => {
    expect(signsDrawn()).toEqual([])
  })

  it('each once, in the table’s order whatever order the rings were drawn in; a name a person typed after them, by the alphabet', () => {
    noteSignsDrawn(['gaveUp', 'failed', 'escalated', 'passed', 'failed', 'changed', 'audited', 'passed'])
    expect(signsDrawn()).toEqual(['passed', 'changed', 'failed', 'gaveUp', 'audited', 'escalated'])
  })

  it('is the same object while the same rings are drawn, so that a reader can hold it against the last', () => {
    noteSignsDrawn(['failed', 'passed'])
    const first = signsDrawn()
    noteSignsDrawn(['passed', 'failed', 'passed'])
    expect(signsDrawn()).toBe(first)
    noteSignsDrawn(['passed'])
    expect(signsDrawn()).not.toBe(first)
  })

  it('tells whoever watches when the list becomes another one, and only then, until they stop', () => {
    const told = vi.fn()
    const stop = watchSignsDrawn(told)
    noteSignsDrawn(['failed'])
    expect(told).toHaveBeenCalledTimes(1)
    // The same rings again, in a drawing after it: nothing to tell.
    noteSignsDrawn(['failed'])
    expect(told).toHaveBeenCalledTimes(1)
    // A layer is hidden and its ring goes: the list is another one.
    noteSignsDrawn([])
    expect(told).toHaveBeenCalledTimes(2)
    stop()
    noteSignsDrawn(['passed'])
    expect(told).toHaveBeenCalledTimes(2)
  })

  it('a watcher that stops while it is told does not keep the others from hearing', () => {
    const heard = vi.fn()
    const stop = watchSignsDrawn(() => stop())
    const stopSecond = watchSignsDrawn(heard)
    noteSignsDrawn(['mixed'])
    expect(heard).toHaveBeenCalledTimes(1)
    stopSecond()
  })
})

describe('no name and no title moves for a sign (a title that gave way took the place of the name "Tool gateway")', () => {
  it('the readable names are laid out with no sign about: neither their rule nor their drawing reads where a sign stands', () => {
    for (const source of [namesRule, namesDrawing]) expect(source).not.toMatch(/signsDrawn|signRules|lineSigns/)
  })
})
