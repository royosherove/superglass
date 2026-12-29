// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { getCommand, installHotkeys, runCommand, shortcutLabel } from '../../commands/registry'
import type { ArchDocument, ID } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { BlockDialog } from './BlockDialog'
import { NO_PLACE } from './offered'
import { INSERT_A_BLOCK } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

let uninstall = () => {}
let host: HTMLDivElement
let root: Root

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {}
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  resetApp(loadSample('ticket-to-pull-request') as ArchDocument)
  act(() => useUI.getState().setAppMode('factory'))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<BlockDialog />))
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  act(() => root.unmount())
  host.remove()
})

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)
const search = () => $<HTMLInputElement>('[data-blocks-search]')!
const insert = () => $<HTMLButtonElement>('[data-blocks-insert]')!
const says = () => $('[data-blocks-says]')?.textContent
const chosen = () => $('[role="option"][aria-selected="true"]')?.getAttribute('data-block')
const named = (name: string): ID => Object.values(doc().nodes).find((node) => node.label === name)?.id as ID
const into = (name: string): ID[] => Object.values(doc().edges).filter((edge) => edge.target.nodeId === named(name)).map((edge) => edge.id)
const story = (): string => doc().factory?.scenarios[0].name as string

function open(nodeIds: ID[], edgeIds: ID[] = []): void {
  select(nodeIds, edgeIds)
  act(() => void runCommand('insert.block'))
}

function type(text: string): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(search(), text)
    search().dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function key(target: Element, k: string): void {
  act(() => void target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })))
}

describe('the command "Insert a block…"', () => {
  it('has the one name, stands in Insert, and has no chord', () => {
    expect(getCommand('insert.block')).toMatchObject({ title: INSERT_A_BLOCK, group: 'Insert' })
    expect(shortcutLabel('insert.block')).toBeUndefined()
  })

  it('says what to select, and opens no dialog, for a selection that is no place for a block', () => {
    open([named('Reviewer'), named('Main branch'), named('CI pipeline')])
    expect(ui().dialog).toBeNull()
    expect(toasts()).toEqual([NO_PLACE])
  })
})

describe('the dialog, by the keyboard alone: Release gate on the connector into Main branch', () => {
  it('opens with the keyboard in the search, every block listed, and one sentence of what will happen', () => {
    const [cut] = into('Main branch')
    open([], [cut])
    expect(ui().dialog).toBe('block')
    expect(document.activeElement).toBe(search())
    expect([...document.querySelectorAll('[role="option"]')].map((row) => row.getAttribute('data-block'))).toEqual(['tickets', 'coding-agents', 'checks', 'review', 'release-gate', 'deploy'])
    // Tickets only start work: greyed here, so the first block that can land is chosen.
    expect($('[data-block="tickets"]')?.getAttribute('aria-disabled')).toBe('true')
    expect(chosen()).toBe('coding-agents')
    expect(says()).toContain('Coding agents goes between Reviewer and Main branch.')
  })

  it('finds the gate, says what will happen, and inserts it with Enter, Enter', () => {
    const [cut] = into('Main branch')
    const before = doc()
    open([], [cut])
    type('gate')
    expect(chosen()).toBe('release-gate')
    expect(says()).toBe(`Release gate goes between Reviewer and Main branch. Its 1 step goes into the 2 stories that travel that connector (“${story()}”, “${doc().factory?.scenarios[1].name}”), and each goes on to Main branch. What it sends back goes to Reviewer.`)
    expect($('[aria-label="In the story"]')).toBeNull()
    key(search(), 'Enter')
    expect(document.activeElement).toBe(insert())
    expect(doc()).toBe(before)
    act(() => insert().click())
    expect(ui().dialog).toBeNull()
    const landed = ui().selection.nodeIds
    expect(landed).toHaveLength(1)
    expect(doc().nodes[landed[0]].label).toBe('Approval')
    expect(doc().edges[cut].target.nodeId).toBe(landed[0])
    expect(ui().activeLayerId).toBe(doc().nodes[landed[0]].layerId)
    expect(toasts()[0]).toMatch(/^Inserted Release gate between Reviewer and Main branch: 1 shape, 2 connectors\. Its 1 step went into .* What it sends back goes to Reviewer\. .* takes it out\.$/)
    expect(toasts()[0]).not.toContain('New to fix')
  })

  it('gives the old selection and the layer that was in hand back with the Undo that takes the block out', () => {
    const [cut] = into('Main branch')
    const before = doc()
    const inHand = before.nodes[named('Main branch')].layerId
    act(() => ui().setActiveLayer(inHand))
    open([], [cut])
    type('gate')
    act(() => insert().click())
    expect(ui().activeLayerId).toBe(before.nodes[named('Reviewer')].layerId)
    act(() => useDoc.getState().undo())
    expect(doc()).toEqual(before)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [cut] })
    expect(ui().activeLayerId).toBe(inHand)
  })

  it('moves the choice with the arrows past a greyed block, and says so when nothing answers the search', () => {
    open([named('Main branch')])
    expect(chosen()).toBe('coding-agents')
    key(search(), 'ArrowUp')
    expect(chosen()).toBe('deploy')
    expect(says()).toContain('Deploy goes after Main branch.')
    key(search(), 'ArrowDown')
    expect(chosen()).toBe('coding-agents')
    type('kubernetes')
    expect($('[data-blocks-none]')?.textContent).toContain('No block answers “kubernetes”.')
    expect(insert().disabled).toBe(true)
  })

  it('leaves the document, the selection and the undo stack as they were when it is cancelled', () => {
    const [cut] = into('Main branch')
    const before = doc()
    const undoable = useDoc.getState().past.length
    open([], [cut])
    act(() => useUI.getState().openDialog(null))
    expect(doc()).toBe(before)
    expect(useDoc.getState().past.length).toBe(undoable)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [cut] })
  })
})

describe('after a shape', () => {
  it('that several hand-offs leave asks where, and the sentence follows the row', () => {
    open([named('CI pipeline')])
    type('gate')
    expect($('[aria-label="Where"]')).not.toBeNull()
    expect(says()).toContain('Release gate goes between CI pipeline and Reviewer agent.')
  })

  it('that nothing leaves lands Deploy after it, and the story goes on', () => {
    open([named('Main branch')])
    type('deploy')
    expect($('[aria-label="Where"]')).toBeNull()
    expect(says()).toBe(`Deploy goes after Main branch. Its 2 steps go into “${story()}” after step 11.`)
    act(() => insert().click())
    expect(ui().selection.nodeIds.map((id) => doc().nodes[id].label)).toEqual(['Deploy pipeline', 'Production'])
  })
})

describe('with nothing selected, and in Basic', () => {
  it('lands the block wired to nothing and says the three things that are left', () => {
    open([])
    type('gate')
    expect(says()).toBe('Release gate goes in free room, wired to nothing. Its 1 step is told in no story yet. What it sends back goes nowhere yet: draw it to where it should go.')
    act(() => insert().click())
    expect(toasts()[0]).toContain('Inserted Release gate in free room, wired to nothing: 1 shape, 0 connectors.')
    expect(toasts()[0]).toContain('What it sends back goes nowhere yet')
  })

  it('offers the same blocks in Basic and tells no step', () => {
    act(() => useUI.getState().setAppMode('basic'))
    const [cut] = into('Main branch')
    const steps = doc().factory?.scenarios.map((scenario) => scenario.steps.length)
    open([], [cut])
    type('gate')
    expect(says()).toBe('Release gate goes between Reviewer and Main branch. What it sends back goes to Reviewer.')
    act(() => insert().click())
    expect(doc().factory?.scenarios.map((scenario) => scenario.steps.length)).toEqual(steps)
    expect(doc().edges[cut].target.nodeId).toBe(ui().selection.nodeIds[0])
  })
})

describe('the names that the dialog and the toast say', () => {
  /** The names of the file, and those that the later phase draws. */
  const NAMES: Readonly<Record<string, string>> = { 'CI pipeline': 'Test bench', 'Coding agent': 'Night writer', 'Reviewer agent': 'Second look', 'Main branch': 'Trunk' }
  const asLater = (text: string | null | undefined): string => Object.entries(NAMES).reduce((said, [file, drawn]) => said.replaceAll(file, drawn), text ?? '')

  beforeEach(() => {
    act(() =>
      useDoc.getState().apply((drawing) => {
        drawing.phases = [{ id: 'p_first', name: 'First' }, { id: 'p_later', name: 'Later' }]
        for (const shape of Object.values(drawing.nodes)) if (NAMES[shape.label]) shape.later = [{ from: 'p_later', label: NAMES[shape.label] }]
      }),
    )
  })
  afterEach(() => act(() => useUI.getState().showPhase(null)))

  /** All the words of the dialog for a block after that shape under a phase, and of the toast that says what was done. */
  function insertedAfter(phase: string, shape: string): string[] {
    act(() => useUI.getState().showPhase(phase))
    open([named(shape)])
    type('Release gate')
    const words = [says() ?? '', $('[data-blocks-dialog]')?.textContent ?? '']
    act(() => insert().click())
    return [...words, toasts().at(-1) ?? '']
  }

  it('are those that the stage draws: in “Where”, in the sentence of what will happen and in the toast', () => {
    const later = insertedAfter('p_later', 'CI pipeline')
    for (const words of later) for (const file of Object.keys(NAMES)) expect(words).not.toContain(file)
    expect(later[0]).toContain('Test bench')
    expect(later[1]).toContain('Before Second look')
    expect(later[2]).toContain('Test bench')
  })

  it('are said of a shape that keeps a block out', () => {
    act(() => {
      useDoc.getState().updateNode(named('Main branch'), { locked: true })
      useUI.getState().showPhase('p_first')
    })
    open([named('Main branch')])
    type('Release gate')
    const file = says()
    expect(file).toContain('Main branch is locked')
    act(() => useUI.getState().showPhase('p_later'))
    expect(says()).toBe(asLater(file))
  })

  it('leave the drawing the names of the file: what lands and what the story is told are the same', () => {
    const before = Object.values(doc().nodes).map((node) => node.label)
    insertedAfter('p_later', 'CI pipeline')
    const after = JSON.stringify([Object.values(doc().nodes).map((node) => node.label), doc().factory?.scenarios.map((one) => one.steps)])
    for (const label of before) expect(after).toContain(label)
    for (const label of Object.values(NAMES)) expect(after).not.toContain(label)
  })
})
