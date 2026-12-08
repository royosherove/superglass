// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryCommands } from '../../../commands/defs/factory'
import { splitDefs } from '../../../commands/meta'
import { registerCommands } from '../../../commands/registry'
import { factoryDoc } from '../../../factory/engine/testkit'
import { createDocument } from '../../../model/defaults'
import { scenariosOf } from '../../../model/factory'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { HOVER_DELAY } from '../../kit/Tooltip'
import { ScenarioPicker } from '../ScenarioPicker'
import { SCENARIO_IS } from '../shellWords'
import './commands'
import { useStory } from './store'

/**
 * Is a story the same as a scenario? The Story tab says what a story is; what a scenario
 * is beyond that is said where a scenario is chosen: the tooltip of the strip's picker, to a pointer that rests
 * on it. This seat laid that line in the shell's picker and holds it here.
 *
 * A person who has made a new story must see what to do next and how to add to it:
 * in the view Story the picker's first way of making a scenario is "A new story", the view's
 * own command, which brings the Story tab to the front with the name ready and its ways to add a step in sight.
 * This seat laid that row too and holds it here; what the row is in the other views the shell's own test holds.
 */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', factoryView: 'story', scenarioId: null })
  useDoc.getState().setDocument(createDocument('Plain'))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('the picker of the strip says what a scenario is', () => {
  it('in its tooltip, after what a press does: a situation the factory runs in, and told step by step a story', () => {
    act(() => root.render(<ScenarioPicker />))
    const over = new MouseEvent('pointerover', { bubbles: true })
    Object.defineProperty(over, 'pointerType', { value: 'mouse' })
    act(() => void host.querySelector('.factory-picker__wrap')?.dispatchEvent(over))
    act(() => void vi.advanceTimersByTime(HOVER_DELAY))
    const said = document.querySelector('.k-tooltip')?.textContent ?? ''
    expect(said.endsWith(`Choose a scenario. ${SCENARIO_IS}`)).toBe(true)
    expect(SCENARIO_IS).toMatch(/^A scenario is a situation .+ what work arrives, and when\. Told step by step, it is a story\.$/)
  })

  it('begins with the name of the scenario in hand, whole and in its marks: a pointer that rests on a name which the row has cut reads the name', () => {
    act(() => root.render(<ScenarioPicker />))
    const over = new MouseEvent('pointerover', { bubbles: true })
    Object.defineProperty(over, 'pointerType', { value: 'mouse' })
    act(() => void host.querySelector('.factory-picker__wrap')?.dispatchEvent(over))
    act(() => void vi.advanceTimersByTime(HOVER_DELAY))
    const name = host.querySelector('.factory-picker__button')?.textContent ?? ''
    expect(name.length).toBeGreaterThan(0)
    expect(document.querySelector('.k-tooltip')?.textContent?.startsWith(`“${name}”. Choose a scenario.`)).toBe(true)
  })
})

describe('under "New", the picker\'s first way of making a scenario', () => {
  const rows = () => [...document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]')]
  const label = (row: HTMLElement) => row.querySelector('.k-menu__label')?.textContent
  const click = (el: HTMLElement) => act(() => el.click())
  const scenarios = () => scenariosOf(useDoc.getState().doc)

  /** Opens the picker's list and "New" in it: the first row of "New". */
  function firstOfNew(): HTMLElement {
    click(host.querySelector<HTMLButtonElement>('button.factory-picker__button')!)
    const before = rows()
    click(before.find((row) => label(row) === 'New')!)
    return rows().find((row) => !before.includes(row))!
  }

  // The shared commands: Story's "New story" makes its scenario through the shell's own.
  beforeAll(() => {
    registerCommands(splitDefs(factoryCommands()))
  })

  beforeEach(() => {
    useDoc.getState().setDocument(
      factoryDoc(
        [
          { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 },
          { id: 'agent', label: 'Agent', by: 'agent', takes: 100, varies: 0 },
        ],
        [{ id: 'e1', from: 'chat', to: 'agent' }],
      ),
    )
    useUI.setState({ sidePanel: 'design', showUI: true })
    useStory.setState({ focus: null })
    // A menu brings its row in hand into view: this DOM has no layout to scroll.
    Element.prototype.scrollIntoView ??= () => {}
    act(() => root.render(<ScenarioPicker />))
  })

  it('in the view Story reads "A new story" and runs New story: one scenario more, the Story tab in front and its name ready there, not in the strip', () => {
    const first = firstOfNew()
    expect(label(first)).toBe('A new story')
    const before = scenarios().map((one) => one.id)
    click(first)
    const made = scenarios().filter((one) => !before.includes(one.id))
    expect(made).toHaveLength(1)
    expect(useUI.getState().scenarioId).toBe(made[0].id)
    expect(useUI.getState().sidePanel).toBe('view')
    expect(useStory.getState().focus).toBe('name')
    expect(host.querySelector('.factory-picker__field')).toBeNull()
  })

  it('in another view reads "An empty scenario", and the name is typed in the strip as before', () => {
    act(() => useUI.setState({ factoryView: 'simulate' }))
    const first = firstOfNew()
    expect(label(first)).toBe('An empty scenario')
    const before = scenarios().length
    click(first)
    expect(scenarios()).toHaveLength(before + 1)
    expect(useUI.getState().sidePanel).toBe('design')
    expect(host.querySelector('.factory-picker__field')).not.toBeNull()
  })
})

describe('the tip of the picker names the picker, and no row of its menu (the look of 5 December 2026: after "A new story" it stood over the card while the name was open)', () => {
  const over = (el: Element | null) => {
    const event = new MouseEvent('pointerover', { bubbles: true })
    Object.defineProperty(event, 'pointerType', { value: 'mouse' })
    act(() => void el?.dispatchEvent(event))
  }
  const rest = () => act(() => void vi.advanceTimersByTime(HOVER_DELAY))
  const aRow = () => document.querySelector('[role="menu"] [role="menuitem"]')

  beforeEach(() => {
    Element.prototype.scrollIntoView ??= () => {}
    act(() => root.render(<ScenarioPicker />))
    act(() => host.querySelector<HTMLButtonElement>('button.factory-picker__button')?.click())
  })

  it('a pointer that rests on a row of the menu raises no tip: the menu is the picker\'s child only as React sees it', () => {
    expect(aRow()).not.toBeNull()
    over(aRow())
    rest()
    expect(document.querySelector('.k-tooltip')).toBeNull()
  })

  it('the pointer on the picker itself is named as before, also after it has been on a row', () => {
    over(aRow())
    rest()
    over(host.querySelector('.factory-picker__wrap'))
    rest()
    expect(document.querySelector('.k-tooltip')?.textContent).toContain('Choose a scenario.')
  })
})
