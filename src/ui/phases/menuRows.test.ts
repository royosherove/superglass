// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { GRADIENT_COMMAND } from '../../commands/defs/gradientWords'
import { PICTURE_FILL_COMMAND } from '../../commands/defs/pictureFillWords'
import { resetApp, select } from '../../commands/defs/testkit'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixtureMoved } from '../../model/phasesFixture'
import type { ID } from '../../model/types'
import { buildContextMenu } from '../../scene/overlay/contextMenu'
import { leafIds, rowsUnder } from '../../scene/overlay/menuTestkit'
import { MORE } from '../../scene/overlay/shapeMenuWords'
import { useUI } from '../../store/uiStore'
import type { AppMode } from '../../store/uiStore'
import { laterRows } from './menuRows'
import { TITLES } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/* The two rows of a shape that changes in a later phase: each stands under "More" only where its command can run. */

const REVIEW = FIXTURE_MOVED.shape
const { today: TODAY, pilot: PILOT } = FIXTURE_PHASES
const AT = { x: 0, y: 0 }
const [TAKE_BACK, SAME] = ['phase.takeBack', 'phase.same']

beforeAll(() => registerAllCommands())

/** The menu of this shape, with a phase shown as a press shows it, or none. */
function menuOf(shape: ID, phase: ID | null, appMode: AppMode) {
  resetApp(phasesFixtureMoved())
  useUI.setState({ appMode })
  pressPhase(phase)
  select([shape])
  return buildContextMenu({ type: 'node', id: shape }, AT)
}

describe.each<AppMode>(['factory', 'basic'])('the rows of a shape that changes in a later phase, in %s', (appMode) => {
  const mine = (shape: ID, phase: ID | null) => leafIds(rowsUnder(menuOf(shape, phase, appMode), MORE)).filter((id) => id === TAKE_BACK || id === SAME)

  it('are both there, by the titles of their commands, on a shape that changes in the phase shown', () => {
    expect(mine(REVIEW, PILOT)).toEqual([TAKE_BACK, SAME])
    expect(laterRows(AT).map((row) => [row.type, 'label' in row && row.label, 'disabled' in row && row.disabled])).toEqual([
      [undefined, TITLES.takeBack, false],
      [undefined, TITLES.same, false],
    ])
  })

  it('are the second alone where the shape changes in a later phase than the one shown, and with no phase shown', () => {
    expect(mine(REVIEW, TODAY)).toEqual([SAME])
    expect(mine(REVIEW, null)).toEqual([SAME])
  })

  it('are left out, not greyed, on a shape that is the same in every phase: the menu is the menu without them', () => {
    expect(mine('n_ticket', PILOT)).toEqual([])
    expect(laterRows(AT)).toEqual([])
    // A ticket takes a picture on its top and a gradient on its fill, and a reviewer neither: those two rows are the kind of the shape, not its phases.
    expect(leafIds(menuOf(REVIEW, PILOT, appMode)).filter((id) => id !== TAKE_BACK && id !== SAME)).toEqual(
      leafIds(menuOf('n_ticket', PILOT, appMode)).filter((id) => id !== PICTURE_FILL_COMMAND && id !== GRADIENT_COMMAND),
    )
    expect(leafIds(menuOf('n_ticket', PILOT, appMode))).toEqual(expect.arrayContaining([PICTURE_FILL_COMMAND, GRADIENT_COMMAND]))
  })
})
