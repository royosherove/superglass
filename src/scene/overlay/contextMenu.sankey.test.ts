// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { shortcutLabel } from '../../commands/registry'
import { SANKEY_BACK, SANKEY_PLAIN, SANKEY_STEPS, SANKEY_STRAIGHTEN } from '../../commands/defs/sankey'
import { SANKEY_ADD } from '../../commands/defs/sankeyAddId'
import { AMOUNT_ROW, BACK_ROW, COLOUR_NAMES, COLOURS_ROW, copiedAsTable, COPY_TABLE_ROW, fromNewer, NO_RING, PLAIN_CONNECTOR_ROW, SANKEY, SELECT_WHOLE, STEPS_ROW, STRAIGHTEN_ROW, STYLE_NAMES, STYLE_ROW, TIDY_ROW } from '../../commands/defs/sankeyWords'
import { doc, edge, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { BASIC_KINDS, createEdge, createNode, KINDS, swatch } from '../../model/defaults'
import { barsOf, sankeyOf, sankeysOf } from '../../model/sankey'
import { SANKEY_STYLES, SANKEY_THEMES } from '../../model/sankeyStyle'
import { budget, withSankeyOf } from '../../model/testing/sankeys'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { TURN_INTO } from '../../ui/turnInto/commands'
import type { MenuActionItem, MenuItem } from '../../ui/kit'
import { buildContextMenu } from './contextMenu'
import { actions, entry, idOutline, outline, rowNamed, rowsUnder } from './menuTestkit'
import { MORE } from './shapeMenuWords'

/**
 * The right click on a Sankey: the menu of a bar and of a band has the row “Sankey”, which holds its style and
 * whether its columns step down in 3D. A pick changes the whole Sankey in one undo step; two Sankeys picked
 * are both set, and a tick stands only where both agree. No other menu has the row.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
vi.mock('../bridge', async (original) => ({ ...(await original<typeof import('../bridge')>()), stagePoint: vi.fn(() => null) }))

const AT = { x: 400, y: 300 }
/** A style word that no build of today draws. */
const NEWER = 'woven'
const RIBBONS = STYLE_NAMES.ribbons

/** Two Sankeys: the budget (`sk1`) and a mill (`sk2`), and two shapes with a connector that belong to neither. */
function twoSankeys(): ArchDocument {
  const drawing = withSankeyOf(budget(), [['Mill', 'Flour', 40], ['Mill', 'Bran', 8]], 'sk2')
  for (const id of ['Plain', 'Other']) drawing.nodes[id] = createNode({ id, layerId: drawing.layers[0].id, x: 0, z: 0, label: id })
  drawing.edges['e-plain'] = createEdge({ id: 'e-plain', source: 'Plain', target: 'Other' })
  return drawing
}

const ofShape = (): MenuItem[] => buildContextMenu({ type: 'node', id: 'Rent' }, AT)
const ofConnector = (): MenuItem[] => buildContextMenu({ type: 'edge', id: 'e-Mill-Bran' }, AT)
/** The menu of a bar of the budget, of a band of the mill, or of both where both are picked. */
const picked = (nodeIds: string[], edgeIds: string[] = []): MenuItem[] => {
  select(nodeIds, edgeIds)
  return nodeIds.length > 0 ? ofShape() : ofConnector()
}
const told = ({ label, checked, disabled, description }: MenuActionItem) => ({ label, checked, disabled, description })
const styles = (menu: MenuItem[]) => actions(rowsUnder(menu, STYLE_ROW)).map(told)
const steps = (): number => useDoc.getState().past.length
const fall = (id: string): number | undefined => sankeyOf(doc(), id)?.fall
const style = (id: string): string | undefined => sankeyOf(doc(), id)?.style
const colours = (menu: MenuItem[]) => actions(rowsUnder(menu, COLOURS_ROW)).map(told)
const look = (id: string, said: { style?: string; theme?: string; fall?: number }): void => void useDoc.getState().setSankeyLook([id], said)

beforeAll(() => registerAllCommands())
beforeEach(() => void resetApp(twoSankeys()))

describe('the row “Sankey” in the menu of a bar', () => {
  it('stands at the first level in the place of “Turn into”, which stands under “More”, and the first level has ten rows', () => {
    const menu = picked(['Rent'])
    expect(idOutline(menu)).toEqual(['edit.text', 'edit.options', 'diagram.open', 'connected', 'sankey', '-', 'edit.copy', 'edit.duplicate', '-', 'explainAndPlay', 'more', '-', 'edit.delete'])
    expect(actions(menu)).toHaveLength(10)
    expect(idOutline(rowsUnder(menu, MORE))).toContain(TURN_INTO)
  })

  it('holds the style, the colours, the steps down in 3D and the three rows of the whole Sankey, in the words of the words file', () => {
    const menu = picked(['Rent'])
    expect(entry(menu, SANKEY)).toMatchObject({ id: 'sankey', disabled: false })
    expect(outline(rowsUnder(menu, SANKEY))).toEqual([STYLE_ROW, COLOURS_ROW, STEPS_ROW, TIDY_ROW, COPY_TABLE_ROW, SELECT_WHOLE])
    expect([SANKEY, STYLE_ROW, COLOURS_ROW, STEPS_ROW]).toEqual(['Sankey', 'Style', 'Colours', 'Steps down in 3D'])
    expect(told(entry(menu, STEPS_ROW))).toEqual({ label: STEPS_ROW, checked: false, disabled: false, description: undefined })
  })

  it('has a row for each style that this build draws, ticked as the Sankey says, and none for a style that is not built', () => {
    const built = [...SANKEY_STYLES].filter(([, one]) => one.built).map(([word]) => STYLE_NAMES[word])
    expect(styles(picked(['Rent'])).map((row) => row.label)).toEqual(built)
    expect(styles(picked(['Rent']))[0]).toEqual({ label: RIBBONS, checked: true, disabled: false, description: undefined })
  })

  it('shows a style word of a newer version as text, ticked and greyed, and says what is drawn', () => {
    look('sk1', { style: NEWER })
    expect(styles(picked(['Rent']))).toEqual([
      { label: RIBBONS, checked: false, disabled: false, description: undefined },
      { label: STYLE_NAMES.paper, checked: false, disabled: false, description: undefined },
      { label: NEWER, checked: true, disabled: true, description: fromNewer(RIBBONS) },
    ])
    expect(fromNewer(RIBBONS)).toBe('From a newer version. Drawn as Ribbons.')
    expect(entry(picked(['Rent']), NEWER).onSelect).toBeUndefined()
  })

  it('has a row for each of the colours that this build offers, in the names of the words file, ticked as the Sankey says', () => {
    expect(Object.values(COLOUR_NAMES)).toEqual(['Drawing colours', 'Pastel', 'By meaning', 'One colour'])
    const built = [...SANKEY_THEMES].filter(([, one]) => one.built).map(([word]) => COLOUR_NAMES[word])
    expect(colours(picked(['Rent'])).map((row) => row.label)).toEqual(built)
    expect(built).toEqual(['Drawing colours', 'By meaning', 'One colour'])
    expect(colours(picked(['Rent'])).filter((row) => row.checked).map((row) => row.label)).toEqual([COLOUR_NAMES.drawing])
    look('sk1', { theme: 'one' })
    expect(colours(picked(['Rent'])).filter((row) => row.checked).map((row) => row.label)).toEqual([COLOUR_NAMES.one])
    expect(colours(ofConnector())).toEqual(colours(ofShape()))
  })

  it('shows a word of colours of a newer version as text, ticked and greyed, and says what is drawn', () => {
    look('sk1', { theme: NEWER })
    expect(colours(picked(['Rent'])).at(-1)).toEqual({ label: NEWER, checked: true, disabled: true, description: fromNewer(COLOUR_NAMES.drawing) })
    expect(colours(picked(['Rent'])).filter((row) => row.checked)).toHaveLength(1)
  })

  it('a pick of colours gives every bar of the Sankey its colour, and one Undo takes it back', () => {
    const before = doc()
    entry(picked(['Rent']), COLOUR_NAMES.one).onSelect?.()
    expect(sankeyOf(doc(), 'sk1')?.theme).toBe('one')
    expect(new Set(barsOf(doc(), 'sk1').map((bar) => bar.style.fill))).toEqual(new Set([swatch('teal')]))
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('a pick of colours that replaced colours of a person says so once, with the key of Undo', () => {
    useDoc.getState().updateNodes(['Rent'], { style: { fill: swatch('teal') } })
    entry(picked(['Rent']), COLOUR_NAMES.meaning).onSelect?.()
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([expect.stringMatching(/^Sankey colours: By meaning\. \d colours of your own were replaced\. Undo \((⌘Z|Ctrl\+Z)\) takes them back\.$/)])
  })

  it('a pick of a style changes the whole Sankey, and one Undo takes it back', () => {
    look('sk1', { style: NEWER })
    const before = doc()
    entry(picked(['Rent']), RIBBONS).onSelect?.()
    expect(style('sk1')).toBe('ribbons')
    expect(steps()).toBe(2)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('a pick of “Steps down in 3D” on a Sankey that steps down lays it flat, and one Undo takes it back', () => {
    look('sk1', { fall: 40 })
    const before = doc()
    expect(entry(picked(['Rent']), STEPS_ROW).checked).toBe(true)
    entry(picked(['Rent']), STEPS_ROW).onSelect?.()
    expect(fall('sk1')).toBe(0)
    expect(entry(picked(['Rent']), STEPS_ROW)).toMatchObject({ id: SANKEY_STEPS, checked: false })
    expect(steps()).toBe(2)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })
})

describe('the row “Sankey” where members of two Sankeys are picked', () => {
  it('ticks only where both agree', () => {
    look('sk2', { style: NEWER, fall: 40 })
    const menu = picked(['Rent', 'Mill'])
    expect(styles(menu)).toEqual([
      { label: RIBBONS, checked: false, disabled: false, description: undefined },
      { label: STYLE_NAMES.paper, checked: false, disabled: false, description: undefined },
      { label: NEWER, checked: false, disabled: true, description: fromNewer(RIBBONS) },
    ])
    expect(entry(menu, STEPS_ROW).checked).toBe(false)
  })

  it('a pick sets both in one step', () => {
    look('sk1', { style: NEWER, fall: 40 })
    look('sk2', { style: NEWER, fall: 40 })
    entry(picked(['Rent'], ['e-Mill-Bran']), RIBBONS).onSelect?.()
    expect([style('sk1'), style('sk2')]).toEqual(['ribbons', 'ribbons'])
    entry(picked(['Rent'], ['e-Mill-Bran']), STEPS_ROW).onSelect?.()
    expect([fall('sk1'), fall('sk2')]).toEqual([0, 0])
    expect(steps()).toBe(4)
  })
})

describe('the row “Sankey” in the other menus', () => {
  it('stands in the menu of a band before its edits', () => {
    const menu = picked([], ['e-Mill-Bran'])
    const ids = idOutline(menu)
    expect(ids).toContain('sankey')
    expect(ids.indexOf('sankey')).toBe(ids.indexOf('edit.amount') - 1)
    expect(outline(rowsUnder(menu, SANKEY))).toEqual([STYLE_ROW, COLOURS_ROW, STEPS_ROW, TIDY_ROW, COPY_TABLE_ROW, SELECT_WHOLE])
  })

  it('is not in the menu of a shape that is no bar, where “Turn into” stands as it stood', () => {
    select(['Plain'])
    const menu = buildContextMenu({ type: 'node', id: 'Plain' }, AT)
    expect(rowNamed(menu, SANKEY)).toBeUndefined()
    expect(idOutline(menu)[4]).toBe(TURN_INTO)
    expect(idOutline(rowsUnder(menu, MORE))).not.toContain(TURN_INTO)
  })

  it('is not in the menu of a connector that is no band', () => {
    select([], ['e-plain'])
    expect(rowNamed(buildContextMenu({ type: 'edge', id: 'e-plain' }, AT), SANKEY)).toBeUndefined()
  })
})

describe('the rows of the whole Sankey under “Sankey”', () => {
  const written = vi.fn<(text: string) => Promise<void>>()
  beforeEach(() => {
    written.mockReset().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: written } })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('say their names in the words of the words file, and none is greyed on a bar', () => {
    const menu = picked(['Rent'])
    expect([TIDY_ROW, COPY_TABLE_ROW, SELECT_WHOLE]).toEqual(['Tidy the order', 'Copy as a table', 'Select the whole Sankey'])
    for (const row of [TIDY_ROW, COPY_TABLE_ROW, SELECT_WHOLE]) expect(told(entry(menu, row)), row).toEqual({ label: row, checked: undefined, disabled: false, description: undefined })
  })

  it('“Copy as a table” writes the clipboard at the press, and not while the menu is made', async () => {
    const menu = picked(['Mill'])
    expect(written).not.toHaveBeenCalled()
    entry(menu, COPY_TABLE_ROW).onSelect?.()
    await vi.waitFor(() => expect(toasts()).toEqual([copiedAsTable(2)]))
    expect(written.mock.calls).toEqual([['Mill\tFlour\t40\nMill\tBran\t8']])
  })

  it('“Select the whole Sankey” selects its bars and its bands', () => {
    entry(picked(['Flour']), SELECT_WHOLE).onSelect?.()
    expect(ui().selection).toMatchObject({ nodeIds: ['Mill', 'Flour', 'Bran'], edgeIds: ['e-Mill-Flour', 'e-Mill-Bran'] })
  })
})

describe('the two rows of a band above “Reverse”', () => {
  it('stand after the line, in the words of the words file, and “This band goes back” says why it is greyed', () => {
    const menu = picked([], ['e-Mill-Bran'])
    const ids = idOutline(menu)
    expect(ids.slice(ids.indexOf(SANKEY_BACK) - 1, ids.indexOf('style.reverse') + 1)).toEqual(['-', SANKEY_BACK, SANKEY_PLAIN, 'style.reverse'])
    expect([BACK_ROW, PLAIN_CONNECTOR_ROW]).toEqual(['This band goes back', 'Make it a plain connector'])
    expect(told(entry(menu, BACK_ROW))).toEqual({ label: BACK_ROW, checked: false, disabled: true, description: NO_RING })
    expect(told(entry(menu, PLAIN_CONNECTOR_ROW))).toEqual({ label: PLAIN_CONNECTOR_ROW, checked: undefined, disabled: false, description: undefined })
  })

  it('“Make it a plain connector” leaves the band a connector, and one Undo takes it back', () => {
    const before = doc()
    entry(picked([], ['e-Mill-Bran']), PLAIN_CONNECTOR_ROW).onSelect?.()
    expect(edge('e-Mill-Bran').sankey).toBeUndefined()
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('a band that says a bend has “Straighten this band” before them, which straightens it in one step; a straight band has no such row', () => {
    expect(idOutline(picked([], ['e-Mill-Bran']))).not.toContain(SANKEY_STRAIGHTEN)
    useDoc.setState((s) => ({ doc: { ...s.doc, edges: { ...s.doc.edges, 'e-Mill-Bran': { ...s.doc.edges['e-Mill-Bran'], bow: 30 } } } }))
    const menu = picked([], ['e-Mill-Bran'])
    const ids = idOutline(menu)
    expect(ids.slice(ids.indexOf(SANKEY_STRAIGHTEN) - 1, ids.indexOf('style.reverse') + 1)).toEqual(['-', SANKEY_STRAIGHTEN, SANKEY_BACK, SANKEY_PLAIN, 'style.reverse'])
    expect(told(entry(menu, STRAIGHTEN_ROW))).toEqual({ label: 'Straighten this band', checked: undefined, disabled: false, description: undefined })
    const before = steps()
    entry(menu, STRAIGHTEN_ROW).onSelect?.()
    expect([Object.hasOwn(edge('e-Mill-Bran'), 'bow'), steps() - before]).toEqual([false, 1])
    expect(idOutline(picked([], ['e-Mill-Bran']))).not.toContain(SANKEY_STRAIGHTEN)
  })

  it('are not in the menu of a bar, nor of a connector that is no band', () => {
    expect(idOutline(picked(['Rent']))).not.toContain(SANKEY_BACK)
    select([], ['e-plain'])
    const ids = idOutline(buildContextMenu({ type: 'edge', id: 'e-plain' }, AT))
    expect(ids).not.toContain(SANKEY_BACK)
    expect(ids).not.toContain(SANKEY_PLAIN)
  })
})

describe('the row “Amount” in the menu of a band', () => {
  const ofBand = (): MenuItem[] => picked([], ['e-Mill-Bran'])

  it.each(['basic', 'factory'] as const)('stands directly above “Edit label” in the %s interface, with the key of its command', (appMode) => {
    useUI.setState({ appMode })
    const menu = ofBand()
    const ids = idOutline(menu)
    expect(ids.slice(ids.indexOf('sankey'), ids.indexOf('edit.text') + 1)).toEqual(['sankey', 'edit.amount', 'edit.text'])
    expect(AMOUNT_ROW).toBe('Amount')
    expect(told(entry(menu, AMOUNT_ROW))).toEqual({ label: 'Amount', checked: undefined, disabled: false, description: undefined })
    expect(entry(menu, AMOUNT_ROW).shortcut).toBe(shortcutLabel('edit.amount'))
    expect(entry(menu, AMOUNT_ROW).shortcut).toBeDefined()
  })

  it('opens the amount of that band in its field in place, and changes nothing of the drawing by itself', () => {
    const before = doc()
    entry(ofBand(), AMOUNT_ROW).onSelect?.()
    expect(useUI.getState().editing).toEqual({ type: 'amount', id: 'e-Mill-Bran' })
    expect(doc()).toBe(before)
    expect(steps()).toBe(0)
  })

  it('is not in the menu of a connector that is no band, of two bands picked together, or of a bar', () => {
    select([], ['e-plain'])
    expect(rowNamed(buildContextMenu({ type: 'edge', id: 'e-plain' }, AT), AMOUNT_ROW)).toBeUndefined()
    expect(rowNamed(picked([], ['e-Mill-Bran', 'e-Mill-Flour']), AMOUNT_ROW)).toBeUndefined()
    expect(rowNamed(picked(['Rent']), AMOUNT_ROW)).toBeUndefined()
  })

  it('leaves the menu of a connector that is no band as it was', () => {
    select([], ['e-plain'])
    const plain = idOutline(buildContextMenu({ type: 'edge', id: 'e-plain' }, AT))
    const ofABand = ['sankey', 'edit.amount', SANKEY_BACK, SANKEY_PLAIN]
    expect(idOutline(ofBand()).filter((id) => !ofABand.includes(id))).toEqual(plain)
  })
})

describe('“Sankey” under “Add shape” in the menu of the empty drawing', () => {
  const added = (): MenuActionItem[] => actions(rowsUnder(buildContextMenu({ type: 'empty' }, AT), 'Add shape'))

  it('is the last row, after every basic shape, and has no key', () => {
    expect(added().map((row) => row.label)).toEqual([...BASIC_KINDS.map((kind) => KINDS[kind].name), SANKEY])
    expect(added().at(-1)).toMatchObject({ id: SANKEY_ADD, disabled: false, shortcut: undefined })
  })

  it('adds a Sankey, as the command “Add a Sankey” does', async () => {
    vi.stubGlobal('navigator', { clipboard: { readText: vi.fn(async () => ''), writeText: vi.fn(async () => {}) } })
    try {
      added().at(-1)?.onSelect?.()
      await vi.waitFor(() => expect(sankeysOf(doc())).toHaveLength(3))
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
