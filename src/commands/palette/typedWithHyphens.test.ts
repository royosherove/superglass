// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../../store/docStore'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { reachOf } from '../../ui/find/drawingItems'
import { itemsFound } from '../../ui/find/useItemsFound'
import { typedKinds } from '../../ui/lean/shapeRows'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { paletteSearch } from './model'
import { withItems } from './onDrawing'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * A NAME TYPED WITH HYPHENS BETWEEN ITS WORDS (`readingsOf` of src/find/asOneWord.ts), on the real registry and on a few commands of its own: its row stands
 * where it stands with blanks, and what is written with a hyphen keeps its place.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface outlives a test: every other file of the folder reads the classic UI's list.
afterEach(() => chooseShell('full'))

const LISTS: readonly (readonly [shell: Shell, state: ListState])[] = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]

const c = (shape: string): string => `insert.concept.${shape}`

function listOf(shell: Shell, state: ListState): Command[] {
  chooseShell(shell)
  enter(state)
  return offered()
}

const command = (title: string, keywords?: string): Command => ({ id: title, title, group: 'Edit', run: () => {}, ...(keywords === undefined ? {} : { keywords }) })
const titles = (commands: readonly Command[], typed: string): string[] => listed(commands, typed).map((row) => row.command.title)

describe('a name typed with hyphens', () => {
  it.each(LISTS)('leads with the row that it leads with when typed with blanks, for anything and to add a shape (%s UI, %s)', (shell, state) => {
    const list = listOf(shell, state)
    const leads: Readonly<Record<string, string>> = { 'load-balancer': c('net-load-balancer'), 'zoom-to-fit': 'view.fit', 'auto-scaling': c('aws-auto-scaling'), 'API-gateway': c('gateway') }
    for (const toAddAShape of [false, true]) {
      expect(Object.fromEntries(Object.keys(leads).map((typed) => [typed, listed(list, typed, [], toAddAShape)[0]?.command.id]))).toEqual(leads)
    }
  })

  it.each(LISTS)('lists on the way to it what the words typed so far list (%s UI, %s)', (shell, state) => {
    const list = listOf(shell, state)
    const ids = (typed: string): string[] => listed(list, typed).map((row) => row.command.id)
    for (const [typed, blank] of [['load-', 'load'], ['load-b', 'load b'], ['load-balancer-', 'load balancer'], ['-load', 'load'], ['client-', 'client']]) expect(ids(typed), typed).toEqual(ids(blank))
  })

  it.each(LISTS)('is found in the shape list of the simple UI (%s UI, %s)', (shell, state) => {
    const list = listOf(shell, state)
    expect(typedKinds(list, 'load-balancer')[0]?.command.id).toBe(c('net-load-balancer'))
    expect(typedKinds(list, 'on-call-engineer')[0]?.command.id).toBe(c('on-call'))
  })

  it('has to hold every part, and parts no word at a slash or a dot', () => {
    const list = [command('Bake the rye bread'), command('Open recipes/rye.loaf')]
    expect(titles(list, 'rye-bread')).toEqual(['Bake the rye bread'])
    expect(titles(list, 'rye-cake')).toEqual([])
    expect(titles(list, 'rye/bread')).toEqual([])
    expect(titles(list, 'rye.bread')).toEqual([])
    expect(titles(list, 'recipes/rye.loaf')).toEqual(['Open recipes/rye.loaf'])
  })

  it('leads with what is written with the hyphen, and lists under it what has the words side by side', () => {
    const list = [command('Pop up the toast'), command('Close the pop-up'), command('Warm the toast', 'pop-up'), command('Popular bread, up to ten')]
    expect(titles(list, 'pop-up')).toEqual(['Close the pop-up', 'Warm the toast', 'Pop up the toast'])
  })

  it('takes no row of scattered letters where the words are found', () => {
    const list = [command('Bake: rye-, wheat- and oat bread'), command('A rye bread')]
    expect(titles(list, 'rye-bread')).toEqual(['A rye bread', 'Bake: rye-, wheat- and oat bread'])
    expect(paletteSearch(list, 'rye-bread').rows).not.toContainEqual(expect.objectContaining({ scattered: true }))
  })

  it('leads over a shape on the drawing of the same name, which is found too and stands under it', () => {
    const list = listOf('full', 'BASIC')
    const add = (label: string) => useDoc.getState().addNode({ layerId: useUI.getState().activeLayerId, x: 4000, z: 4000, label })
    add('Kill switch')
    add('Flour mill')
    const { doc } = useDoc.getState()
    const page = (typed: string) => withItems(listed(list, typed), itemsFound(doc, reachOf(doc), typed), typed).filter((row) => row.type !== 'heading')
    expect(page('kill-switch')[0]).toMatchObject({ command: { id: c('kill-switch') } })
    expect(page('kill-switch')).toContainEqual(expect.objectContaining({ type: 'drawing', found: expect.objectContaining({ item: expect.objectContaining({ name: 'Kill switch' }) }) }))
    for (const typed of ['flour-mill', 'find flour-mill']) expect(page(typed)[0], typed).toMatchObject({ type: 'drawing', found: { item: { name: 'Flour mill' } } })
  })
})
