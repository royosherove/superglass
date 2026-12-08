// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { resetApp, select } from '../../commands/defs/testkit'
import { offered } from '../../commands/palette/tableStates'
import { listed } from '../../commands/palette/testkit'
import { phasesFixture } from '../../model/phasesFixture'
import { useUI } from '../../store/uiStore'

/*
 * The quick way to a shape's phase outside the view Phases: what a person types into the list of commands. The
 * list's table (src/commands/palette/firstRows.ts) has no state with phases, so the phrase is held here, on the
 * real registry, where the two commands can run.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** The words docs/phases.md teaches for it ("Say when a thing comes and goes"): “comes in” led to the card of what a shape is before these commands came. */
const TAUGHT = 'shape phase'

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

describe('the list of commands, a shape selected in Build on a drawing with phases', () => {
  it(`gives “${TAUGHT}” the commands of the two fields as its first two rows, neither greyed`, () => {
    resetApp(phasesFixture())
    useUI.setState({ appMode: 'factory', factoryView: 'build' })
    select(['n_reviewer_agent'])
    const rows = listed(offered(), TAUGHT).slice(0, 2)
    expect(rows.map((row) => `${row.command.id}${row.enabled ? '' : ' (greyed)'}`)).toEqual(['phase.comesIn', 'phase.leaves'])
  })
})
