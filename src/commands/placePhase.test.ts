// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FIXTURE_PHASES, phasesFixture } from '../model/phasesFixture'
import type { NodeItem } from '../model/types'
import { useDoc } from '../store/docStore'
import { node, resetApp, ui } from './defs/testkit'
import { dropArmedShape } from './place'

/**
 * Return on an armed shape that joins nothing drops it on its own (./place.ts): the key /, a name, Return, Return
 * with nothing selected, or a tool's key and Return. While a phase is in hand the shape comes in with it, as one
 * pressed onto the stage does.
 */

const { today: TODAY, pilot: PILOT } = FIXTURE_PHASES
const takeInHand = (phase: string | null) => useDoc.getState().setPhaseForNew(phase)

/** Arms a queue as the list does and drops it from the keyboard: the shape that landed, which is then the selected one. */
function dropQueue(): NodeItem {
  ui().startPlacing({ concept: 'queue' })
  expect(dropArmedShape()).toBe(true)
  return node(ui().selection.nodeIds[0])
}

describe('an armed shape dropped on its own from the keyboard', () => {
  beforeEach(() => {
    resetApp(phasesFixture())
  })
  // The phase in hand is the store's and no drawing's: a new drawing does not put it down.
  afterEach(() => takeInHand(null))

  it('comes in with the phase in hand', () => {
    takeInHand(PILOT)
    expect(dropQueue().phase).toBe(PILOT)
  })

  it('is there from the first phase with no phase in hand, and with the first in hand', () => {
    for (const inHand of [null, TODAY]) {
      takeInHand(inHand)
      expect(dropQueue()).not.toHaveProperty('phase')
    }
  })
})
