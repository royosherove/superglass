// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ItemsFound } from '../../commands/palette/onDrawing'
import { doc, resetApp } from '../../commands/defs/testkit'
import { NOTHING_WORN } from '../../factory/story/looksAt'
import { findItems } from '../../find/find'
import { thereIn } from '../../model/phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixtureTurned } from '../../model/phasesFixture'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { wearOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { choiceList } from '../connectTo/choices'
import { asked } from '../connectTo/asks'
import { itemsOf, reachOf, whyOutOfHand } from './drawingItems'
import { itemsFound, useItemsFound } from './useItemsFound'

/*
 * The finder while a phase is in hand: a shape that has another name from "Pilot" on is found and said by the
 * name that the stage draws, and is found by the name it starts with too.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const REVIEW = FIXTURE_TURNED.shape

const hold = (phase: ID): void => {
  const { shapes, gone } = thereIn(doc(), phase, null)
  useUI.getState().holdPhase({ phase, shapes, gone })
}

const listed = (found: ItemsFound): string[] => found.rows.map(({ says }) => [says.name, says.also].filter(Boolean).join(', also: '))
const list = (typed: string): string[] => listed(itemsFound(doc(), reachOf(doc()), typed))

beforeEach(() => {
  const drawing = phasesFixtureTurned()
  drawing.nodes[REVIEW].label = 'Review'
  drawing.nodes[REVIEW].later = [{ from: FIXTURE_PHASES.pilot, label: 'Second look' }]
  resetApp(drawing)
})
afterEach(() => {
  wearOnStage(NOTHING_WORN)
  useUI.getState().holdPhase(null)
})

describe('the finder under a phase that draws a shape by another name', () => {
  it('finds it by the name that is drawn and by the name it starts with, and says the one that is drawn', () => {
    hold(FIXTURE_PHASES.pilot)
    expect(list('second look')).toEqual(['Second look'])
    expect(list('review')).toContain('Second look, also: Review')
    expect(list('review')).not.toContain('Review')
  })

  it('finds it by the name it starts with alone in an earlier phase and where no phase is in hand', () => {
    expect([list('second look'), list('review').includes('Review')]).toEqual([[], true])
    hold(FIXTURE_PHASES.today)
    expect([list('second look'), list('review').includes('Review')]).toEqual([[], true])
  })

  it('gathers a drawing once for each phase', () => {
    const atRest = itemsOf(doc())
    hold(FIXTURE_PHASES.pilot)
    const underPilot = itemsOf(doc())
    expect(underPilot).not.toBe(atRest)
    expect(itemsOf(doc())).toBe(underPilot)
    useUI.getState().holdPhase(null)
    expect(itemsOf(doc())).toBe(atRest)
    hold(FIXTURE_PHASES.pilot)
    expect(itemsOf(doc())).toBe(underPilot)
  })

  it('does not look for a name that a step of a story gives', () => {
    wearOnStage(new Map([[REVIEW, { label: 'Held for a check' }]]))
    expect(list('held')).toEqual([])
    expect(list('review')).toContain('Review')
  })

  it('says why a shape is out of hand by the name that is drawn', () => {
    hold(FIXTURE_PHASES.pilot)
    useDoc.getState().updateLayer(doc().nodes[REVIEW].layerId, { locked: true })
    expect(whyOutOfHand(doc(), REVIEW, reachOf(doc())(REVIEW))?.why).toContain('Second look')
  })

  it('lists it in “Go to” by the name that is drawn', () => {
    hold(FIXTURE_PHASES.pilot)
    const { listing } = asked('shapeByName', doc(), undefined, false)!
    expect(choiceList(listing, 'second').rows.map((row) => row.name)).toEqual(['Second look'])
    expect(findItems(listing.index, 'second', { limit: 5, away: () => false }).total).toBe(1)
  })
})

describe('an open list of commands', () => {
  let root: Root | null = null
  let found: ItemsFound | null = null
  afterEach(() => act(() => root?.unmount()))

  it('says the names of the phase that is taken in hand under it', () => {
    function Probe(): null {
      found = useItemsFound('second', false)
      return null
    }
    root = createRoot(document.createElement('div'))
    act(() => root!.render(<Probe />))
    expect(listed(found!)).toEqual([])
    act(() => hold(FIXTURE_PHASES.pilot))
    expect(listed(found!)).toEqual(['Second look'])
    act(() => hold(FIXTURE_PHASES.today))
    expect(listed(found!)).toEqual([])
  })
})
