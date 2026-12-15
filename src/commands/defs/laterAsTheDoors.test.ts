// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME, defaultShapeTheme } from '../../art/registry'
import { shapeAsOf } from '../../model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { applyShapeTheme } from '../../model/themes'
import type { ArchDocument, LaterShape, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { runCommand } from '../registry'
import { registerAllCommands } from './index'
import { node, resetApp, select } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())

/**
 * "The shape as of Pilot" and "the shape after Change shape" are one rule: the same change laid by a door of the
 * window and said by the shape for a later phase gives the same shape.
 */

const REVIEW = 'n_review'

/** "Review" as of Pilot where it says this change from Pilot on, without what it says of later phases. */
function asOfPilot(drawing: ArchDocument, change: LaterShape): Omit<NodeItem, 'later'> {
  const saying = structuredClone(drawing)
  saying.nodes[REVIEW].later = [change]
  const { later: _said, ...shape } = shapeAsOf(saying, saying.nodes[REVIEW], FIXTURE_PHASES.pilot)
  return shape
}

describe.each([
  ['the classic shape theme', CLASSIC_THEME],
  ['a shape theme with pictures', defaultShapeTheme()],
])('a shape that says a change from a later phase on, in %s', (_name, theme) => {
  const drawing = (): ArchDocument => applyShapeTheme(phasesFixture(), theme)

  it('is as of that phase the shape that "Change shape…" makes of it', () => {
    resetApp(drawing())
    useDoc.getState().becomeShape([REVIEW], { concept: 'database' })
    expect(node(REVIEW).concept).toBe('database')
    expect(asOfPilot(drawing(), { from: FIXTURE_PHASES.pilot, concept: 'database' })).toEqual(node(REVIEW))
  })

  it('is as of that phase the shape that "Change shape to …" makes of it', () => {
    resetApp(drawing())
    select([REVIEW])
    runCommand('style.shape.cylinder')
    expect([node(REVIEW).kind, node(REVIEW).concept]).toEqual(['cylinder', undefined])
    expect(asOfPilot(drawing(), { from: FIXTURE_PHASES.pilot, kind: 'cylinder' })).toEqual(node(REVIEW))
  })
})
