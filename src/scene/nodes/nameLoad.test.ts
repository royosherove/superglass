import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NOTHING_WORN } from '../../factory/story/looksAt'
import { FREEHAND_NAMES, freehandNames, freehandSet } from '../../freehand/on'
import { createDocument, createNode } from '../../model/defaults'
import { thereIn } from '../../model/phases'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { wearOnStage, withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { penSeedOfName } from '../names/nameByPen'
import { nameLoadNow } from './nameLoad'

/*
 * What the names of the stage weigh by the pen, for the larger copies of small names: the names as they are drawn,
 * which a phase or a step of a story may make longer than the file has them.
 */

const TODAY = 'ph_today'
const PILOT = 'ph_pilot'
const HEAVY = 'Bakery'.repeat(34).slice(0, 200)
const IDS = Array.from({ length: 200 }, (_, k) => `n${k}`)

/** How many of the shapes have a larger copy by the pen, as the stage stands. */
function byPen(): number {
  const load = nameLoadNow(null)
  const { nodes } = withShapesOnStage(useDoc.getState().doc)
  return IDS.filter((id) => penSeedOfName(load, { node: nodes[id], drawnAt: 15, wrapAt: 4000, ink: '#111111', ground: '#ffffff' }) !== undefined).length
}

/** A press on a phase, as the window makes it. */
function hold(phase: ID): void {
  const { shapes, gone } = thereIn(useDoc.getState().doc, phase, null)
  useUI.getState().holdPhase({ phase, shapes, gone })
}

/** Two hundred shapes with a short name, each with a name of two hundred signs from a later phase on where `later` says so. */
function draw(later: boolean): void {
  const doc = createDocument('Bakery')
  doc.settings.shapeTheme = freehandSet() ?? ''
  doc.phases = [
    { id: TODAY, name: 'Today' },
    { id: PILOT, name: 'Pilot' },
  ]
  for (const [k, id] of IDS.entries()) {
    doc.nodes[id] = createNode({ id, kind: 'box', x: (k % 20) * 200, z: Math.floor(k / 20) * 140, layerId: doc.layers[0].id, label: 'Oven' })
    if (later) doc.nodes[id].later = [{ from: PILOT, label: HEAVY }]
  }
  useDoc.getState().setDocument(doc)
}

describe('what the names of the stage weigh for their larger copies', () => {
  beforeEach(() => useUI.getState().holdPhase(null))
  afterEach(() => {
    useUI.getState().holdPhase(null)
    wearOnStage(NOTHING_WORN)
  })

  it('is what a phase makes of them: no copy is by the pen while names too heavy for it hold the stage', () => {
    draw(true)
    expect(byPen()).toBe(200)
    hold(PILOT)
    expect(freehandNames(withShapesOnStage(useDoc.getState().doc))).toBeGreaterThan(FREEHAND_NAMES)
    expect(byPen()).toBe(0)
    hold(TODAY)
    expect(byPen()).toBe(200)
  })

  it('is what a step of a story makes of them', () => {
    draw(false)
    expect(byPen()).toBe(200)
    wearOnStage(new Map(IDS.map((id) => [id, { label: HEAVY }])))
    expect(byPen()).toBe(0)
    wearOnStage(NOTHING_WORN)
    expect(byPen()).toBe(200)
  })
})
