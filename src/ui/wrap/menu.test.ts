// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select, ui } from '../../commands/defs/testkit'
import { rowOfCommand } from '../groups/barMenuTestkit'
import { forgetWraps } from './commands'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())

beforeEach(() => {
  forgetWraps()
  resetApp()
})

describe('Wrap and Unwrap in the menu View', () => {
  it('stand there by their titles with no key beside them, and Wrap runs from its row', () => {
    select(['a', 'b'])
    const wrap = rowOfCommand('view', 'diagram.wrap')
    const unwrap = rowOfCommand('view', 'diagram.unwrap')
    expect(wrap).toMatchObject({ label: 'Wrap the selection in a new shape', disabled: false })
    expect(unwrap).toMatchObject({ label: 'Unwrap this shape', disabled: true })
    expect([wrap?.shortcut, unwrap?.shortcut]).toEqual([undefined, undefined])
    wrap?.onSelect?.()
    expect(ui().dialog).toBe('wrap')
  })
})
