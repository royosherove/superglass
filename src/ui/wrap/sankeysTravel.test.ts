// @vitest-environment jsdom
import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select, toasts } from '../../commands/defs/testkit'
import { createDocument } from '../../model/defaults'
import { sankeysOf } from '../../model/sankey'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { forgetWraps, unwrapSelected, wrapShapes } from './commands'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())

const named = (label: string): ID => Object.values(doc().nodes).find((node) => node.label === label)!.id

/** One Sankey of two lines that do not touch, with a column for House. */
beforeEach(() => {
  forgetWraps()
  resetApp(
    applyOps(createDocument('Energy'), [
      { op: 'setSankey', id: 'flows', links: [{ from: 'Coal', to: 'Plant', value: 9 }, { from: 'Sun', to: 'Roof', value: 4 }, { from: 'Roof', to: 'House', value: 4 }] },
      { op: 'setSankey', sankey: 'flows', columns: { House: 3 } },
    ]).doc,
  )
})

it('the message after an Unwrap says that the Sankey which came out is one of its own, and one Undo takes it back', () => {
  const id = wrapShapes(['Sun', 'Roof', 'House'].map(named), { concept: 'step', label: 'Solar' }) as ID
  expect(toasts().at(-1)).not.toContain('Sankey')
  select([id])
  const before = doc()
  unwrapSelected()
  expect(sankeysOf(doc())).toHaveLength(2)
  expect(toasts().at(-1)).toContain('The Sankey that came with them is one of its own here.')
  useDoc.getState().undo()
  expect(doc()).toEqual(before)
})

it('the message after a wrap counts the column that went with a bar whose band crosses the edge', () => {
  wrapShapes(['House', 'Coal'].map(named), { concept: 'step', label: 'Mixed' })
  expect(toasts().at(-1)).toContain('1 column or place by hand of a bar is gone: a shape that is no bar of the Sankey any more keeps none.')
})

it('the message after a wrap counts the bands that are plain connectors now, beside the columns that went', () => {
  resetApp(applyOps(doc(), [{ op: 'setSankey', id: 'heat', links: [{ from: 'Boiler', to: 'Pipe', value: 5 }] }]).doc)
  const before = doc()
  wrapShapes(['Roof', 'House', 'Pipe'].map(named), { concept: 'step', label: 'Mixed' })
  expect(toasts().at(-1)).toContain('1 band of a Sankey is a plain connector now: ')
  expect(toasts()).toHaveLength(1)
  useDoc.getState().undo()
  expect(doc()).toEqual(before)
})
