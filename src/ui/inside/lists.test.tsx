// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFactory } from '../../factory/engine/graph'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Toolbar } from '../kit'
import { nameOf } from './ends'
import { registerInsideGraph } from './graphDoor'
import { InsideButton } from './InsideButton'
import { InsideField } from './InsideField'
import { registerGoOutside } from './outsideDoor'
import { WaysList } from './WaysList'

/**
 * The button of the bar, the field of the panel and the list "Ways in and out", wired to the real stores in a
 * DOM without layout. The same rows everywhere; nothing at all where no end applies.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
// A menu opened from the keyboard brings its row into view: this DOM has no layout to scroll.
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}

const s = () => useDoc.getState()
const shape = (nodes: Record<string, NodeItem>, label: string): NodeItem => Object.values(nodes).find((node) => nameOf(node) === label)!
function connector(doc: ArchDocument, from: string, to: string): EdgeItem {
  const a = shape(doc.nodes, from).id
  const b = shape(doc.nodes, to).id
  return Object.values(doc.edges).find((edge) => edge.source.nodeId === a && edge.target.nodeId === b)!
}

let host: HTMLDivElement
let root: Root
let into: EdgeItem
let back: EdgeItem
let plain: EdgeItem
let ci: ID
let lint: ID

function mount(ui: React.ReactNode): void {
  act(() => root.render(ui))
}
const text = (el: Element | null): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
/** The rows of the menu that is open: its words, '-' for a line, a tick in front of the one that holds. */
function rows(): string[] {
  const menus = [...document.querySelectorAll('[role="menu"]')]
  const menu = menus[menus.length - 1]
  if (!menu) return []
  return [...menu.querySelectorAll('[role="menuitem"],[role="menuitemcheckbox"],[role="separator"],.k-menu__heading')].map((el) =>
    el.getAttribute('role') === 'separator' ? '-' : `${el.getAttribute('aria-checked') === 'true' ? '✓ ' : ''}${text(el.querySelector('.k-menu__label') ?? el)}`,
  )
}
function open(button: Element | null): void {
  if (!(button instanceof HTMLElement)) throw new Error('no button')
  act(() => button.click())
}
function choose(label: string): void {
  const menus = [...document.querySelectorAll('[role="menu"]')]
  const row = [...menus[menus.length - 1].querySelectorAll('[role="menuitem"],[role="menuitemcheckbox"]')].find((el) => text(el.querySelector('.k-menu__label') ?? el) === label)
  if (!(row instanceof HTMLElement)) throw new Error(`no row "${label}"`)
  act(() => row.click())
}

beforeEach(() => {
  s().setDocument(loadSample('ai-software-factory')!)
  useUI.setState({ appMode: 'factory', selection: { nodeIds: [], edgeIds: [] } })
  registerInsideGraph(() => readFactory(s().doc))
  const doc = s().doc
  into = connector(doc, 'Source control', 'CI pipeline')
  back = connector(doc, 'CI pipeline', 'Coding agent')
  plain = connector(doc, 'Pull request', 'Source control')
  ci = shape(doc.nodes, 'CI pipeline').id
  lint = shape(doc.diagrams!.g_inside_ci.nodes, 'Lint').id
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  registerInsideGraph(null)
})

describe('the button by a selected connector', () => {
  const bar = (edgeId: ID | null) => (
    <Toolbar aria-label="Selection">
      <InsideButton edgeId={edgeId} />
    </Toolbar>
  )

  it('is nothing for a connector that ends at no shape with a diagram inside, and for several connectors', () => {
    mount(bar(plain.id))
    expect(host.querySelector('button')).toBeNull()
    mount(bar(null))
    expect(host.querySelector('button')).toBeNull()
  })

  it('says what holds, with the name the app chooses in AI factory and without it in Basic', () => {
    mount(bar(into.id))
    const button = host.querySelector('button.inside-button')
    expect(button?.getAttribute('aria-label')).toBe('Goes in where the app chooses: PR event')
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(host.querySelector('button.inside-button')?.getAttribute('aria-label')).toBe('Goes in where the app chooses')
  })

  it('lists nothing said first, then the shapes as the drawing is read, last "Open it and show me"; a choice is one undo step', () => {
    mount(bar(into.id))
    open(host.querySelector('button.inside-button'))
    expect(rows()).toEqual(['✓ Where the app chooses', '-', 'Lint', 'Failed build', 'PR event', 'Build', 'Unit tests', 'Integration tests', 'All green?', 'Ready for review', 'Security scan', '-', 'Open it and show me'])
    const steps = s().past.length
    choose('Lint')
    expect(s().doc.edges[into.id].target.inside).toBe(lint)
    expect(s().past.length).toBe(steps + 1)
    expect(host.querySelector('button.inside-button')?.getAttribute('aria-label')).toBe('Goes in at Lint')
    open(host.querySelector('button.inside-button'))
    expect(rows().filter((row) => row.startsWith('✓'))).toEqual(['✓ Lint'])
    choose('Where the app chooses')
    expect(Object.hasOwn(s().doc.edges[into.id].target, 'inside')).toBe(false)
  })

  it('has two headed parts where both ends apply, the starting end first (the Coding agent’s inside has several ways in)', () => {
    mount(bar(back.id))
    expect(host.querySelector('button.inside-button')?.getAttribute('aria-label')).toBe('When the inside is done. Goes in where the app chooses: Trigger, or another by the kind of work')
    open(host.querySelector('button.inside-button'))
    const list = rows()
    expect(list[0]).toBe('Inside CI pipeline: comes out of')
    expect(list[1]).toBe('✓ When the inside is done')
    expect(list).toContain('Only work that ends at this shape leaves here.')
    expect(list).toContain('Inside Coding agent: goes in at')
    expect(list.filter((row) => row === 'Open it and show me')).toHaveLength(2)
  })

  it('greys a shape left out of runs, with its reason, in AI factory', () => {
    s().apply((d) => {
      d.diagrams!.g_inside_ci.nodes[lint].factory = { role: 'none' }
    })
    mount(bar(into.id))
    open(host.querySelector('button.inside-button'))
    const row = [...document.querySelectorAll('[role="menuitemcheckbox"],[role="menuitem"]')].find((el) => text(el.querySelector('.k-menu__label') ?? el) === 'Lint')
    expect(row?.getAttribute('aria-disabled') === 'true' || (row as HTMLButtonElement | undefined)?.disabled === true).toBe(true)
    expect(text(row ?? null)).toContain('takes no part in a run')
  })
})

describe('the field of "Where it attaches"', () => {
  it('stands only at an end whose shape has a diagram inside, and says the shape or "Where the app chooses"', () => {
    mount(<InsideField edgeId={into.id} end="source" />)
    expect(host.textContent).toBe('')
    mount(<InsideField edgeId={into.id} end="target" />)
    expect(text(host)).toBe('Goes in atWhere the app chooses')
    open(host.querySelector('button.inside-field'))
    choose('Lint')
    expect(s().doc.edges[into.id].target.inside).toBe(lint)
    expect(text(host)).toBe('Goes in atLint')
    mount(<InsideField edgeId={back.id} end="source" />)
    expect(text(host)).toBe('Comes out ofWhen the inside is done')
  })

  it('has the rows of the bar’s list for its end, to the last one, "Open it and show me"', () => {
    mount(<InsideField edgeId={into.id} end="target" />)
    open(host.querySelector('button.inside-field'))
    expect(rows()).toEqual(['✓ Where the app chooses', '-', 'Lint', 'Failed build', 'PR event', 'Build', 'Unit tests', 'Integration tests', 'All green?', 'Ready for review', 'Security scan', '-', 'Open it and show me'])
    choose('Where the app chooses')
    // A way out: the line about the rest stands under the shapes, and "Open it and show me" is still the last.
    mount(<InsideField edgeId={back.id} end="source" />)
    open(host.querySelector('button.inside-field'))
    expect(rows()[0]).toBe('✓ When the inside is done')
    expect(rows().slice(-4)).toEqual(['-', 'Only work that ends at this shape leaves here.', '-', 'Open it and show me'])
  })
})

describe('"Ways in and out"', () => {
  it('lists every connector of the shape, each named for the other shape, each with its field', () => {
    mount(<WaysList nodeId={ci} />)
    const list = host.querySelector('[data-testid="inside-ways"]')
    expect(text(list?.querySelector('.insp-subhead') ?? null)).toBe('Ways in and out')
    expect([...host.querySelectorAll('button.inside-field')].map(text)).toEqual(['Where the app chooses', 'When the inside is done', 'When the inside is done'])
    expect(text(list)).toContain('from Source control')
    expect(text(list)).toContain('to Unit tests')
    expect(text(list)).toContain('to Coding agent · failed')
    open(host.querySelectorAll('button.inside-field')[0])
    choose('Lint')
    expect(s().doc.edges[into.id].target.inside).toBe(lint)
    expect([...host.querySelectorAll('button.inside-field')].map(text)[0]).toBe('Goes in at Lint')
  })

  it('each field has the rows of the bar’s list: at the outer shape the last is "Open it and show me"; inside, where it is open, there is none, and the first is "Go to" the shape outside', () => {
    mount(<WaysList nodeId={ci} />)
    open(host.querySelectorAll('button.inside-field')[0])
    expect(rows()).toEqual(['✓ Where the app chooses', '-', 'Lint', 'Failed build', 'PR event', 'Build', 'Unit tests', 'Integration tests', 'All green?', 'Ready for review', 'Security scan', '-', 'Open it and show me'])
    choose('Where the app chooses')
    act(() => {
      s().enterDiagram(ci)
    })
    mount(<WaysList through />)
    open(host.querySelectorAll('button.inside-field')[0])
    expect(rows()).toEqual(['Go to Source control', '-', '✓ Where the app chooses', '-', 'Lint', 'Failed build', 'PR event', 'Build', 'Unit tests', 'Integration tests', 'All green?', 'Ready for review', 'Security scan'])
    choose('Where the app chooses')
  })

  it('“Go to” the shape outside leaves by the going the stage handed in, by the connector and its end; with none handed in it does nothing', () => {
    act(() => {
      s().enterDiagram(ci)
    })
    mount(<WaysList through />)
    const before = s().doc
    open(host.querySelectorAll('button.inside-field')[0])
    choose('Go to Source control')
    expect(s().doc).toBe(before)

    const going = vi.fn(() => true)
    registerGoOutside(going)
    open(host.querySelectorAll('button.inside-field')[0])
    choose('Go to Source control')
    registerGoOutside(null)
    // A click a program made (the test's) is no press of the pointer.
    expect(going.mock.calls).toEqual([[{ edgeId: into.id, end: 'target' }, undefined, undefined]])
  })

  it('is nothing for a shape with no diagram inside, and at the root for the panel with nothing selected', () => {
    mount(<WaysList nodeId={shape(s().doc.nodes, 'Source control').id} />)
    expect(host.textContent).toBe('')
    mount(<WaysList through />)
    expect(host.textContent).toBe('')
  })

  it('inside the shape, lists the connectors of the shape the person came through and writes the diagram above', () => {
    act(() => {
      s().enterDiagram(ci)
    })
    mount(<WaysList through />)
    expect(text(host.querySelector('.insp-subhead'))).toBe('Ways in and out of CI pipeline')
    expect([...host.querySelectorAll('button.inside-field')]).toHaveLength(3)
    const steps = s().past.length
    open(host.querySelectorAll('button.inside-field')[0])
    choose('Lint')
    expect(s().doc.trail![0].edges[into.id].target.inside).toBe(lint)
    expect(s().past.length).toBe(steps + 1)
    expect([...host.querySelectorAll('button.inside-field')].map(text)[0]).toBe('Goes in at Lint')
  })
})
