// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, node, resetApp, select } from '../../commands/defs/testkit'
import type { ExplanationBlock } from '../../model/types'
import { buildContextMenu } from '../../scene/overlay/contextMenu'
import { actions, rowNamed } from '../../scene/overlay/menuTestkit'
import { useDoc } from '../../store/docStore'
import type { MenuActionItem } from '../kit'
import { rowLabel, sameRows } from './same'
import type { SameRow } from './same'
import { sameHint, USE_FOR } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * "Use this explanation for" in the right-click menu of a shape, on the commands' small document: a row that
 * would take another shape's own words says so under its name, as the side panel's button and the list of
 * commands do, so that a person knows it before the press wherever the row stands.
 */

const text = (words: string): ExplanationBlock[] => [{ block: 'text', runs: [{ text: words }] }]

/** Shape a shows an explanation and is selected: the ways of being the same as it, by shape. */
function explainA(): void {
  useDoc.getState().explain(['a'], [], { id: 'x_1', blocks: text('Writes the change.') })
  select(['a'])
}
const sameShape = (): SameRow => sameRows(doc(), node('a'))!.rows.find((row) => row.by === 'shape')!

/** The rows under "Use this explanation for" in the right-click menu of shape a. */
function rowsOfTheMenu(): MenuActionItem[] {
  const menu = buildContextMenu({ type: 'node', id: 'a' }, { x: 400, y: 300 })
  return actions(rowNamed(menu, USE_FOR)?.submenu ?? [])
}

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
  explainA()
})

describe('a row of "Use this explanation for" in the right-click menu', () => {
  it('says under its name that another shape’s own words would be replaced', () => {
    useDoc.getState().explain([sameShape().pending[0]], [], { id: 'x_2', blocks: text('Words of its own.') })
    const row = sameShape()
    expect(row.replaces).toBe(1)
    const inMenu = rowsOfTheMenu().find((item) => item.label === rowLabel(row))
    expect(inMenu?.description).toBe(sameHint(row.pending.length, 1))
    expect(inMenu?.description).toMatch(/^Replaces what 1 of them shows\. /)
  })

  it('says nothing under its name where no words would go: the number is in the name', () => {
    expect(sameShape().replaces).toBe(0)
    expect(rowsOfTheMenu()).toHaveLength(4)
    for (const item of rowsOfTheMenu()) expect(item.description, item.label).toBeUndefined()
  })
})

describe('what a row of "the same" would do, as one sentence', () => {
  it('says "shows" of one shape and "show" of several', () => {
    expect(sameHint(2, 1)).toBe('Replaces what 1 of them shows. 2 shapes would show it too')
    expect(sameHint(3, 2)).toBe('Replaces what 2 of them show. 3 shapes would show it too')
    expect(sameHint(1, 0)).toBe('1 shape would show it too')
  })
})
