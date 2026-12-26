// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { registerEveryCommand } from '../defs/everyCommand'
import { select } from '../defs/testkit'
import type { ListState } from './firstRows'
import { leadsTo } from './packLeads'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * WHERE THE TWO ROWS OF “Icons as outlines” STAND IN THE LIST OF COMMANDS, in AI factory and in Basic, with an icon tile selected and with
 * nothing selected. Typed towards their own title, or as an outline of icons in either order, they lead: the row of the selection where it
 * can run, else the row of the whole drawing. What led before they came leads still: “icons as” is “Icons as made”, the typings of one
 * colour are “Icons in one colour”, and a word of an icon or of an outline alone leads with a row that is none of the two.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

const OUTLINE = 'look.icons.outline'
const OUTLINE_ALL = 'look.icons.outline.all'
const STATES: readonly ListState[] = ['B0', 'BASIC']
const SELECTIONS: readonly [what: string, aTile: boolean][] = [
  ['an icon tile selected', true],
  ['nothing selected', false],
]

/** The example of the state on the stage, with one icon tile more, selected or not. */
function stage(state: ListState, aTileSelected: boolean): void {
  enter(state)
  useDoc.getState().apply((draft) => {
    draft.nodes.lantern = createNode({ id: 'lantern', layerId: draft.layers[0].id, concept: 'database', theme: 'tiles' })
  })
  select(aTileSelected ? ['lantern'] : [])
}

/** The first row for a typing, and the row that Enter runs: the first, or the first that can run where the first is greyed. */
const led = (typed: string): { first?: string; to?: string } => {
  const { first, to } = leadsTo(offered(), typed, false)
  return { first: first?.id, to: to?.id }
}

describe.each(STATES)('the two rows of “Icons as outlines” in the list of commands, in the state %s', (state) => {
  describe.each(SELECTIONS)('with %s', (_what, aTile) => {
    it.each(['icons as o', 'icons as out', 'icons as outlines', 'outline icons', 'icon outline'])('“%s” leads with the row of the selection, and Enter runs the row that can run', (typed) => {
      stage(state, aTile)
      expect(led(typed)).toEqual({ first: OUTLINE, to: aTile ? OUTLINE : OUTLINE_ALL })
    })

    it('“icons as outlines whole” leads with the row of the whole drawing', () => {
      stage(state, aTile)
      expect(led('icons as outlines whole')).toEqual({ first: OUTLINE_ALL, to: OUTLINE_ALL })
    })

    it('“icons as” leads with “Icons as made”, as before the two rows came', () => {
      stage(state, aTile)
      expect(led('icons as')).toEqual({ first: 'look.icons.made', to: aTile ? 'look.icons.made' : 'look.icons.made.all' })
    })

    it.each(['icons in', 'mono icons', 'monochrome'])('“%s” leads with “Icons in one colour”, as before the two rows came, and Enter runs neither of the two', (typed) => {
      stage(state, aTile)
      const { first, to } = led(typed)
      expect(first).toBe('look.icons.mono')
      expect([OUTLINE, OUTLINE_ALL]).not.toContain(to)
    })

    it.each(['icons', 'icon', 'tiles', 'tile', 'my icons', 'mono', 'outline', 'outlines'])('“%s” alone leads with a row that is none of the two', (typed) => {
      stage(state, aTile)
      const { first, to } = led(typed)
      expect([OUTLINE, OUTLINE_ALL]).not.toContain(first)
      expect([OUTLINE, OUTLINE_ALL]).not.toContain(to)
    })

    it('“outlines” alone leads with the neon look of a drawing, which it found before the two rows came, and the row of the selection stands right under it', () => {
      stage(state, aTile)
      expect(listed(offered(), 'outlines').slice(0, 3).map((row) => row.command.id)).toEqual(['look.drawing.neon', OUTLINE, OUTLINE_ALL])
    })
  })
})
