// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addDecision } from '../../model/decisions'
import { about, fields } from '../../model/decisions.testkit'
import { createNode } from '../../model/defaults'
import { READY_STATES, STATE_MAX_LENGTH } from '../../model/shapeState'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { ABOUT_FOLD } from '../aws/standsFor'
import { factUnkept, forgetNewFacts } from '../factory/build/panel/newFacts'
import { resetFolds } from '../factory/build/panel/fieldParts'
import { ShapeRunSections } from '../factory/build/panel/ShapeRunSections'
import { click, enter, leave, mount, prepare, type, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { registerInspectorSections } from '../factory/slots'
import { Inspector } from '../Inspector'
import { ShapeOptionsDialog } from '../shapeOptions/ShapeOptionsDialog'
import { forgetShapeOptions, openShapeOptions } from '../shapeOptions/store'
import { LABEL_KEYS, LABEL_KEYS_CLOSING } from './fields'
import { forgetFolds } from './folds'
import { PART } from './partNames'
import type { PartId } from './partNames'
import { PartBody } from './PartBody'
import { partsShown, partTitle, SHAPE_PARTS } from './shapeParts'
import type { PartSelection } from './shapeParts'
import { NO_STATE, READY_STATES_BUTTON, STATE_ROW, stateFull, STATES_DIFFER } from './stateWords'

/**
 * THE TEST THAT KEEPS TWO VIEWS ONE. What a shape has is one list of parts (shapeParts.tsx), and the right bar and
 * the dialog of a shape's options are two views of it. This half holds the right bar to the list, on the real
 * stores and with the Build view's real fields: for seven selections, in both interfaces, the bar draws exactly the
 * parts the list says are there, under the list's titles. (The dialog's seat adds the same of the dialog.) A part
 * that is added to the list and drawn by neither view, or by one, turns it red.
 */

/** The `data-part` names under an element, each once, sorted. Open every fold first: a folded fold draws no body. */
function partsDrawn(root: Element): string[] {
  const names = [...root.querySelectorAll<HTMLElement>('[data-part]')].flatMap((el) => (el.dataset.part ?? '').split(' '))
  return [...new Set(names)].sort()
}

/** Unfolds every section and every fold of the page that is folded, those inside one that was folded too. */
function openEveryFold(): void {
  for (let round = 0; round < 10; round++) {
    const folded = [...document.querySelectorAll<HTMLElement>('.k-section__toggle[aria-expanded="false"], .bf-fold__toggle[aria-expanded="false"]')]
    if (folded.length === 0) return
    folded.forEach(click)
  }
}

let stopSync: () => void
let takeBack: () => void

const doc = (): ArchDocument => useDoc.getState().doc
const nodes = (): NodeItem[] => Object.values(doc().nodes)
/** The first shape of the drawing that is so; the test stops where the example has none. */
function shape(what: string, is: (node: NodeItem) => boolean): ID {
  const found = nodes().find(is)
  if (!found) throw new Error(`The example has no ${what}.`)
  return found.id
}
const FILE_SHAPE = 'Developer'
const SOLO = 'solo'
const SLOT = 'slot'
/** "AI software factory", with a file that its shape "Developer" names, one agent more, which holds no diagram (every agent of the example holds one), and a plain shape that says what it is: a slot. */
function drawing(): ArchDocument {
  const sample = loadSample('ai-software-factory')
  if (!sample) throw new Error('The example "AI software factory" is gone.')
  sample.files = { f1: { name: 'notes.pdf', type: 'application/pdf', bytes: 1200, hash: 'a'.repeat(64) } }
  const named = Object.values(sample.nodes).find((node) => node.label === FILE_SHAPE)
  if (!named) throw new Error(`The example has no shape "${FILE_SHAPE}".`)
  named.file = 'f1'
  sample.nodes[SOLO] = createNode({ id: SOLO, layerId: named.layerId, concept: 'ephemeral-agent', x: 0, z: 0, label: 'Solo agent' })
  sample.nodes[SLOT] = { ...createNode({ id: SLOT, layerId: named.layerId, x: 0, z: 200, label: 'Merge gate' }), factory: { facts: { is: 'gate-merge' } } }
  return sample
}

/** The seven selections, each as the ids of its shapes and of its connectors. */
const FIXTURES: ReadonlyArray<{ name: string; pick: () => { nodeIds: ID[]; edgeIds: ID[] } }> = [
  { name: 'an agent with no diagram inside', pick: () => ({ nodeIds: [agent()], edgeIds: [] }) },
  { name: 'a shape that holds a diagram', pick: () => ({ nodeIds: [shape('shape with a diagram inside', (n) => n.explodesTo !== undefined)], edgeIds: [] }) },
  { name: 'a zone', pick: () => ({ nodeIds: [shape('zone', (n) => n.kind === 'zone')], edgeIds: [] }) },
  { name: 'a file shape', pick: () => ({ nodeIds: [shape('file shape', (n) => n.file !== undefined)], edgeIds: [] }) },
  { name: 'three shapes together', pick: () => ({ nodeIds: nodes().filter((n) => n.kind !== 'zone').slice(0, 3).map((n) => n.id), edgeIds: [] }) },
  { name: 'a shape and a connector together', pick: () => ({ nodeIds: [agent()], edgeIds: [Object.keys(doc().edges)[0]] }) },
  { name: 'a slot', pick: () => ({ nodeIds: [SLOT], edgeIds: [] }) },
]
const agent = (): ID => shape('agent with no diagram inside', (n) => n.id === SOLO)

/** What both views know of a selection of the drawing. */
function selectionOf(nodeIds: readonly ID[], factory: boolean, together = false): PartSelection {
  return { nodes: nodeIds.map((id) => doc().nodes[id]), ids: [...nodeIds], factory, together }
}

function select(nodeIds: ID[], edgeIds: ID[] = []): void {
  act(() => useUI.getState().select({ nodeIds, edgeIds }))
}

function start(factory: boolean): void {
  useUI.setState({ appMode: factory ? 'factory' : 'basic', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, editing: null })
}

beforeEach(() => {
  prepare()
  resetFolds()
  forgetFolds()
  forgetNewFacts()
  useDoc.getState().setDocument(drawing())
  start(true)
  stopSync = startStoreSync()
  takeBack = registerInspectorSections({ Shape: ShapeRunSections })
})
afterEach(() => {
  unmountAll()
  takeBack()
  stopSync()
})

describe('the list of what a shape has', () => {
  it('has every part once, and no part that has no name', () => {
    expect(SHAPE_PARTS.map((part) => part.id).sort()).toEqual(Object.values(PART).sort())
  })

  it('says of a shape and a connector together only what is worth saying of many things at once', () => {
    expect(partsShown(selectionOf([agent()], true, true), doc())).toEqual([PART.explain, PART.decisions, PART.run, PART.about])
    expect(partsShown(selectionOf([agent()], false, true), doc())).toEqual([PART.explain])
  })

  it('has no part where no shape is selected', () => {
    expect(partsShown(selectionOf([], true), doc())).toEqual([])
  })
})

/** The title the right bar shows over a part's fields: its section's, for "About it" its fold's; null where the bar shows none. */
function titleOver(body: HTMLElement, id: PartId): string | null {
  if (id === PART.about) return body.querySelector(`[data-build-fold="${ABOUT_FOLD}"] .bf-fold__toggle`)?.textContent ?? null
  return body.closest('.k-section')?.querySelector('.k-section__name')?.textContent ?? null
}

describe.each([
  { ui: 'AI factory', factory: true },
  { ui: 'Basic', factory: false },
])('the right bar in $ui', ({ factory }) => {
  describe.each([{ decided: false }, { decided: true }])('on a drawing with a decision: $decided', ({ decided }) => {
    it.each(FIXTURES)('draws exactly the parts the list has for $name, under the list\'s titles', ({ pick }) => {
      start(factory)
      const { nodeIds, edgeIds } = pick()
      if (decided) act(() => useDoc.getState().apply((d) => void addDecision(d as ArchDocument, 'k1', fields('One gateway', { about: [about(d as ArchDocument, { node: nodeIds[0] })] }))))
      const host = mount(<Inspector />)
      select(nodeIds, edgeIds)
      openEveryFold()
      const together = edgeIds.length > 0
      const selection = selectionOf(nodeIds, factory, together)
      const listed = partsShown(selection, doc())
      expect(partsDrawn(host)).toEqual([...listed].sort())

      for (const id of listed) {
        const body = host.querySelector<HTMLElement>(`[data-part~="${id}"]`)!
        const shown = titleOver(body, id)
        // Two exceptions, each the bar's own frame: Basic's look stands straight under the panel's header, with
        // no title; and with connectors selected too the run's section says whose it is.
        if (!factory && (id === PART.name || id === PART.colours)) expect(shown).toBeNull()
        else if (together && id === PART.run) expect(shown).toBe('Shapes in a run')
        else expect(shown).toBe(partTitle(id, selection, doc()))
      }
    })
  })
})

const labels = (host: Element) => [...host.querySelectorAll('.k-field__label')].map((el) => el.textContent)
const hint = (host: Element) => host.querySelector('.k-field__hint')?.textContent ?? null

describe('the name of a shape', () => {
  /** A shape of that kind, added to the drawing and drawn as the part "name" in that view. */
  function nameOf(kind: NodeItem['kind'], view?: 'dialog'): HTMLElement {
    act(() => useDoc.getState().apply((d) => void (d.nodes.fresh = createNode({ id: 'fresh', layerId: d.layers[0].id, kind, label: 'Fresh' }))))
    return mount(<PartBody part={PART.name} selection={selectionOf(['fresh'], true)} view={view} />)
  }

  it('is called "Name"', () => {
    expect(labels(nameOf('box'))).toEqual(['Kind', 'Name', 'State'])
    expect(labels(nameOf('zone'))).toEqual(['Kind', 'Name', 'State'])
  })

  it('is called "Text" for a text and for a note, whose words are all they are', () => {
    expect(labels(nameOf('text'))).toEqual(['Kind', 'Text', 'State'])
    expect(labels(nameOf('note'))).toEqual(['Kind', 'Text', 'State'])
  })

  it('says in the right bar what Enter does there, and in the dialog that Enter also closes', () => {
    const bar = nameOf('box')
    act(() => bar.querySelector('textarea')!.focus())
    expect(hint(bar)).toBe(LABEL_KEYS)
    const dialog = nameOf('box', 'dialog')
    act(() => dialog.querySelector('textarea')!.focus())
    expect(hint(dialog)).toBe(LABEL_KEYS_CLOSING)
  })

  it('has the row "State" under it in the right bar alone: the dialog keeps its head', () => {
    expect(labels(nameOf('box', 'dialog'))).toEqual(['Kind', 'Name'])
    expect(labels(nameOf('text', 'dialog'))).toEqual(['Kind', 'Text'])
  })
})

describe('the state of a shape', () => {
  /** The right bar with those shapes selected and every fold open. */
  function barFor(...ids: ID[]): HTMLElement {
    const host = mount(<Inspector />)
    select(ids)
    openEveryFold()
    return host
  }
  /** A state laid from outside the panel, as an agent lays one. */
  const lay = (id: ID, state: string) => act(() => useDoc.getState().updateNodes([id], { state }))
  const states = (...ids: ID[]) => ids.map((id) => doc().nodes[id].state)
  /** What a screen reader calls a control that a row names. */
  const named = (control: Element) => document.getElementById(control.getAttribute('aria-labelledby') ?? '')?.textContent
  const field = (host: Element) => [...host.querySelectorAll<HTMLInputElement>('input[type="text"]')].find((input) => named(input) === STATE_ROW)!
  const button = (host: Element) => host.querySelector<HTMLButtonElement>(`button[aria-label="${READY_STATES_BUTTON}"]`)!
  const rows = () => [...document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')]
  const wordOf = (row: Element) => row.querySelector('.k-menu__label')?.textContent
  /** The rows of the list, each with whether it is ticked; the list is left closed. */
  function offered(host: Element): Array<[string | null | undefined, boolean]> {
    click(button(host))
    const said = rows().map((row): [string | null | undefined, boolean] => [wordOf(row), row.getAttribute('aria-checked') === 'true'])
    click(button(host))
    return said
  }
  const ticked = (host: Element) => offered(host).filter(([, on]) => on).map(([word]) => word)
  function press(host: Element, word: string): void {
    click(button(host))
    click(rows().find((row) => wordOf(row) === word)!)
  }

  it('shows the state to the letter, "None" in an empty field where no shape has one and "Mixed" where the shapes differ, and a state that arrives shows at once', () => {
    const host = barFor(SOLO, SLOT)
    expect([field(host).value, field(host).placeholder]).toEqual(['', NO_STATE])
    lay(SOLO, 'In review')
    expect([field(host).value, field(host).placeholder]).toEqual(['', STATES_DIFFER])
    lay(SLOT, 'in review')
    expect([field(host).value, field(host).placeholder]).toEqual(['', STATES_DIFFER])
    lay(SLOT, 'In review')
    expect(field(host).value).toBe('In review')
  })

  it('is a text field named "State" and a button named "Ready states" that opens a menu of six rows, each saying whether it is ticked', () => {
    const host = barFor(SOLO)
    expect(named(field(host))).toBe(STATE_ROW)
    expect(button(host).getAttribute('aria-haspopup')).toBe('menu')
    expect(offered(host)).toEqual([[NO_STATE, true], ...READY_STATES.map((word) => [word, false])])
  })

  it('keeps a word typed with Enter, and nothing more on leaving, as one undo step for every selected shape; an emptied field and the typed word "None" take the state off', () => {
    const host = barFor(SOLO, SLOT)
    const steps = undoSteps()
    enter(field(host), ' In review ')
    leave(field(host))
    expect(states(SOLO, SLOT)).toEqual(['In review', 'In review'])
    expect(field(host).value).toBe('In review')
    expect(undoSteps()).toBe(steps + 1)
    type(field(host), '')
    leave(field(host))
    expect(Object.keys(doc().nodes[SOLO])).not.toContain('state')
    expect(undoSteps()).toBe(steps + 2)
    enter(field(host), 'built')
    enter(field(host), NO_STATE.toLowerCase())
    expect(states(SOLO, SLOT)).toEqual([undefined, undefined])
    expect([field(host).value, field(host).placeholder]).toEqual(['', NO_STATE])
    expect(undoSteps()).toBe(steps + 4)
  })

  it('ticks the row that every selected shape says, in any capitals, and no row where they say a word of their own; a press on a row writes its word in one undo step, and the ticked row pressed again files none', () => {
    const host = barFor(SOLO, SLOT)
    lay(SOLO, 'Tested')
    lay(SLOT, 'tested')
    expect(ticked(host)).toEqual(['tested'])
    lay(SLOT, 'my own')
    expect(ticked(host)).toEqual([])
    const steps = undoSteps()
    press(host, 'closed')
    expect(states(SOLO, SLOT)).toEqual(['closed', 'closed'])
    expect(field(host).value).toBe('closed')
    expect(ticked(host)).toEqual(['closed'])
    press(host, 'closed')
    expect(undoSteps()).toBe(steps + 1)
    act(() => useDoc.getState().undo())
    expect(states(SOLO, SLOT)).toEqual(['Tested', 'my own'])
    press(host, NO_STATE)
    expect(states(SOLO, SLOT)).toEqual([undefined, undefined])
    expect(ticked(host)).toEqual([NO_STATE])
    press(host, NO_STATE)
    expect(undoSteps()).toBe(steps + 1)
  })

  it('takes as many characters as a state can be and no more, and says so under the row once that many are in', () => {
    const host = barFor(SOLO)
    const saidUnder = () => document.getElementById(field(host).getAttribute('aria-describedby') ?? '')?.textContent
    expect(field(host).maxLength).toBe(STATE_MAX_LENGTH)
    type(field(host), 'x'.repeat(STATE_MAX_LENGTH - 1))
    expect(saidUnder()).toBeUndefined()
    type(field(host), 'x'.repeat(STATE_MAX_LENGTH))
    expect(saidUnder()).toBe(stateFull(STATE_MAX_LENGTH))
  })
})

describe('"Keep proportions"', () => {
  beforeEach(() => {
    act(() => useDoc.getState().apply((d) => void (d.nodes.pic = createNode({ id: 'pic', layerId: d.layers[0].id, kind: 'art', label: 'Picture' }))))
  })

  it('stays as it was set while the same shape is selected, and is on again with a new selection', () => {
    const host = mount(<Inspector />)
    const kept = (): HTMLInputElement => {
      openEveryFold()
      return host.querySelector<HTMLInputElement>('[role="switch"][aria-label="Keep proportions"]')!
    }
    select(['pic'])
    click(kept())
    select(['pic'])
    expect(kept().checked).toBe(false)

    select([agent()])
    select(['pic'])
    expect(kept().checked).toBe(true)
  })

  it('is one switch for the page: two views of a picture show it the same', () => {
    const selection = selectionOf(['pic'], true)
    const host = mount(
      <>
        <PartBody part={PART.geometry} selection={selection} />
        <PartBody part={PART.geometry} selection={selection} view="dialog" />
      </>,
    )
    const switches = () => [...host.querySelectorAll<HTMLInputElement>('[role="switch"][aria-label="Keep proportions"]')]
    const on = () => switches().map((el) => el.checked)
    expect(on()).toEqual([true, true])
    click(switches()[0])
    expect(on()).toEqual([false, false])
    click(switches()[1])
    expect(on()).toEqual([true, true])
  })
})

describe('a fact half typed', () => {
  const aboutFold = (host: Element) => host.querySelector(`[data-build-fold="${ABOUT_FOLD}"] .bf-fold__toggle`)!
  const box = (host: Element, name: string) => host.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)
  const button = (host: Element, words: string) => [...host.querySelectorAll('button')].find((each) => each.textContent === words)!

  it('is still in its row when the same shape is selected again, takes no keyboard then, and is one step when it is added', () => {
    const host = mount(<Inspector />)
    const first = agent()
    const other = shape('zone', (n) => n.kind === 'zone')
    select([first])
    click(aboutFold(host))
    click(button(host, 'Add a fact'))
    type(box(host, 'Name of the fact')!, 'On call')
    type(box(host, 'What the fact says')!, 'Thursdays')
    expect(factUnkept([first])).toBe(true)
    expect(factUnkept([other])).toBe(false)

    select([other])
    expect(box(host, 'Name of the fact')).toBeNull()
    act(() => (document.activeElement as HTMLElement | null)?.blur())
    select([first])
    expect(box(host, 'Name of the fact')?.value).toBe('On call')
    expect(box(host, 'What the fact says')?.value).toBe('Thursdays')
    expect(document.activeElement).not.toBe(box(host, 'Name of the fact'))

    const steps = undoSteps()
    click(button(host, 'Add'))
    expect(doc().nodes[first].factory?.facts?.['On call']).toBe('Thursdays')
    expect(undoSteps()).toBe(steps + 1)
    expect(factUnkept([first])).toBe(false)
  })

  it('is in its row whichever of the same shapes was selected first', () => {
    const host = mount(<Inspector />)
    const pair = [agent(), shape('shape "Developer"', (n) => n.label === FILE_SHAPE)]
    const otherOrder = [...pair].reverse()
    select(pair)
    click(aboutFold(host))
    click(button(host, 'Add a fact'))
    type(box(host, 'Name of the fact')!, 'Owner')
    type(box(host, 'What the fact says')!, 'Ana')

    select(otherOrder)
    expect(box(host, 'Name of the fact')?.value).toBe('Owner')
    expect(box(host, 'What the fact says')?.value).toBe('Ana')
    expect(factUnkept(otherOrder)).toBe(true)
  })

  it('is put away with what was typed by the button on its row, and the keyboard goes to "Add a fact"', () => {
    const host = mount(<Inspector />)
    const first = agent()
    select([first])
    click(aboutFold(host))
    click(button(host, 'Add a fact'))
    type(box(host, 'Name of the fact')!, 'Half')

    click(host.querySelector('button[aria-label="Do not add this fact"]')!)
    expect(box(host, 'Name of the fact')).toBeNull()
    expect(factUnkept([first])).toBe(false)
    expect(document.activeElement).toBe(button(host, 'Add a fact'))
    click(button(host, 'Add a fact'))
    expect(box(host, 'Name of the fact')?.value).toBe('')
  })
})

describe('a part drawn with no frame, as the dialog draws it', () => {
  const part = (id: PartId, nodeIds: ID[]) => mount(<PartBody part={id} selection={selectionOf(nodeIds, true)} view="dialog" />)

  it('"run" is the rows of a run with nothing of "About it"', () => {
    const host = part(PART.run, [agent()])
    expect(host.querySelector('[data-build-run]')).not.toBeNull()
    expect(host.querySelector(`[data-build-fold="${ABOUT_FOLD}"]`)).toBeNull()
    expect(labels(host)).not.toContain('Status')
  })

  it('"about" is the rows of "About it" with no fold round them and no row of a run', () => {
    const host = part(PART.about, [agent()])
    expect(labels(host)).toEqual(expect.arrayContaining(['Status', 'Notes']))
    expect(host.querySelector('.bf-fold')).toBeNull()
    expect(host.querySelector('[data-build-run]')).toBeNull()
  })

  it('"explain", "decisions" and "file" are their rows with no section round them', () => {
    const file = shape('file shape', (n) => n.file !== undefined)
    for (const [id, row] of [[PART.explain, '[data-testid="explain-section"]'], [PART.decisions, '[data-decisions="fold"]'], [PART.file, '[data-testid="file-facts"]']] as const) {
      const host = part(id, [file])
      expect(host.querySelector(row), id).not.toBeNull()
      expect(host.querySelector('.k-section'), id).toBeNull()
      expect(partsDrawn(host), id).toEqual([id])
    }
  })
})

/**
 * THE DIALOG'S HALF. The dialog of a shape's options (src/ui/shapeOptions) is the second view of the list: for the
 * same seven selections, in both interfaces, it draws exactly the parts the list says are there, the name over its
 * tabs and the others on them, and every title over a part is the list's. (The sixth selection, a shape with a
 * connector, is opened as the command opens it: the connector is let go and the dialog is about the shape alone.)
 */
describe.each([
  { ui: 'AI factory', factory: true },
  { ui: 'Basic', factory: false },
])('the dialog of a shape\'s options in $ui', ({ factory }) => {
  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!
  /** The title the dialog shows over a part's fields: the heading before them, else the tab's own. */
  const titleInDialog = (body: Element, tab: Element): string | null => (body.previousElementSibling?.matches('h3') ? body.previousElementSibling.textContent : tab.textContent)

  beforeEach(() => {
    forgetShapeOptions()
    useUI.setState({ dialog: null })
  })

  describe.each([{ decided: false }, { decided: true }])('on a drawing with a decision: $decided', ({ decided }) => {
    it.each(FIXTURES)('draws exactly the parts the list has for $name, under the list\'s titles', ({ pick }) => {
      start(factory)
      const { nodeIds, edgeIds } = pick()
      if (decided) act(() => useDoc.getState().apply((d) => void addDecision(d as ArchDocument, 'k1', fields('One gateway', { about: [about(d as ArchDocument, { node: nodeIds[0] })] }))))
      mount(<ShapeOptionsDialog />)
      select(nodeIds, edgeIds)
      act(() => openShapeOptions())
      expect(useUI.getState().selection.edgeIds).toEqual([])
      const selection = selectionOf(nodeIds, factory)
      const listed = partsShown(selection, doc())

      // Over the tabs: the name, with no title of its own.
      const drawn = new Set(partsDrawn(dialog().querySelector('[data-testid="shape-options"] > :first-child')!))
      expect([...drawn]).toEqual([PART.name])
      for (const tab of dialog().querySelectorAll('[role="tab"]')) {
        click(tab)
        openEveryFold()
        const panel = dialog().querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!
        for (const id of partsDrawn(panel) as PartId[]) {
          expect(drawn.has(id), `${id} is drawn twice`).toBe(false)
          drawn.add(id)
          expect(titleInDialog(panel.querySelector(`:scope > [data-part~="${id}"]`)!, tab), id).toBe(partTitle(id, selection, doc()))
        }
      }
      expect([...drawn].sort()).toEqual([...listed].sort())
    })
  })
})
