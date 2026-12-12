// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { commandMeta } from '../../commands/meta'
import { chordConflicts, getCommand, isEnabled, runCommand } from '../../commands/registry'
import { createNode } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { registryLookup, resolveMenu } from '../chrome/menuModel'
import type { MenuContext } from '../chrome/menuModel'
import { menusFor } from '../chrome/menuSpec'
import { choiceList } from '../connectTo/choices'
import { forgetMoves } from './door'
import MoveIntoBody from './MoveIntoBody'
import { targetsFor } from './targets'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

beforeAll(() => {
  Element.prototype.scrollIntoView ??= () => {}
  registerAllCommands()
})

beforeEach(() => {
  forgetMoves()
  resetApp(ticketToPullRequest('classic'))
})

const MOVE_INTO = 'diagram.moveInto'
const command = () => getCommand(MOVE_INTO)!
const held = (shape: ID): string[] => Object.keys(doc().diagrams?.[doc().nodes[shape].explodesTo as ID]?.nodes ?? {})

describe('the command "Move into the diagram inside…"', () => {
  it('is in View, with a hint and the words a person would type, and takes no key from another command', () => {
    expect(command()).toMatchObject({ title: 'Move into the diagram inside…', group: 'View' })
    expect(command().keys ?? []).toEqual([])
    expect(commandMeta(MOVE_INTO)?.hint).toBe('The selected shapes go into the diagram inside another shape')
    for (const word of ['drag', 'drop', 'put', 'nest', 'group', 'inside', 'folder']) expect(command().keywords).toContain(word)
    expect(chordConflicts().filter((clash) => JSON.stringify(clash).includes(MOVE_INTO))).toEqual([])
  })

  it('is there in Basic too, as the drag is', () => {
    useUI.setState({ appMode: 'basic' })
    select(['n_pull_request'])
    expect(isEnabled(command())).toBe(true)
  })

  it('is available with a shape selected, and says what to do first when it is not', () => {
    const unavailable = (): string | undefined => {
      const said = commandMeta(MOVE_INTO)?.unavailable
      return typeof said === 'function' ? said() : said
    }
    expect(isEnabled(command())).toBe(false)
    expect(unavailable()).toBe('Select a shape first')
    select([], ['e_pull_request_to_ci'])
    expect(isEnabled(command())).toBe(false)
    select(['n_pull_request'])
    expect(isEnabled(command())).toBe(true)
    expect(unavailable()).toBeUndefined()
    resetApp({ ...ticketToPullRequest('classic'), nodes: { only: createNode({ id: 'only', label: 'Alone', layerId: doc().groundLayerId }) }, edges: {} } as ArchDocument)
    select(['only'])
    expect(isEnabled(command())).toBe(false)
    expect(unavailable()).toBe('There is no other shape on this diagram to move it into')
  })

  it('opens its dialog and changes nothing', () => {
    const before = doc()
    select(['n_pull_request'])
    expect(runCommand(MOVE_INTO)).toBe(true)
    expect(ui().dialog).toBe('moveInto')
    expect(doc()).toBe(before)
  })

  it('has its row in View, Diagram inside, after "Unwrap this shape", and the greyed row says why', () => {
    const context: MenuContext = { lookup: registryLookup, doc: doc(), viewMode: '2d' }
    const view = resolveMenu(menusFor('factory').find((menu) => menu.id === 'view')!.entries, context)
    const inside = view.find((row) => row.type === 'submenu' && row.title === 'Diagram inside')
    const rows = inside?.type === 'submenu' ? inside.rows.flatMap((row) => (row.type === 'command' ? [row] : [])) : []
    const at = rows.findIndex((row) => row.id === MOVE_INTO)
    expect(rows[at - 1]?.id).toBe('diagram.unwrap')
    expect(rows[at]).toMatchObject({ title: 'Move into the diagram inside…', enabled: false, reason: 'Select a shape first' })
  })
})

describe('the shapes the dialog lists', () => {
  const rows = (going: ID[], typed = '') => choiceList(targetsFor(doc(), going), typed).rows.map((row) => [row.name, row.hint, row.disabled === true])

  it('are every other shape of the diagram, each saying whether it has a diagram inside or gets one', () => {
    useDoc.getState().createSubDiagram('n_reviewer_agent')
    const listed = rows(['n_pull_request'])
    expect(listed).toHaveLength(Object.keys(doc().nodes).length - 1)
    expect(listed.find(([name]) => name === 'Pull request')).toBeUndefined()
    expect(listed.find(([name]) => name === 'CI pipeline')?.[1]).toContain('A diagram will be made')
    expect(listed.find(([name]) => name === 'Reviewer agent')?.[1]).toContain('Has a diagram inside')
    expect(listed.every(([, , greyed]) => greyed === false)).toBe(true)
  })

  it('list a shape that cannot take them last, greyed, with the sentence that says why and what to do', () => {
    useDoc.getState().updateNode('n_ci', { locked: true })
    useDoc.getState().apply((d) => {
      d.nodes.note = createNode({ id: 'note', kind: 'note', label: 'Remember', layerId: d.nodes.n_ci.layerId, x: 0, z: 900 })
      d.nodes.zone = createNode({ id: 'zone', kind: 'zone', label: 'A zone', layerId: d.nodes.n_ci.layerId, x: 0, z: 1400 })
    })
    const listed = rows(['n_pull_request'])
    expect(listed.slice(-2)).toEqual([
      ['CI pipeline', 'CI pipeline is locked: unlock it to put shapes inside it.', true],
      ['Remember', 'A drop makes no diagram inside a note: Ctrl+Enter does.', true],
    ])
    // A zone is no target at all: nothing is said of it, so it is not listed.
    expect(listed.find(([name]) => name === 'A zone')).toBeUndefined()
  })

  it('are narrowed by what is typed, the best match first', () => {
    expect(rows(['n_pull_request'], 'ci')[0][0]).toBe('CI pipeline')
  })
})

describe('the dialog, by keys alone', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    select(['n_pull_request'])
    act(() => useUI.getState().openDialog('moveInto'))
    act(() => root.render(<MoveIntoBody />))
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  const field = (): HTMLInputElement => document.querySelector<HTMLInputElement>('[data-move-into] input')!
  const type = (text: string): void => {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), text)
      field().dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  const key = (name: string): void => act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
  const highlighted = (): string | undefined => document.querySelector('[role="option"][aria-selected="true"]')?.textContent ?? undefined

  it('says what goes in its title and every key it answers to under the list', () => {
    const dialog = document.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('Move Pull request into the diagram inside…')
    expect(dialog.querySelector('.connect-to__keys')?.textContent).toMatch(/Choose.*Move in.*Close/)
    expect(field().getAttribute('placeholder')).toBe('Type the name of the shape to move it into')
  })

  it('a typed name, then Enter: the shape goes in through the door, the dialog closes and one message says what was done', () => {
    type('ci pipeline')
    expect(highlighted()).toContain('CI pipeline')
    expect(ui().hoveredNodeId).toBe('n_ci')
    key('Enter')
    expect(ui().dialog).toBeNull()
    expect(held('n_ci')).toEqual(['n_pull_request'])
    expect(ui().selection.nodeIds).toEqual(['n_ci'])
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0]).toMatch(/^Made a diagram inside CI pipeline and moved Pull request into it\./)
  })

  const warns = (): Element => document.querySelector('[data-move-into-warns]')!

  it('says under the list, before Enter, what moving into the highlighted shape warns of, and nothing where it warns of nothing', () => {
    type('ci pipeline')
    expect(highlighted()).toContain('CI pipeline')
    expect(warns().getAttribute('role')).toBe('status')
    expect(warns().textContent).toBe('1 connector between them will be removed, and 3 story steps will lose it. 2 connectors that leave CI pipeline will carry no work: nothing inside ends “passed” or “failed” yet.')
    type('cloud computers')
    expect(highlighted()).toContain('Cloud computers')
    expect(warns().textContent).toBe('')
    // A run is not spoken of in Basic: the connector alone.
    act(() => useUI.setState({ appMode: 'basic' }))
    type('ci pipeline')
    expect(warns().textContent).toBe('1 connector between them will be removed, and 3 story steps will lose it.')
  })

  it('says it once when the highlight moves: a key that leaves the highlight where it is writes nothing in the line, and no row moves for it', () => {
    type('ci pipeline')
    const line = warns()
    expect(line.textContent).not.toBe('')
    // After the list in the dialog: what comes and goes there is under every row.
    expect(line.compareDocumentPosition(document.querySelector('[role="listbox"]')!) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    const watch = new MutationObserver(() => {})
    watch.observe(line, { childList: true, characterData: true, subtree: true })
    type('ci pipelin')
    type('ci pipe')
    expect(highlighted()).toContain('CI pipeline')
    expect(watch.takeRecords()).toEqual([])
    watch.disconnect()
  })

  it('the arrows walk the shapes that can take it, and Enter moves it into the highlighted one', () => {
    const first = highlighted()
    key('ArrowDown')
    const second = highlighted()
    expect(second).not.toBe(first)
    key('ArrowUp')
    expect(highlighted()).toBe(first)
    key('ArrowDown')
    key('Enter')
    const into = ui().selection.nodeIds[0]
    expect(second).toContain(doc().nodes[into].label)
    expect(held(into)).toEqual(['n_pull_request'])
  })

  it('Enter on the very name of a shape that cannot take it moves nothing, and the dialog says why', () => {
    act(() => useDoc.getState().updateNode('n_ci', { locked: true }))
    const before = doc()
    type('CI pipeline')
    key('Enter')
    expect(doc()).toBe(before)
    expect(ui().dialog).toBe('moveInto')
    expect(document.querySelector('[role="status"]')?.textContent).toBe('CI pipeline is locked: unlock it to put shapes inside it.')
  })
})
