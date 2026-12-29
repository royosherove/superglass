// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { copySelection, cutSelection, pasteText } from '../../commands/clipboard'
import { doc, node, resetApp, sampleDocument, select, toasts, ui } from '../../commands/defs/testkit'
import { commandUnavailable } from '../../commands/meta'
import { paletteRows } from '../../commands/palette/model'
import { drawnAsFile, showLaterNames } from '../../commands/phaseShownTestkit'
import { allCommands, getCommand, isEnabled, runCommand } from '../../commands/registry'
import { createEdge, createNode } from '../../model/defaults'
import { BUILT_IN_SCENARIOS, scenariosOf } from '../../model/factory'
import type { ArchDocument } from '../../model/types'
import { buildContextMenu } from '../../scene/overlay/contextMenu'
import { everyWord, rowNamed } from '../../scene/overlay/menuTestkit'
import { useDoc } from '../../store/docStore'
import { MARK_COLOURS, sameLook } from '../../workMark/colours'
import { ALL_MARKED, CLEAR_TITLE, MARK_TITLE, marksCleared, NO_MARKS, nothingLeaves, SELECT_A_SHAPE, SHAPES_ALONE, sourcesMarked, SOURCES_TITLE } from '../../workMark/words'
import { toMenuItems } from '../chrome/menuItems'
import { registryLookup, resolveMenu } from '../chrome/menuModel'
import { FACTORY_MENUS, MENUS, menusFor } from '../chrome/menuSpec'
import type { MenuItem } from '../kit'
import { setMark } from './edits'
import { MARK_CLEAR, MARK_SOURCES, WORK_MARK } from './ids'
import { MARK_ROW } from './MarkRow'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * The commands of a mark, on the commands' small document: a, b and c in a row on the base layer, joined a to
 * b and b to c, and m on the layer above. Work, and data, starts at a.
 */

const enabled = (id: string) => isEnabled(getCommand(id)!)
/** Sources that are told from each other by their colours alone: six or fewer. */
const BY_COLOUR = { byForm: false, alike: 0, named: '' }
const steps = () => useDoc.getState().past.length
/** The titles the list of commands answers with for these words, the first row first. */
const found = (query: string) => paletteRows(allCommands(), query).flatMap((row) => (row.type === 'command' ? [row.command.title] : []))
const labels = (items: MenuItem[]): string[] => items.flatMap((item) => (item.type === 'separator' || item.type === 'label' ? [] : [item.label as string]))
/** The row of a menu that has these words. */
const rowOf = (items: MenuItem[], title: string) => items.flatMap((item) => (item.type === 'separator' || item.type === 'label' ? [] : [item])).find((item) => item.label === title)
/** The rows of the Edit menu, the three of a mark among them, as the menu bar draws them now. */
const editRows = (appMode: 'factory' | 'basic'): MenuItem[] => {
  const edit = menusFor(appMode).find((menu) => menu.id === 'edit')!
  return toMenuItems(resolveMenu(edit.entries, { lookup: registryLookup, doc: doc(), viewMode: ui().viewMode }), edit.id, () => {}, { reasons: edit.saysWhy })
}

beforeAll(() => registerAllCommands())
afterEach(drawnAsFile)
beforeEach(() => {
  resetApp()
})

describe('"Mark what leaves this shape…"', () => {
  /** The words the brief gives a person for it, and the owner's own spelling of one. */
  const WORDS = ['data colour', 'flow colour', 'dot colour', 'dot color', 'track', 'trace', 'where it came from', 'mark', 'mark what leaves']

  it('is the first row of the list of commands for the words a person would type, in both interfaces', () => {
    for (const appMode of ['factory', 'basic'] as const) {
      ui().setAppMode(appMode)
      select(['a'])
      for (const query of WORDS) expect(found(query)[0], `${query} (${appMode})`).toBe(MARK_TITLE)
    }
  })

  it('stays the first row once every source is marked: no greyed command of the drawing stands above it', () => {
    for (const appMode of ['factory', 'basic'] as const) {
      ui().setAppMode(appMode)
      runCommand(MARK_SOURCES)
      expect(enabled(MARK_SOURCES), appMode).toBe(false)
      select(['a'])
      for (const query of WORDS) expect(found(query)[0], `${query} (${appMode})`).toBe(MARK_TITLE)
    }
  })

  it('is found by the icon and the form of a tile too, which are set in the same row', () => {
    select(['a'])
    for (const query of ['dot icon', 'dot form']) expect(found(query)[0], query).toBe(MARK_TITLE)
  })

  it('is found by a person’s plain words for the icon and the form: "a special icon", "special shape and color"', () => {
    select(['a'])
    for (const query of ['special icon', 'special shape', 'special color']) expect(found(query)[0], query).toBe(MARK_TITLE)
  })

  it('is among the first three rows for the plain words for the colour of what travels, and for the words of its row', () => {
    for (const appMode of ['factory', 'basic'] as const) {
      ui().setAppMode(appMode)
      select(['a'])
      for (const query of ['colour', 'color', 'work colour', 'item colour', 'packet colour', 'looks like']) expect(found(query).slice(0, 3), `${query} (${appMode})`).toContain(MARK_TITLE)
    }
  })

  it('waits in Basic while a connector is selected beside the shapes, and says why: the properties have no row for it then', () => {
    ui().setAppMode('basic')
    select(['a', 'b'], ['ab'])
    expect(enabled(WORK_MARK)).toBe(false)
    expect(commandUnavailable(WORK_MARK)).toBe(SHAPES_ALONE)
    select(['a', 'b'])
    expect(enabled(WORK_MARK)).toBe(true)
    // AI factory's properties show the row for the shapes of such a selection: there it runs.
    ui().setAppMode('factory')
    select(['a', 'b'], ['ab'])
    expect(enabled(WORK_MARK)).toBe(true)
  })

  it('leaves the two commands of the whole drawing to their own words', () => {
    expect(found('every source')[0]).toBe(SOURCES_TITLE)
    expect(found('clear marks')[0]).toBe(CLEAR_TITLE)
  })

  it('waits for a shape, and says so; with one selected it shows the properties, where the mark is set', () => {
    expect(enabled(WORK_MARK)).toBe(false)
    expect(commandUnavailable(WORK_MARK)).toBe(SELECT_A_SHAPE)
    select(['a'])
    ui().setSidePanel('agent')
    ui().togglePanel('inspector')
    runCommand(WORK_MARK)
    expect(ui().sidePanel).toBe('design')
    expect(ui().panels.inspector).toBe(true)
  })

  it('puts the keyboard on the row "What leaves here looks like" of the properties, at the top of what the panel shows', () => {
    // The panel drawn by hand: a row of another kind first, then the mark's row with its choice.
    const side = document.createElement('div')
    side.className = 'side'
    side.innerHTML = `<div class="insp"><div class="k-field"><button>Another row</button></div><div class="k-field ${MARK_ROW}"><button>As it comes</button></div></div>`
    document.body.append(side)
    const row = side.querySelector<HTMLElement>(`.${MARK_ROW}`)!
    const toTheTop = vi.fn()
    row.scrollIntoView = toTheTop
    try {
      select(['a'])
      runCommand(WORK_MARK)
      expect(document.activeElement).toBe(row.querySelector('button'))
      expect(toTheTop).toHaveBeenCalledWith({ block: 'start' })
    } finally {
      side.remove()
    }
  })

  it('is a row of a shape’s right-click menu, in the command’s own words, in both interfaces', () => {
    for (const appMode of ['factory', 'basic'] as const) {
      ui().setAppMode(appMode)
      select(['a'])
      expect(everyWord(buildContextMenu({ type: 'node', id: 'a' }, { x: 400, y: 300 })), appMode).toContain(MARK_TITLE)
    }
  })
})

describe('"Mark what leaves this shape…" at a shape that takes no part in a run', () => {
  /** A note takes no part in a run by what it is: in AI factory its properties have no row for a mark. */
  const addNote = (id: string) => useDoc.getState().addNode({ id, layerId: 'base', kind: 'note', x: 0, z: 300 })
  /** A budget has rows of its own under "In a run", and no work passes through it. */
  const addBudget = (id: string) => useDoc.getState().addNode({ id, layerId: 'base', concept: 'budget', x: 200, z: 300 })

  it('is greyed in AI factory, and says why and what to do in the list of commands, the right click and Edit', () => {
    addNote('n')
    select(['n'])
    expect(enabled(WORK_MARK)).toBe(false)
    expect(runCommand(WORK_MARK)).toBe(false)
    expect(paletteRows(allCommands(), 'mark')[0]).toMatchObject({ type: 'command', enabled: false, hint: nothingLeaves(1, 0) })
    expect(rowNamed(buildContextMenu({ type: 'node', id: 'n' }, { x: 400, y: 300 }), MARK_TITLE)).toMatchObject({ disabled: true, description: nothingLeaves(1, 0) })
    expect(rowOf(editRows('factory'), MARK_TITLE)).toMatchObject({ disabled: true, description: nothingLeaves(1, 0) })
  })

  it('is greyed at a budget too, in its own words: a budget watches the spending and no work passes through it', () => {
    addBudget('k')
    select(['k'])
    expect(enabled(WORK_MARK)).toBe(false)
    expect(commandUnavailable(WORK_MARK)).toBe('A budget watches what a run spends: no work passes through it, so nothing leaves it')
    expect(rowNamed(buildContextMenu({ type: 'node', id: 'k' }, { x: 400, y: 300 }), MARK_TITLE)).toMatchObject({ disabled: true, description: nothingLeaves(1, 1) })
    addNote('n')
    select(['k', 'n'])
    expect(commandUnavailable(WORK_MARK)).toBe('No work passes through these shapes, so nothing leaves them')
    select(['k', 'a'])
    expect(enabled(WORK_MARK)).toBe(true)
  })

  it('never has "Give every source its own colour" mark a budget, though a scenario names it as where work starts', () => {
    addBudget('k')
    ui().setScenario(useDoc.getState().addScenario({ name: 'From the budget', starts: [{ at: { node: 'k' }, when: 0 }] }))
    runCommand(MARK_SOURCES)
    expect(node('k').mark).toBeUndefined()
    expect(node('a').mark).toEqual({ color: MARK_COLOURS[0].color })
  })

  it('says it of several shapes, and only where none of them takes part: with one that does it runs', () => {
    addNote('n')
    addNote('o')
    select(['n', 'o'])
    expect(enabled(WORK_MARK)).toBe(false)
    expect(commandUnavailable(WORK_MARK)).toBe(nothingLeaves(2, 0))
    select(['n', 'o', 'a'])
    expect(runCommand(WORK_MARK)).toBe(true)
  })

  it('runs again once the shape takes part', () => {
    addNote('n')
    select(['n'])
    useDoc.getState().updateNodes(['n'], { factory: { role: 'work' } })
    expect(enabled(WORK_MARK)).toBe(true)
  })

  it('runs at every shape in Basic, where every shape can send data', () => {
    ui().setAppMode('basic')
    addNote('n')
    select(['n'])
    expect(enabled(WORK_MARK)).toBe(true)
    expect(rowOf(editRows('basic'), MARK_TITLE)).toMatchObject({ disabled: false })
  })

  it('says in Edit what each of the three waits for, in both interfaces: a greyed row with no word is a riddle', () => {
    for (const appMode of ['factory', 'basic'] as const) {
      ui().setAppMode(appMode)
      expect(rowOf(editRows(appMode), MARK_TITLE), appMode).toMatchObject({ disabled: true, description: SELECT_A_SHAPE })
      expect(rowOf(editRows(appMode), CLEAR_TITLE), appMode).toMatchObject({ disabled: true, description: NO_MARKS })
      runCommand(MARK_SOURCES)
      expect(rowOf(editRows(appMode), SOURCES_TITLE), appMode).toMatchObject({ disabled: true, description: ALL_MARKED })
      runCommand(MARK_CLEAR)
    }
  })
})

describe('a mark is the document’s', () => {
  it('is copied with its shape, and undone with the edit that set it', () => {
    const before = steps()
    setMark(['a'], { color: '#0072b2' })
    expect(steps()).toBe(before + 1)
    select(['a'])
    runCommand('edit.duplicate')
    expect(Object.values(doc().nodes).filter((shape) => shape.id !== 'a').flatMap((shape) => shape.mark ?? [])).toEqual([{ color: '#0072b2' }])
    useDoc.getState().undo()
    useDoc.getState().undo()
    expect(Object.values(doc().nodes).some((shape) => 'mark' in shape)).toBe(false)
  })

  /** The marks of the drawing's shapes, whichever shapes carry them. */
  const marksNow = () => Object.values(doc().nodes).flatMap((shape) => shape.mark ?? [])
  const WHOLE = { color: '#cc79a7', glyph: 'rocket', form: 'diamond' } as const

  it('goes onto the clipboard with its shape and comes back from it whole: a copy that is pasted wears it too', () => {
    setMark(['a'], WHOLE)
    select(['a'])
    expect(pasteText(copySelection()!)).toBe(true)
    expect(marksNow()).toEqual([WHOLE, WHOLE])
  })

  it('stays on a shape that is cut and pasted', () => {
    setMark(['a'], WHOLE)
    select(['a'])
    const cut = cutSelection()!
    expect(marksNow()).toEqual([])
    expect(pasteText(cut)).toBe(true)
    expect(marksNow()).toEqual([WHOLE])
  })

  it('is read from the clipboard by the rules a file is held to: a form that is none is left out, and no colour is no mark', () => {
    setMark(['a'], WHOLE)
    select(['a'])
    const text = copySelection()!
    useDoc.getState().undo()
    expect(pasteText(text.replace('"diamond"', '"star"'))).toBe(true)
    expect(marksNow()).toEqual([{ color: '#cc79a7', glyph: 'rocket' }])
    useDoc.getState().undo()
    // The square was a form once (it was not told from the usual tile): what names it is read as that tile.
    expect(pasteText(text.replace('"diamond"', '"square"'))).toBe(true)
    expect(marksNow()).toEqual([{ color: '#cc79a7', glyph: 'rocket' }])
    useDoc.getState().undo()
    expect(pasteText(text.replace('"#cc79a7"', '"pink-ish"'))).toBe(true)
    expect(marksNow()).toEqual([])
  })
})

describe('the three in the menu bar', () => {
  it('are three rows of the Edit menu itself, which both interfaces have, one after the other: no row of the menu has a wording of its own for them', () => {
    for (const menus of [MENUS, FACTORY_MENUS]) {
      const rows = (menus.find((menu) => menu.id === 'edit')?.entries ?? []).flatMap((entry) => (entry.type === 'command' ? [entry] : []))
      const at = rows.findIndex((row) => row.id === WORK_MARK)
      expect(rows.slice(at, at + 3).map((row) => row.id)).toEqual([WORK_MARK, MARK_SOURCES, MARK_CLEAR])
      // No label of the menu's own: each row reads its command's title, and greyed it says why.
      expect(rows.slice(at, at + 3).map((row) => [row.label, row.saysWhy])).toEqual(Array.from({ length: 3 }, () => [undefined, true]))
    }
  })

  it('read as the commands are titled, in both interfaces: one name for each wherever it is a row', () => {
    for (const appMode of ['factory', 'basic'] as const) {
      ui().setAppMode(appMode)
      expect(labels(editRows(appMode)), appMode).toEqual(expect.arrayContaining([WORK_MARK, MARK_SOURCES, MARK_CLEAR].map((id) => getCommand(id)!.title)))
    }
  })
})

describe('"Give every source its own colour"', () => {
  for (const appMode of ['factory', 'basic'] as const) {
    it(`marks the shape where what travels starts, as one undo step, and is greyed once it has (${appMode})`, () => {
      ui().setAppMode(appMode)
      const before = steps()
      runCommand(MARK_SOURCES)
      expect(node('a').mark).toEqual({ color: MARK_COLOURS[0].color })
      expect(Object.values(doc().nodes).filter((shape) => shape.mark)).toHaveLength(1)
      expect(steps()).toBe(before + 1)
      expect(toasts()).toContain(sourcesMarked(1, 1, BY_COLOUR, appMode === 'factory' ? 'work' : 'data'))
      expect(enabled(MARK_SOURCES)).toBe(false)
      expect(commandUnavailable(MARK_SOURCES)).toBe(ALL_MARKED)
      useDoc.getState().undo()
      expect('mark' in node('a')).toBe(false)
    })
  }

  it('begins with the shape where the scenario in hand sends its work in: a scenario may start it at any shape', () => {
    const scenario = useDoc.getState().addScenario({ name: 'From the store', starts: [{ at: { node: 'c' }, when: 0 }] })
    ui().setScenario(scenario)
    runCommand(MARK_SOURCES)
    expect(node('c').mark).toEqual({ color: MARK_COLOURS[0].color })
    expect(node('a').mark).toEqual({ color: MARK_COLOURS[1].color })
  })

  it('marks where EVERY scenario of the drawing sends its work in, not the one in hand alone, as one undo step, and says of how many scenarios', () => {
    const store = useDoc.getState().addScenario({ name: 'From the store', starts: [{ at: { node: 'c' }, when: 0 }] })
    ui().setScenario(useDoc.getState().addScenario({ name: 'From the middle', starts: [{ at: { node: 'b' }, when: 0 }] }))
    const before = steps()
    runCommand(MARK_SOURCES)
    // The scenario in hand first, then the diagram's source, then the other scenario: three colours of their own.
    expect([node('b').mark, node('a').mark, node('c').mark]).toEqual(MARK_COLOURS.slice(0, 3).map(({ color }) => ({ color })))
    expect(steps()).toBe(before + 1)
    // Two scenarios of the drawing's own and the built-in one.
    expect(toasts()).toContain(sourcesMarked(3, 3, BY_COLOUR, 'work'))
    // The other scenario chosen afterwards: its work is marked already, and the command has nothing left to do.
    ui().setScenario(store)
    expect(enabled(MARK_SOURCES)).toBe(false)
    expect(commandUnavailable(MARK_SOURCES)).toBe(ALL_MARKED)
    useDoc.getState().undo()
    expect(Object.values(doc().nodes).some((shape) => 'mark' in shape)).toBe(false)
  })

  it('leaves a shape that a scenario which is not in hand starts at as it is where it has a mark, and marks the rest', () => {
    useDoc.getState().addScenario({ name: 'From the store', starts: [{ at: { node: 'c' }, when: 0 }] })
    // The built-in scenario in hand: it lists no start, so "c" is another scenario's.
    ui().setScenario(scenariosOf(doc()).at(-1)!.id)
    setMark(['c'], { color: '#123456' })
    runCommand(MARK_SOURCES)
    expect(node('c').mark).toEqual({ color: '#123456' })
    expect(node('a').mark).toEqual({ color: MARK_COLOURS[0].color })
    expect(toasts()).toContain(sourcesMarked(1, 2, BY_COLOUR, 'work'))
  })

  it('counts the scenarios as the picker lists them: one of the drawing’s own that carries the built-in one’s id stands in for it', () => {
    useDoc.getState().addScenario({ name: 'Our day', starts: [{ at: { node: 'c' }, when: 0 }] })
    useDoc.getState().apply((draft) => {
      draft.factory!.scenarios[0].id = BUILT_IN_SCENARIOS[0].id
    })
    runCommand(MARK_SOURCES)
    expect([node('c').mark, node('a').mark].every((mark) => mark !== undefined)).toBe(true)
    // One scenario to choose from, so the message names none.
    expect(toasts()).toContain(sourcesMarked(2, 1, BY_COLOUR, 'work'))
  })

  it('counts the scenarios as the picker lists them: the built-in one is not counted beside a scenario of the drawing that bears its name', () => {
    ui().setScenario(useDoc.getState().addScenario({ name: BUILT_IN_SCENARIOS[0].name, starts: [{ at: { node: 'c' }, when: 0 }] }))
    runCommand(MARK_SOURCES)
    // One scenario to choose from, so the message names none.
    expect(toasts()).toContain(sourcesMarked(2, 1, BY_COLOUR, 'work'))
  })

  it('leaves a source that has a mark as it is', () => {
    setMark(['a'], { color: '#123456' })
    expect(enabled(MARK_SOURCES)).toBe(false)
    expect(node('a').mark).toEqual({ color: '#123456' })
  })

  /** The commands' small document with more sources beside "Client": `Source 2` and so on, each joined to "Route". */
  function withSources(count: number): ArchDocument {
    const drawing = sampleDocument()
    for (let i = 2; i <= count; i++) {
      drawing.nodes[`s${i}`] = createNode({ id: `s${i}`, layerId: 'base', x: -240, z: i * 120, label: `Source ${i}` })
      drawing.edges[`s${i}-b`] = createEdge({ id: `s${i}-b`, source: `s${i}`, target: 'b' })
    }
    return drawing
  }
  const marksOf = () => Object.values(doc().nodes).flatMap((shape) => shape.mark ?? [])
  /** How many of the marks look the same as another of them, as what travels in this interface is drawn. */
  const alike = (travels: 'work' | 'data') => marksOf().filter((one) => marksOf().some((other) => other !== one && sameLook(one, other, travels))).length

  it('with seven sources in AI factory gives the seventh a form of its own, so that no two look the same, and says "colour or form"', () => {
    resetApp(withSources(7))
    runCommand(MARK_SOURCES)
    expect(marksOf()).toHaveLength(7)
    expect(alike('work')).toBe(0)
    expect(node('s7').mark).toEqual({ color: MARK_COLOURS[0].color, form: 'diamond' })
    expect(toasts().at(-1)).toBe('Marked 7 sources, each with its own colour or form. What leaves one keeps both all the way.')
  })

  it('with seven sources in Basic, where a dot has no form, says that two share a colour, and names them', () => {
    resetApp(withSources(7))
    ui().setAppMode('basic')
    runCommand(MARK_SOURCES)
    expect(marksOf()).toHaveLength(7)
    expect(marksOf().every((mark) => mark.form === undefined)).toBe(true)
    expect(toasts().at(-1)).toBe('Marked 7 sources. There are more sources than colours: 2 share a colour (Client and Source 7). To tell them apart, select one and give it a colour of its own.')
  })

  it('with twenty-five sources says the truth in both interfaces: the looks run out, so some share one, by name', () => {
    resetApp(withSources(25))
    runCommand(MARK_SOURCES)
    expect(alike('work')).toBe(2)
    expect(toasts().at(-1)).toBe(
      'Marked 25 sources. There are more sources than colours and forms: 2 share a colour and a form (Client and Source 25). To tell them apart, select one and give it a colour of its own.',
    )
    resetApp(withSources(25))
    ui().setAppMode('basic')
    runCommand(MARK_SOURCES)
    expect(toasts().at(-1)).toBe(
      'Marked 25 sources. There are more sources than colours: 25 share a colour (Client, Source 2, Source 3 and 22 more). To tell them apart, select one and give it a colour of its own.',
    )
  })

  it('names the sources that look the same as the stage draws them', () => {
    resetApp(withSources(7))
    ui().setAppMode('basic')
    showLaterNames({ a: 'Night client' })
    runCommand(MARK_SOURCES)
    expect(toasts().at(-1)).toContain('2 share a colour (Night client and Source 7).')
  })

  it('never says "each with its own colour" of sources that share one: a seventh source marked later, in Basic', () => {
    resetApp(withSources(6))
    ui().setAppMode('basic')
    runCommand(MARK_SOURCES)
    expect(toasts().at(-1)).toBe(sourcesMarked(6, 1, BY_COLOUR, 'data'))
    useDoc.getState().apply((draft) => {
      draft.nodes.s7 = createNode({ id: 's7', layerId: 'base', x: -240, z: 840, label: 'Source 7' })
      draft.edges['s7-b'] = createEdge({ id: 's7-b', source: 's7', target: 'b' })
    })
    runCommand(MARK_SOURCES)
    expect(toasts().at(-1)).toBe('Marked 1 source. There are more sources than colours: 2 share a colour (Client and Source 7). To tell them apart, select one and give it a colour of its own.')
  })

  it('is titled as the menus name it', () => {
    expect(getCommand(MARK_SOURCES)?.title).toBe(SOURCES_TITLE)
    expect(getCommand(MARK_CLEAR)?.title).toBe(CLEAR_TITLE)
  })
})

describe('"Take every mark away"', () => {
  it('is greyed with its reason where no shape is marked', () => {
    expect(enabled(MARK_CLEAR)).toBe(false)
    expect(commandUnavailable(MARK_CLEAR)).toBe(NO_MARKS)
  })

  it('takes them all away as one undo step, and says how many', () => {
    setMark(['a', 'c'], { color: '#0072b2' })
    const before = steps()
    runCommand(MARK_CLEAR)
    expect(Object.values(doc().nodes).some((shape) => 'mark' in shape)).toBe(false)
    expect(steps()).toBe(before + 1)
    expect(toasts()).toContain(marksCleared(2))
    useDoc.getState().undo()
    expect(node('c').mark).toEqual({ color: '#0072b2' })
  })
})
