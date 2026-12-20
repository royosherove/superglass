// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { SMALL_JPEG } from '../../art/testing/madePhotos'
import { registerAllCommands } from '../../commands/defs'
import { doc, node, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { paletteRows } from '../../commands/palette/model'
import { OPTIONS_TITLE } from '../shapeOptions/words'
import { allCommands, getCommand, isEnabled, runCommand } from '../../commands/registry'
import { EDIT_LABEL } from '../../commands/renameWords'
import { explanationOf, shownBy } from '../../model/explanation'
import { PNG } from '../../model/testing/pictures'
import type { Explanation, ExplanationBlock } from '../../model/types'
import { buildContextMenu } from '../../scene/overlay/contextMenu'
import { everyWord, rowNamed } from '../../scene/overlay/menuTestkit'
import { EXPLAIN_AND_PLAY } from '../../scene/overlay/shapeMenuWords'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { EXPLAIN_REMOVE, EXPLAIN_SHOW_PICTURE, EXPLAIN_WRITE, explainSame } from './commands'
import { rowLabel, sameRows } from './same'
import { closeLarge, useShownLarge } from './shownLarge'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * An explanation's commands and its rows of the right-click menu, on the commands' small document: a, b and c
 * in a row on the base layer, joined a to b and b to c, and m on the layer above.
 */

const text = (words: string): ExplanationBlock[] => [{ block: 'text', runs: [{ text: words }] }]
const WORDS: Explanation = { id: 'x_1', blocks: text('Writes the change.') }
const enabled = (id: string) => isEnabled(getCommand(id)!)
const steps = () => useDoc.getState().past.length
/** The titles the list of commands answers with for these words, the first row first. */
const found = (query: string) => paletteRows(allCommands(), query).flatMap((row) => (row.type === 'command' ? [row.command.title] : []))
const AT = { x: 400, y: 300 }

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
})

describe('"Add an explanation…" in the list of commands', () => {
  it('is found by the words a person would type, among the first three rows', () => {
    select(['a'])
    for (const query of ['explain', 'comment', 'describe', 'hover', 'note', 'tooltip', 'add an explanation']) {
      expect(found(query).slice(0, 3), query).toContain('Add an explanation…')
    }
  })

  it('is found under "picture", "image" and "screenshot" too, and says so: a picture is added in its dialog', () => {
    select(['a'])
    for (const query of ['picture', 'image', 'screenshot']) expect(found(query), query).toContain('Add an explanation…')
    expect(commandHint(EXPLAIN_WRITE)).toBe('Words and pictures of your own that show on the shape or the connector')
    // The explanation is not what "picture" asks for first: a command named by the word stands before it.
    expect(found('picture')[0]).not.toBe('Add an explanation…')
  })

  it('opens its dialog with a shape or a connector selected, and says what it waits for with none', () => {
    expect(enabled(EXPLAIN_WRITE)).toBe(false)
    expect(commandUnavailable(EXPLAIN_WRITE)).toBe('Select a shape or a connector first')
    select([], ['ab'])
    expect(enabled(EXPLAIN_WRITE)).toBe(true)
    select(['a', 'b'])
    runCommand(EXPLAIN_WRITE)
    expect(ui().dialog).toBe('explain')
    expect(getCommand(EXPLAIN_WRITE)).toMatchObject({ title: 'Add an explanation…', group: 'Edit' })
    expect(getCommand(EXPLAIN_WRITE)?.keys).toBeUndefined()
  })

  it('is in Basic too', () => {
    ui().setAppMode('basic')
    select(['a'])
    expect(enabled(EXPLAIN_WRITE)).toBe(true)
  })
})

describe('"Remove the explanation"', () => {
  it('takes the explanation off what is selected, in one undo step, and says so', () => {
    useDoc.getState().explain(['a', 'b'], ['ab'], WORDS)
    select(['a'], ['ab'])
    const before = steps()
    runCommand(EXPLAIN_REMOVE)
    expect([node('a').explainedBy, doc().edges.ab.explainedBy, node('b').explainedBy]).toEqual([undefined, undefined, 'x_1'])
    expect(steps()).toBe(before + 1)
    expect(toasts()).toContain('Removed the explanation from 2 items.')
  })

  it('is greyed, with its reason, where nothing selected shows one', () => {
    expect(commandUnavailable(EXPLAIN_REMOVE)).toBe('Select a shape or a connector first')
    select(['a'])
    expect(enabled(EXPLAIN_REMOVE)).toBe(false)
    expect(commandUnavailable(EXPLAIN_REMOVE)).toBe('Nothing selected shows an explanation')
  })
})

describe('"Use this explanation for everything of the same …"', () => {
  it('names one shape’s explanation on the shapes of the open diagram that are the same, in one undo step', () => {
    useDoc.getState().explain(['a'], [], WORDS)
    select(['a'])
    // One of the shapes of the same shape shows other words now: they are what would be lost.
    useDoc.getState().explain([sameRows(doc(), node('a'))!.rows.find((row) => row.by === 'shape')!.pending[0]], [], { id: 'x_2', blocks: text('Another.') })
    const shape = sameRows(doc(), node('a'))!.rows.find((row) => row.by === 'shape')!
    const count = shape.pending.length === 1 ? '1 shape' : `${shape.pending.length} shapes`
    expect(shape.pending.length).toBeGreaterThan(0)
    expect(shape.replaces).toBe(1)
    expect(rowLabel(shape)).toBe(`Everything of the same shape (${shape.pending.length})`)
    expect(commandHint(explainSame('shape'))).toBe(`Replaces what 1 of them shows. ${count} would show it too`)
    const before = steps()
    runCommand(explainSame('shape'))
    expect(steps()).toBe(before + 1)
    for (const id of shape.pending) expect(node(id).explainedBy, id).toBe('x_1')
    expect(explanationOf(doc(), 'x_2')).toBeUndefined()
    expect(toasts()).toContain(`${count} of the same shape now ${shape.pending.length === 1 ? 'shows' : 'show'} this explanation.`)
    expect(shownBy(doc(), 'x_1')).toHaveLength(shape.pending.length + 1)
    // Nothing is left to do: the row is greyed and says so.
    expect(enabled(explainSame('shape'))).toBe(false)
    expect(commandUnavailable(explainSame('shape'))).toBe('No other shape of the same shape is left')
  })

  it('waits for one shape that shows an explanation', () => {
    for (const by of ['type', 'shape', 'text', 'colour'] as const) {
      select(['a'])
      expect(enabled(explainSame(by)), by).toBe(false)
      expect(commandUnavailable(explainSame(by)), by).toBe('Select one shape that shows an explanation')
    }
    useDoc.getState().explain(['a', 'b'], [], WORDS)
    select(['a', 'b'])
    expect(enabled(explainSame('shape'))).toBe(false)
    expect(getCommand(explainSame('type'))?.title).toBe('Use this explanation for everything of the same type')
    expect(getCommand(explainSame('text'))?.title).toBe('Use this explanation for everything with the same text')
  })
})

describe('"Show the explanation’s picture large"', () => {
  const TITLE = 'Show the explanation’s picture large'.replace('’', "'")
  /** Words, a picture, a picture that is not there, and a second picture. */
  const SHOTS: Explanation = {
    id: 'x_2',
    blocks: [...text('The gate, then the review.'), { block: 'picture', src: PNG, alt: 'The gate' }, { block: 'picture', alt: 'Not there' }, { block: 'picture', src: SMALL_JPEG, alt: 'The review' }],
  }
  const shown = () => useShownLarge.getState().shown
  beforeEach(() => closeLarge())

  it('is found by "picture", "image", "screenshot", "large" and "zoom", and is the first row for "picture" and for "show larger"', () => {
    useDoc.getState().explain(['a'], [], SHOTS)
    select(['a'])
    for (const query of ['picture', 'image', 'screenshot', 'large', 'zoom']) expect(found(query), query).toContain(TITLE)
    expect(found('picture')[0]).toBe(TITLE)
    expect(found('show larger')[0]).toBe(TITLE)
    expect(found('zoom picture')[0]).toBe(TITLE)
  })

  it('shows the first picture of the selected item’s explanation, and hands the viewer the others that are there', () => {
    useDoc.getState().explain(['a'], ['ab'], SHOTS)
    select(['a'])
    runCommand(EXPLAIN_SHOW_PICTURE)
    expect(shown()).toEqual({ pictures: [{ src: PNG, alt: 'The gate' }, { src: SMALL_JPEG, alt: 'The review' }], at: 0 })
    closeLarge()
    select([], ['ab'])
    runCommand(EXPLAIN_SHOW_PICTURE)
    expect(shown()?.pictures).toHaveLength(2)
    // It changes nothing in the drawing.
    expect(steps()).toBe(1)
  })

  it('with nothing selected it is for the shape or the connector the pointer is on: so it is while presenting', () => {
    useDoc.getState().explain(['a'], ['ab'], SHOTS)
    select([])
    expect(enabled(EXPLAIN_SHOW_PICTURE)).toBe(false)
    useUI.setState({ hoveredNodeId: 'a' })
    runCommand(EXPLAIN_SHOW_PICTURE)
    expect(shown()?.pictures[0]).toEqual({ src: PNG, alt: 'The gate' })
    closeLarge()
    useUI.setState({ hoveredNodeId: null, hoveredEdgeId: 'ab' })
    expect(enabled(EXPLAIN_SHOW_PICTURE)).toBe(true)
    // What is selected comes before what is pointed at.
    select(['b'])
    expect(enabled(EXPLAIN_SHOW_PICTURE)).toBe(false)
    useUI.setState({ hoveredEdgeId: null })
  })

  it('run from the list of commands it is for what the pointer was on as the list opened: the list takes the pointer', () => {
    useDoc.getState().explain(['a'], [], SHOTS)
    select([])
    useUI.setState({ hoveredNodeId: 'a' })
    runCommand('help.palette')
    // The list stands over the stage now, and the scene says the pointer is on nothing.
    useUI.setState({ hoveredNodeId: null })
    expect(found('picture')[0]).toBe(TITLE)
    expect(enabled(EXPLAIN_SHOW_PICTURE)).toBe(true)
    // The list closes, then runs what was chosen.
    ui().openDialog(null)
    runCommand(EXPLAIN_SHOW_PICTURE)
    expect(shown()?.pictures[0]).toEqual({ src: PNG, alt: 'The gate' })
    // Once a command has run, what was under the list is not in hand any more.
    closeLarge()
    expect(enabled(EXPLAIN_SHOW_PICTURE)).toBe(false)
  })

  it('is greyed, with its reason, where nothing in hand shows an explanation with a picture that is there', () => {
    expect(enabled(EXPLAIN_SHOW_PICTURE)).toBe(false)
    expect(commandUnavailable(EXPLAIN_SHOW_PICTURE)).toBe('Select or point at an item explained with a picture')
    expect(commandHint(EXPLAIN_SHOW_PICTURE)).toBe('Over the stage, for a room to read')
    useDoc.getState().explain(['a'], [], WORDS)
    useDoc.getState().explain(['b'], [], { id: 'x_3', blocks: [{ block: 'picture', alt: 'Not there' }] })
    select(['a', 'b'])
    expect(enabled(EXPLAIN_SHOW_PICTURE)).toBe(false)
    runCommand(EXPLAIN_SHOW_PICTURE)
    expect(shown()).toBeNull()
  })

  it('is a row of the right-click menu after the door where there is a picture to show, and no row where there is none', () => {
    useDoc.getState().explain(['a'], ['ab'], SHOTS)
    useDoc.getState().explain(['b'], [], WORDS)
    select(['a'])
    const menu = buildContextMenu({ type: 'node', id: 'a' }, AT)
    expect(everyWord(menu).slice(everyWord(menu).indexOf('Edit the explanation…')).slice(0, 3)).toEqual(['Edit the explanation…', TITLE, 'Use this explanation for'])
    rowNamed(menu, TITLE)?.onSelect?.()
    expect(shown()?.at).toBe(0)
    select([], ['ab'])
    expect(everyWord(buildContextMenu({ type: 'edge', id: 'ab' }, AT))).toContain(TITLE)
    select(['b'])
    expect(everyWord(buildContextMenu({ type: 'node', id: 'b' }, AT))).not.toContain(TITLE)
  })
})

describe('the right-click menu of a shape and of a connector', () => {
  it('has the door first under “Explain and play” of a shape and straight after "Options…" of a connector, in the words that say what it will do', () => {
    const after = (menu: string[], row: string) => menu[menu.indexOf(row) + 1]
    select(['a'])
    let menu = everyWord(buildContextMenu({ type: 'node', id: 'a' }, AT))
    expect(after(menu, EXPLAIN_AND_PLAY)).toBe('Add an explanation…')
    useDoc.getState().explain(['a'], [], WORDS)
    menu = everyWord(buildContextMenu({ type: 'node', id: 'a' }, AT))
    expect(after(menu, EXPLAIN_AND_PLAY)).toBe('Edit the explanation…')
    select([], ['ab'])
    menu = everyWord(buildContextMenu({ type: 'edge', id: 'ab' }, AT))
    expect(after(menu, EDIT_LABEL)).toBe(OPTIONS_TITLE)
    expect(after(menu, OPTIONS_TITLE)).toBe('Add an explanation…')
    ui().setAppMode('basic')
    select(['b'])
    menu = everyWord(buildContextMenu({ type: 'node', id: 'b' }, AT))
    expect(after(menu, EXPLAIN_AND_PLAY)).toBe('Add an explanation…')
  })

  it('offers "Use this explanation for" for ONE shape that shows one, with the four ways and how many each would change', () => {
    useDoc.getState().explain(['a'], [], WORDS)
    select(['a'])
    const items = buildContextMenu({ type: 'node', id: 'a' }, AT)
    const same = rowNamed(items, 'Use this explanation for')
    const rows = sameRows(doc(), node('a'))!.rows
    expect(same?.submenu?.map((item) => (item.type === 'separator' || item.type === 'label' ? '' : item.label))).toEqual(rows.map(rowLabel))
    expect(everyWord(items).indexOf('Use this explanation for')).toBe(everyWord(items).indexOf('Edit the explanation…') + 1)
    // Not for a shape that shows none, and not for several.
    select(['b'])
    expect(rowNamed(buildContextMenu({ type: 'node', id: 'b' }, AT), 'Use this explanation for')).toBeUndefined()
    useDoc.getState().explain(['b'], [], 'x_1')
    select(['a', 'b'])
    expect(rowNamed(buildContextMenu({ type: 'node', id: 'a' }, AT), 'Use this explanation for')).toBeUndefined()
  })
})
