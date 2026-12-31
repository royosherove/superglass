// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { COMMANDS, INSIDE_SHAPES, MORE_COMMANDS, ON_THIS_DRAWING } from '../../find/words'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { reachOf } from '../../ui/find/drawingItems'
import { itemsFound } from '../../ui/find/useItemsFound'
import { registerEveryCommand } from '../defs/everyCommand'
import { resetApp } from '../defs/testkit'
import { getCommand } from '../registry'
import { paletteSearch } from './model'
import { isItemRow, withItems, withShapesByWords } from './onDrawing'
import type { DrawingItemRow, ListRow } from './onDrawing'
import { ON_DRAWING_ROWS } from './onDrawingRows'
import type { OnDrawingRow } from './onDrawingRows'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * THE TABLE OF WHAT IS ON THE DRAWING (./onDrawingRows.ts) on the real registry: every command of the app and
 * of the five views, each row on its drawing and in its state. One test a row, named by what is typed.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

/** Puts the row's drawing on the stage in the row's state, with what the row adds and hides. */
function stage(row: OnDrawingRow): void {
  if (row.sample === undefined) enter(row.state)
  else {
    resetApp(loadSample(row.sample)!)
    if (row.state === 'BASIC') useUI.getState().setAppMode('basic')
  }
  const layerId = useUI.getState().activeLayerId
  ;(row.added ?? []).forEach((label, at) => void useDoc.getState().addNode({ layerId, x: 4000 + at * 300, z: 4000, label }))
  const hidden = useDoc.getState().doc.layers.find((layer) => layer.name === row.hidden)
  if (row.hidden !== undefined) useDoc.getState().updateLayer(hidden!.id, { visible: false })
}

/** The page's list for what was typed: the commands with what is on the drawing. */
function pageFor(typed: string): ListRow[] {
  const { doc } = useDoc.getState()
  const { rows, byWords } = paletteSearch(offered(), typed)
  return withShapesByWords(withItems(rows, itemsFound(doc, reachOf(doc), typed), typed), byWords)
}

const items = (rows: readonly ListRow[]): DrawingItemRow[] => rows.flatMap((row) => (row.type === 'drawing' && isItemRow(row) ? [row] : []))

describe('the table of what is typed and who leads, a command or what is on the drawing', () => {
  it.each(ON_DRAWING_ROWS)('“$typed” in $state ($sample): $rule', (row) => {
    stage(row)
    const rows = pageFor(row.typed)
    const first = rows.find((one) => one.type !== 'heading')
    expect(items(rows).map((item) => item.says.name)).toEqual(row.items)
    if (row.leads === 'item') {
      expect(first?.type === 'drawing' && isItemRow(first) ? first.says.name : first?.type).toBe(row.first)
      expect(first?.type === 'drawing' && isItemRow(first) && first.found.away).toBe(false)
    } else {
      expect(first?.type === 'command' ? first.command.id : first?.type).toBe(row.first)
      expect(first?.type === 'command' && !first.enabled).toBe(row.greyed ?? false)
    }
  })

  it.each(ON_DRAWING_ROWS)('“$typed” in $state ($sample): the commands are the list’s own, whole and in its order', (row) => {
    stage(row)
    const commands = pageFor(row.typed).flatMap((one) => (one.type === 'command' ? [one.command.id] : []))
    expect(commands).toEqual(listed(offered(), row.typed).map((one) => one.command.id))
  })

  it('says each typing once on each drawing in each state', () => {
    const keys = ON_DRAWING_ROWS.map((row) => [row.typed, row.state, row.sample, row.added, row.hidden].join(' | '))
    expect(keys.filter((key, at) => keys.indexOf(key) !== at)).toEqual([])
  })

  it('puts the heading “Commands” between the items that lead and the commands', () => {
    stage({ typed: 'computers', state: 'B0', leads: 'item', first: 'Cloud computers', items: ['Cloud computers'], rule: '' })
    const rows = pageFor('computers')
    expect(rows.slice(0, 4).map((row) => (row.type === 'heading' ? row.title : row.type))).toEqual(['On this drawing', 'drawing', COMMANDS, 'command'])
  })
})

describe('a command typed by its own word stands where the list of commands has it, and the finds under it', () => {
  /** A row as a word: a command's id, an item's name, a heading in brackets. */
  const say = (row: ListRow): string => (row.type === 'heading' ? `[${row.title}]` : row.type === 'command' ? row.command.id : isItemRow(row) ? row.says.name : row.all)
  /** True for a command whose title says “decision” from the beginning of a word. */
  const saysDecision = (id: string): boolean => /(^|[^\p{L}])decision/iu.test(getCommand(id)!.title)
  const own = (): string[] => listed(offered(), 'decision').map((one) => one.command.id)

  beforeEach(() => resetApp(loadSample('ai-software-factory')!))

  it('“decision” on “AI software factory”: “Add a decision…” is the second row, as in the list of commands alone; the shapes inside stand under the last command that says the word and above the first that only a keyword finds', () => {
    const rows = pageFor('decision').map(say)
    const block = rows.findIndex((row) => row.startsWith(`[${INSIDE_SHAPES}`))
    expect(rows.slice(0, block)).toEqual(own().slice(0, block))
    expect(rows[1]).toBe('decisions.add')
    expect([saysDecision(own()[block - 1]), own().slice(block).filter(saysDecision)]).toEqual([true, []])
    expect(rows.slice(block + 1, block + 6)).toEqual(['Evaluator', 'All green?', 'Approval', 'All 4…', `[${MORE_COMMANDS}]`])
    expect(rows.slice(block + 6)).toEqual(own().slice(block))
  })

  it('a shape of the open drawing that only its explanation finds stands under those commands too, above the shapes inside', () => {
    const { doc, explain } = useDoc.getState()
    const webhook = Object.values(doc.nodes).find((node) => node.label === 'Webhook')!
    explain([webhook.id], [], { id: 'about-webhook', blocks: [{ block: 'text', runs: [{ text: 'Sends each decision to the ledger' }] }] })
    const rows = pageFor('decision').map(say)
    const block = rows.indexOf(`[${ON_THIS_DRAWING}]`)
    expect(rows.slice(0, block)).toEqual(own().slice(0, block))
    expect([rows[1], saysDecision(own()[block - 1])]).toEqual(['decisions.add', true])
    expect(rows.slice(block + 1, block + 3)).toEqual(['Webhook', expect.stringMatching(/^\[Inside shapes/)])
  })
})
