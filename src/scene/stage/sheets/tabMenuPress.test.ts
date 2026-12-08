// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { noteMenuPress, setTabUnderPointer, takeMenuPress } from './tabHit'

/**
 * A press of the other button on a layer's name tab asks for that layer's own menu (a right click on a
 * layer's name on the stage can hide the layer): which tab the press went down on is
 * kept until the stage, which opens the menu a moment after the button has come up, has asked, and no longer
 * than that: a menu that is asked for later is not that tab's.
 */

describe('the tab the other button went down on', () => {
  /** A press anywhere, as the window hears it before the stage does. */
  const pressAnywhere = () => window.dispatchEvent(new Event('pointerdown'))
  /** The button comes up, anywhere. */
  const letGo = () => window.dispatchEvent(new Event('pointerup'))

  beforeEach(() => {
    vi.useFakeTimers()
    pressAnywhere()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('none while no tab was pressed with it', () => {
    expect(takeMenuPress()).toBeNull()
  })

  it('that tab, also once it has let go of the pointer for the camera\'s drag', () => {
    setTabUnderPointer('middle', true)
    noteMenuPress('middle')
    setTabUnderPointer('middle', false)
    expect(takeMenuPress()).toBe('middle')
  })

  it('still that tab as the button comes up: the stage opens its menu in the turn after', () => {
    noteMenuPress('middle')
    letGo()
    expect(takeMenuPress()).toBe('middle')
  })

  it('answered once: the menu that the press opened has had it, and the next menu is not that tab\'s', () => {
    noteMenuPress('middle')
    takeMenuPress()
    expect(takeMenuPress()).toBeNull()
  })

  it('forgotten when the press is over and no menu asked: it became the camera\'s drag', () => {
    noteMenuPress('middle')
    letGo()
    vi.runAllTimers()
    expect(takeMenuPress()).toBeNull()
  })

  it('still that tab for the stage after an earlier press whose button never came up: what goes with a press is that press', () => {
    let asked: string | null = null
    noteMenuPress('lower')
    pressAnywhere()
    // The stage follows the new press before the tab hears of it, and asks in the turn after the button comes up.
    window.addEventListener('pointerup', () => window.setTimeout(() => (asked = takeMenuPress()), 0), { capture: true, once: true })
    noteMenuPress('middle')
    letGo()
    vi.runAllTimers()
    expect(asked).toBe('middle')
  })

  it('no longer that tab after the next press anywhere', () => {
    noteMenuPress('middle')
    pressAnywhere()
    expect(takeMenuPress()).toBeNull()
  })
})
