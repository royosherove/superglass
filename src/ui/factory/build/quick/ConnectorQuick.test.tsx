// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { registerCommands, unregisterCommands } from '../../../../commands/registry'
import { outcomeSign } from '../../../../factory/words/lineSigns'
import { createDocument, createEdge, createNode } from '../../../../model/defaults'
import type { ArchDocument, EdgeItem, ID } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { Toolbar } from '../../../kit'
import { ConnectorRunSections } from '../panel/ConnectorRunSections'
import { ConnectorQuick } from './ConnectorQuick'

/**
 * The connectors' controls on the floating selection toolbar (docs/design/ai-factory-build.md, 3.5), with the
 * real document store: what a connector is as four pictures, then the controls of its role. They are the
 * fields of the panel's rows a second time, so what is chosen here shows there.
 */

/** Coding agent hands work to CI pipeline (which can end as failed), calls a gateway and a memory, and uses a computer. */
function sample(): ArchDocument {
  const doc = createDocument('Quick')
  const layer = doc.layers[0].id
  const shape = (id: ID, concept: string, label: string, x: number) => {
    doc.nodes[id] = createNode({ id, layerId: layer, concept, label, x, z: 0 })
  }
  shape('agent', 'agent', 'Coding agent', 0)
  shape('ci', 'ci-pipeline', 'CI pipeline', 300)
  shape('fixer', 'ci-fixer-agent', 'CI fixer', 600)
  shape('gateway', 'llm-gateway', 'LLM gateway', 900)
  shape('memory', 'long-term-memory', 'Memory', 1200)
  shape('computer', 'computer', 'Cloud computer', 1500)
  const connect = (id: ID, source: ID, target: ID) => {
    doc.edges[id] = createEdge({ id, source, target })
  }
  connect('toCi', 'agent', 'ci')
  connect('toFixer', 'ci', 'fixer')
  connect('toGateway', 'agent', 'gateway')
  connect('toMemory', 'agent', 'memory')
  connect('toComputer', 'agent', 'computer')
  return doc
}

let host: HTMLDivElement
let root: Root

const edge = (id: ID): EdgeItem => useDoc.getState().doc.edges[id]
const steps = () => useDoc.getState().past.length

function show(edgeIds: ID[], opens: 'above' | 'below' = 'above', withPanel = false): void {
  act(() =>
    root.render(
      <>
        <Toolbar aria-label="Selection">
          <ConnectorQuick key={edgeIds.join(' ')} edgeIds={edgeIds} opens={opens} />
        </Toolbar>
        {withPanel && (
          <div data-testid="panel">
            <ConnectorRunSections edgeIds={edgeIds} />
          </div>
        )}
      </>,
    ),
  )
}

const bar = () => host.querySelector<HTMLElement>('.bc-quick')
const pictures = () => [...bar()!.querySelectorAll<HTMLElement>('[role="radiogroup"][aria-label="This is"] [role="radio"]')]
const chosen = () => pictures().findIndex((each) => each.getAttribute('aria-checked') === 'true')
const chip = (name: string) => [...bar()!.querySelectorAll<HTMLButtonElement>('.bc-chip')].find((each) => each.textContent?.startsWith(name))!
const popover = () => document.querySelector<HTMLElement>('.bc-pop')

function click(el: Element | null | undefined): void {
  if (!el) throw new Error('nothing to click')
  act(() => (el as HTMLElement).click())
}

function enter(input: HTMLInputElement, text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => input.focus())
  act(() => {
    setValue?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  act(() => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  })
}

function choose(select: Element | null | undefined, text: string): void {
  click(select)
  const option = [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')].find(
    (each) => each.querySelector('.k-menu__label')?.textContent === text,
  )
  if (!option) throw new Error(`no entry "${text}"`)
  click(option)
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  // jsdom lays nothing out: an open list has nothing to scroll into view.
  Element.prototype.scrollIntoView ??= () => {}
  useDoc.getState().setDocument(sample())
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, editing: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('"This is", as four pictures', () => {
  it('shows the four looks, the one in force chosen, in grey while the drawing says it', () => {
    show(['toCi'])
    expect(pictures()).toHaveLength(4)
    expect(pictures().every((each) => each.querySelector('svg.bc-role-picture') !== null && each.textContent === '')).toBe(true)
    expect(chosen()).toBe(0)
    expect(bar()!.querySelector('.bf-ink')?.classList.contains('is-usual')).toBe(true)
  })

  it('names each with the sentence it would mean for this connector', () => {
    show(['toCi'])
    expect(pictures().map((each) => each.getAttribute('aria-label'))).toEqual([
      'A hand-off: the work travels on to CI pipeline.',
      'A call: Coding agent asks CI pipeline and waits for the answer. The work stays at Coding agent.',
      'A use: while it works, Coding agent holds one of CI pipeline.',
      'A relation: nothing travels. It only says that Coding agent has to do with CI pipeline.',
    ])
  })

  it('a press makes it that, in ink, in one undo step; the panel shows the same', () => {
    show(['toCi'], 'above', true)
    const before = steps()
    click(pictures()[1])
    expect(edge('toCi').factory).toEqual({ role: 'call' })
    expect(edge('toCi').style.width).toBe(1.75)
    expect(chosen()).toBe(1)
    expect(bar()!.querySelector('.bf-ink')?.classList.contains('is-own')).toBe(true)
    expect(steps()).toBe(before + 1)
    const panel = host.querySelector('[data-testid="panel"]')!
    expect(panel.querySelector('[role="radiogroup"][aria-label="This is"] [aria-checked="true"]')?.textContent).toBe('Call')
  })

  it('shows no chord for "the next one" while the command has none, as it stands in the registry now', () => {
    // The command is in the palette and the menus with no chord of its own (docs/design/ai-factory-spec.md, 8.8).
    registerCommands([{ id: 'build.role.next', title: 'Connector: make it the next', group: 'Factory', run: () => {} }])
    try {
      show(['toCi'])
      expect(pictures().map((each) => each.getAttribute('aria-keyshortcuts'))).toEqual([null, null, null, null])
    } finally {
      unregisterCommands(['build.role.next'])
    }
  })

  it('carries whatever chord the registry has for "the next one", on the one a press of it would choose', () => {
    // A chord made up for this test: the control spells none itself, it shows the registry's.
    const chord = 'Alt+Shift+K'
    registerCommands([{ id: 'build.role.next', title: 'Connector: make it the next', group: 'Factory', keys: [chord], run: () => {} }])
    try {
      show(['toCi'])
      expect(pictures().map((each) => each.getAttribute('aria-keyshortcuts'))).toEqual([null, chord, null, null])
      show(['toComputer'])
      expect(pictures().map((each) => each.getAttribute('aria-keyshortcuts'))).toEqual([null, null, null, chord])
    } finally {
      unregisterCommands(['build.role.next'])
    }
  })

  it('a use and a relation have the pictures and nothing more', () => {
    show(['toComputer'])
    expect(chosen()).toBe(2)
    expect(bar()!.querySelectorAll('button, input')).toHaveLength(4)
  })

  it('at a shape that takes no part, a role that is chosen has no controls, and the pictures say why', () => {
    act(() => useDoc.getState().updateNode('fixer', { factory: { role: 'none' } }))
    show(['toFixer'], 'above', true)
    expect(chosen()).toBe(3)
    const idle = 'CI fixer takes no part in a run, so nothing travels here: in a run this is a relation.'
    expect(pictures().map((each) => each.getAttribute('aria-label'))).toEqual([idle, idle, idle, 'A relation: nothing travels. It only says that CI pipeline has to do with CI fixer.'])
    for (const at of [0, 1]) {
      click(pictures()[at])
      expect(chosen()).toBe(at)
      // The pictures alone, as in the panel, which has "This is" alone and says the same.
      expect(bar()!.querySelectorAll('button, input')).toHaveLength(4)
      expect(host.querySelector('[data-testid="panel"] .bc-row--role .k-field__hint')?.textContent).toBe(idle)
      expect(host.querySelectorAll('[data-testid="panel"] .bf-row')).toHaveLength(1)
    }
  })

  it('connectors that are not all the same thing have nothing chosen, and one press makes them all that', () => {
    show(['toCi', 'toGateway'])
    expect(chosen()).toBe(-1)
    // Each picture says what the two would be as that.
    expect(pictures().map((each) => each.getAttribute('aria-label'))).toEqual([
      '2 hand-offs: the work travels on along each.',
      '2 calls: each asks and waits for the answer. The work stays where it is.',
      '2 uses: while it works, the shape at the start holds one of the shape at the end.',
      '2 relations: nothing travels along them.',
    ])
    expect(bar()!.querySelectorAll('button, input')).toHaveLength(4)
    const before = steps()
    click(pictures()[3])
    expect(edge('toCi').factory).toEqual({ role: 'link' })
    expect(edge('toGateway').factory).toEqual({ role: 'link' })
    expect(steps()).toBe(before + 1)
  })
})

describe('a hand-off', () => {
  it('has "When" and "Carries", each saying what it holds', () => {
    show(['toFixer'])
    expect(chip('When').textContent).toBe('Whenany way')
    expect(chip('Carries').textContent).toBe('Carrieswhat it was')
    expect(chip('When').classList.contains('is-usual')).toBe(true)
  })

  // Which side of the bar a field opens on is a matter of room on the screen, which jsdom has none of: that
  // is measured in the real app (above a bar that stands over the selection, below one that stands under it).
  it('"When" opens the field of the panel\'s row', () => {
    show(['toFixer'], 'above')
    click(chip('When'))
    expect(popover()?.getAttribute('aria-label')).toBe('When')
    const before = steps()
    choose(popover()!.querySelector('[role="combobox"]'), 'It ends as failed')
    expect(edge('toFixer').factory).toEqual({ on: 'failed' })
    expect(edge('toFixer').label).toBe('failed')
    expect(chip('When').textContent).toBe('Whenfailed')
    expect(chip('When').classList.contains('is-own')).toBe(true)
    expect(steps()).toBe(before + 1)
  })

  it('"When" wears the icon of the way its line is taken for, before the words; "any way" and hand-offs that differ wear none', () => {
    const worn = () => chip('When').querySelector<SVGElement>('.bc-chip__value > .line-sign')
    show(['toFixer'])
    expect(worn()).toBeNull()
    click(chip('When'))
    choose(popover()!.querySelector('[role="combobox"]'), 'It ends as failed')
    expect(worn()?.dataset.drawing).toBe(outcomeSign('failed').glyph)
    expect(worn()?.nextSibling?.textContent).toBe('failed')
    show(['toCi', 'toFixer'])
    expect(chip('When').textContent).toBe('WhenMixed')
    expect(worn()).toBeNull()
  })

  it('"Carries" takes a kind, and shows it with its tile', () => {
    show(['toFixer'])
    click(chip('Carries'))
    choose(popover()!.querySelector('[role="combobox"]'), 'pull request')
    expect(edge('toFixer').factory).toEqual({ carries: 'pull-request' })
    expect(chip('Carries').textContent).toBe('Carriespull request')
    expect(chip('Carries').querySelector('.bf-kind')).not.toBeNull()
  })
})

describe('a call', () => {
  it('has "×" for how many times and "Frees its place" as a toggle button', () => {
    show(['toGateway'])
    expect(chosen()).toBe(1)
    const times = bar()!.querySelector<HTMLInputElement>('input')!
    expect(times.value).toBe('1')
    expect(times.closest('.bf-with-unit')?.textContent).toBe('×')
    const letsGo = () => [...bar()!.querySelectorAll<HTMLButtonElement>('button')].find((each) => each.getAttribute('aria-label') === 'Frees its place')!
    expect(letsGo().getAttribute('aria-pressed')).toBe('false')
    const before = steps()
    enter(times, '8')
    expect(edge('toGateway').factory).toEqual({ times: 8 })
    click(letsGo())
    expect(edge('toGateway').factory).toEqual({ times: 8, parks: true })
    expect(letsGo().getAttribute('aria-pressed')).toBe('true')
    expect(steps()).toBe(before + 2)
    click(letsGo())
    expect(edge('toGateway').factory).toEqual({ times: 8, parks: false })
    expect(bar()!.querySelector('[aria-label="Reads or writes"]')).toBeNull()
  })

  it('the button carries its words whole and in one word, and is named by the whole ones in every step of the bar', () => {
    show(['toGateway'])
    const button = bar()!.querySelector<HTMLButtonElement>('button.bc-toggle')!
    expect(button.querySelector('.bc-toggle__whole')?.textContent).toBe('Frees its place')
    expect(button.querySelector('.bc-toggle__brief')?.textContent).toBe('Frees')
    expect([...button.querySelectorAll('span span')].map((each) => each.className)).toEqual(['bc-toggle__whole', 'bc-toggle__brief'])
    expect(button.getAttribute('aria-label')).toBe('Frees its place')
  })

  it('into a store also has "Reads" and "Writes"', () => {
    show(['toMemory'])
    const choices = () => [...bar()!.querySelectorAll<HTMLElement>('[role="radiogroup"][aria-label="Reads or writes"] [role="radio"]')]
    expect(choices().map((each) => [each.textContent, each.getAttribute('aria-checked')])).toEqual([
      ['Reads', 'true'],
      ['Writes', 'false'],
    ])
    click(choices()[1])
    expect(edge('toMemory').factory).toEqual({ carries: 'memory' })
    expect(choices()[1].getAttribute('aria-checked')).toBe('true')
  })
})

describe('what is not there', () => {
  it('shows nothing for connectors that are gone', () => {
    show(['nowhere'])
    expect(bar()).toBeNull()
  })

  it('draws no group of its own: the bar has one named "In a run" round it', () => {
    show(['toCi'])
    expect(host.querySelector('.bc-quick')?.getAttribute('role')).toBeNull()
    expect(host.querySelectorAll('[role="group"]')).toHaveLength(0)
  })
})
