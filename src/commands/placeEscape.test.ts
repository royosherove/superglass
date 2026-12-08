// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { attachInteraction } from '../scene/interaction/controller'
import { useUI } from '../store/uiStore'
import { resetApp, select, ui } from './defs/testkit'
import { isArmed } from './place'

/**
 * The Esc key while a shape is armed is the stage's: it takes the key before any command hears it
 * (`onKeyDown` in scene/interaction/controller.ts). Here the real stage and real key events, with the rule of
 * ./place.ts behind them: the first Esc lets go of the shape in hand, the second puts the tool down.
 */

let detach = () => {}

beforeEach(() => {
  resetApp()
  detach = attachInteraction(document.createElement('div'))
})

afterEach(() => detach())

/** Esc pressed with nothing in focus and no pointer down. */
function esc(): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })
  document.body.dispatchEvent(event)
  return event
}

describe('Esc on the stage with a shape armed', () => {
  it('where Enter would join, first lets go of the shape in hand and keeps the armed one; the second Esc puts the tool down', () => {
    select(['c'])
    ui().startPlacing({ concept: 'queue' })
    const first = esc()
    expect(ui().selection.nodeIds).toEqual([])
    expect(isArmed()).toBe(true)
    // The stage keeps the key: no command goes on to do something else with it.
    expect(first.defaultPrevented).toBe(true)
    esc()
    expect(isArmed()).toBe(false)
    expect(ui().tool).toBe('select')
  })

  it('where Enter would not join, puts the tool down at once and leaves the selection as it was', () => {
    const cases: Array<() => void> = [
      () => (select(['a', 'b']), ui().startPlacing({ concept: 'queue' })),
      () => (select(['c']), ui().startPlacing({ kind: 'zone' })),
      () => (select(['c']), ui().startPlacing({ kind: 'box', keep: true })),
      () => (useUI.setState({ appMode: 'basic' }), select(['c']), ui().startPlacing({ concept: 'queue' })),
    ]
    for (const given of cases) {
      given()
      const selected = ui().selection.nodeIds
      esc()
      expect(isArmed()).toBe(false)
      expect(ui().selection.nodeIds).toEqual(selected)
    }
  })
})
