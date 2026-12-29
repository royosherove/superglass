// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { drawnAsFile, showLaterNames, wearNames } from '../../commands/phaseShownTestkit'
import { installHotkeys, runCommand } from '../../commands/registry'
import { cancelActiveGesture } from '../../scene/interaction'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { recentConcepts } from '../rail/recent'
import { forgetWraps, wrapShapes } from './commands'
import { WrapDialog } from './WrapDialog'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

let uninstall = () => {}
let host: HTMLDivElement
let root: Root

beforeAll(() => {
  // No layout here: a row that is "kept in view" has nowhere to scroll, and a frame is the next task.
  Element.prototype.scrollIntoView = () => {}
  window.requestAnimationFrame = ((run: FrameRequestCallback) => window.setTimeout(() => run(0), 0)) as typeof window.requestAnimationFrame
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.mocked(cancelActiveGesture).mockReset().mockReturnValue(false)
  forgetWraps()
  resetApp()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<WrapDialog />))
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  act(drawnAsFile)
  act(() => root.unmount())
  host.remove()
})

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)
const search = () => $<HTMLInputElement>('[data-wrap-search]')!
const name = () => $<HTMLInputElement>('[data-wrap-name]')!
const chosen = () => $('[data-wrap-chosen]')?.textContent
const head = () => $('[data-wrap-head]')?.textContent
const title = () => $('[role="dialog"] h2, [role="dialog"] [id$="-title"]')?.textContent

function open(nodeIds: string[], edgeIds: string[] = []): void {
  select(nodeIds, edgeIds)
  act(() => void runCommand('diagram.wrap'))
}

function type(field: HTMLInputElement, text: string): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function key(target: Element, k: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })
  act(() => void target.dispatchEvent(event))
  return event
}

/** Lets the frame pass in which the keyboard goes on to the name. */
async function frame(): Promise<void> {
  await act(async () => {
    await new Promise((done) => setTimeout(done, 5))
  })
}

describe('the dialog of "Wrap the selection in a new shape"', () => {
  it('names what goes in, counts the connectors, and opens with the keyboard in the search and Step chosen', () => {
    open(['a', 'b'], ['ab'])
    expect(ui().dialog).toBe('wrap')
    expect(title()).toBe('Wrap 2 shapes in a new shape')
    expect(head()).toBe('Client and Route become the diagram inside it, with the connector between them. 1 connector to another shape will end at it, and still leads to the shape it led to.')
    expect(document.activeElement).toBe(search())
    expect(chosen()).toBe('Step')
    expect(name().value).toBe('Step')
    // One layer: nothing is asked about layers. Basic or not, this drawing has no run to speak of.
    expect($('[data-wrap-layers]')).toBeNull()
    expect(document.querySelector('.pick.is-armed')?.getAttribute('data-pick')).toBe('step')
  })

  it('wraps as a Step of the name typed with Enter, a name, Enter', async () => {
    open(['a', 'b'])
    const before = useDoc.getState().past.length
    // Enter alone keeps the chosen kind, goes on to the name and wraps nothing.
    const first = key(search(), 'Enter')
    expect(first.defaultPrevented).toBe(true)
    await frame()
    expect(ui().dialog).toBe('wrap')
    expect(useDoc.getState().past.length).toBe(before)
    expect(document.activeElement).toBe(name())
    expect(name().selectionStart).toBe(0)
    expect(name().selectionEnd).toBe(4)
    type(name(), ' Checks ')
    key(name(), 'Enter')
    expect(ui().dialog).toBeNull()
    expect(useDoc.getState().past.length).toBe(before + 1)
    const [id] = ui().selection.nodeIds
    expect(doc().nodes[id]).toMatchObject({ label: 'Checks', concept: 'step' })
    expect(Object.keys(doc().diagrams?.[doc().nodes[id].explodesTo as string].nodes ?? {})).toEqual(['a', 'b'])
    expect(toasts()[0]).toMatch(/^Wrapped 2 shapes in “Checks”\. 1 connector now ends at it\./)
  })

  it('narrows as one types, chooses the best match with Enter, and has the name follow the kind until one is typed', async () => {
    open(['a', 'b'])
    type(search(), 'ci pipeline')
    expect(document.querySelectorAll('.pick').length).toBeLessThan(40)
    const enter = key(search(), 'Enter')
    expect(enter.defaultPrevented).toBe(true)
    await frame()
    expect(ui().dialog).toBe('wrap')
    expect(chosen()).toBe('CI pipeline')
    expect(name().value).toBe('CI pipeline')
    expect(document.activeElement).toBe(name())
    // A name of one's own stays when the kind changes afterwards.
    type(name(), 'CI checks')
    type(search(), 'queue')
    key(search(), 'Enter')
    await frame()
    expect(chosen()).toBe('Queue')
    expect(name().value).toBe('CI checks')
    // Mod+Enter wraps from anywhere, the search field too.
    act(() => search().focus())
    key(search(), 'Enter', { ctrlKey: true })
    expect(ui().dialog).toBeNull()
    const [id] = ui().selection.nodeIds
    expect(doc().nodes[id]).toMatchObject({ label: 'CI checks', concept: 'queue' })
  })

  it('says so when no shape is called what was typed, and Enter then does nothing', async () => {
    open(['a', 'b'])
    const before = doc()
    type(search(), 'CI checks of mine')
    expect($('.wrap-kinds__none')?.textContent).toBe('No shape is called “CI checks of mine”.')
    expect(document.querySelectorAll('.pick')).toHaveLength(0)
    const enter = key(search(), 'Enter')
    expect(enter.defaultPrevented).toBe(true)
    await frame()
    expect(ui().dialog).toBe('wrap')
    expect(doc()).toBe(before)
    expect(chosen()).toBe('Step')
    expect(document.activeElement).toBe(search())
    // Esc empties the search first, and only then closes.
    key(search(), 'Escape')
    expect(ui().dialog).toBe('wrap')
    expect(search().value).toBe('')
    expect(document.querySelectorAll('.pick').length).toBeGreaterThan(100)
    key(search(), 'Escape')
    expect(ui().dialog).toBeNull()
    expect(doc()).toBe(before)
  })

  it('empties a search with Esc wherever the keyboard is, and closes with the next one', async () => {
    open(['a', 'b'])
    const before = doc()
    type(search(), 'ci pipeline')
    key(search(), 'Enter')
    await frame()
    // The best match is chosen and the keyboard is in Name, with the search still holding its text.
    expect(document.activeElement).toBe(name())
    expect(search().value).toBe('ci pipeline')
    const first = key(name(), 'Escape')
    expect(first.defaultPrevented).toBe(true)
    expect(ui().dialog).toBe('wrap')
    expect(search().value).toBe('')
    expect(document.querySelectorAll('.pick').length).toBeGreaterThan(100)
    // The kind that was chosen and the keyboard stay where they are.
    expect(chosen()).toBe('CI pipeline')
    expect(document.activeElement).toBe(name())
    key(name(), 'Escape')
    expect(ui().dialog).toBeNull()
    expect(doc()).toBe(before)
  })

  it('chooses with a click, which leaves the keyboard in the search field', () => {
    open(['a', 'b'])
    const row = document.querySelector<HTMLElement>('.pick[data-pick="ci-pipeline"]')!
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    act(() => void row.dispatchEvent(down))
    expect(down.defaultPrevented).toBe(true)
    act(() => row.click())
    expect(chosen()).toBe('CI pipeline')
    expect(name().value).toBe('CI pipeline')
    expect(document.activeElement).toBe(search())
    expect(ui().dialog).toBe('wrap')
  })

  it('frames the kind under the pointer as an arrow would, and Enter in the search then takes that kind', async () => {
    open(['a', 'b'])
    const row = document.querySelector<HTMLElement>('.pick[data-pick="ci-pipeline"]')!
    act(() => void row.dispatchEvent(new MouseEvent('pointermove', { bubbles: true })))
    expect(row.getAttribute('aria-selected')).toBe('true')
    expect(row.closest('.picks')!.hasAttribute('data-keyboard')).toBe(true)
    key(search(), 'Enter')
    await frame()
    expect(chosen()).toBe('CI pipeline')
  })

  it('takes no kind that the wheel took out of sight: Enter brings the framed kind back, and the next Enter takes it', async () => {
    open(['a', 'b'])
    key(search(), 'ArrowDown')
    const framed = document.querySelector<HTMLElement>('.pick[aria-selected="true"]')!
    vi.spyOn($('.wrap-kinds__list')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 500, 300))
    const wheeled = vi.spyOn(framed, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 900, 96, 84))
    const was = chosen()
    key(search(), 'Enter')
    await frame()
    expect(chosen()).toBe(was)
    expect(document.activeElement).toBe(search())
    wheeled.mockReturnValue(new DOMRect(0, 100, 96, 84))
    key(search(), 'Enter')
    await frame()
    expect(chosen()).not.toBe(was)
  })

  it('leaves document, selection and undo stack as they were after Cancel, Esc, the cross and a press beside the dialog', () => {
    for (const leave of ['cancel', 'escape', 'cross', 'beside'] as const) {
      open(['a', 'b'], ['ab'])
      const before = doc()
      const steps = useDoc.getState().past.length
      type(name(), 'Never made')
      if (leave === 'cancel') act(() => [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((button) => button.textContent === 'Cancel')!.click())
      else if (leave === 'escape') key(name(), 'Escape')
      else if (leave === 'cross') act(() => document.querySelector<HTMLButtonElement>('[role="dialog"] button[aria-label="Close"]')!.click())
      // A press beside the dialog, on what lies behind it.
      else act(() => void document.querySelector('[role="dialog"]')!.parentElement!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))
      expect(ui().dialog, leave).toBeNull()
      expect(doc(), leave).toBe(before)
      expect(useDoc.getState().past.length, leave).toBe(steps)
      expect(ui().selection, leave).toEqual({ nodeIds: ['a', 'b'], edgeIds: ['ab'] })
      expect(toasts(), leave).toEqual([])
    }
  })

  it('asks which layer the new shape stands on only where the shapes stand on several, with the fuller one chosen', () => {
    open(['a', 'b', 'm'])
    const layers = $('[data-wrap-layers]')!
    // The upper layer first, each with how many of the shapes it holds.
    expect([...layers.querySelectorAll('button')].map((button) => button.textContent)).toEqual(['Mid · 1', 'Base · 2'])
    expect($('[data-wrap-layers-hint]')?.textContent).toBe('All 3 shapes go inside it. Inside they stand on 2 layers of its own, named as these.')
    const pressed = () => [...layers.querySelectorAll('button')].find((button) => button.getAttribute('aria-checked') === 'true' || button.getAttribute('aria-pressed') === 'true')?.textContent
    expect(pressed()).toBe('Base · 2')
    act(() => [...layers.querySelectorAll('button')][0].click())
    expect(pressed()).toBe('Mid · 1')
    key(name(), 'Enter')
    const [id] = ui().selection.nodeIds
    expect(doc().nodes[id].layerId).toBe('mid')
    expect(ui().activeLayerId).toBe('mid')
    expect(doc().diagrams?.[doc().nodes[id].explodesTo as string].layers.map((layer) => layer.name)).toEqual(['Base', 'Mid'])
  })

  it('asks with a list where the shapes stand on three layers, the upper of those that hold as many chosen', () => {
    act(() => void useDoc.getState().addNode({ id: 't', layerId: 'top', x: 0, z: 0, label: 'Lookout' }))
    open(['a', 'm', 't'])
    const layers = $('[data-wrap-layers]')!
    const list = layers.querySelector('[role="combobox"]')
    expect(list).not.toBeNull()
    expect(layers.querySelectorAll('button[role="radio"]')).toHaveLength(0)
    expect(list?.textContent).toContain('Top · 1')
    expect($('[data-wrap-layers-hint]')?.textContent).toBe('All 3 shapes go inside it. Inside they stand on 3 layers of its own, named as these.')
    key(name(), 'Enter', { ctrlKey: true })
    const [id] = ui().selection.nodeIds
    expect(doc().nodes[id].layerId).toBe('top')
    expect(doc().diagrams?.[doc().nodes[id].explodesTo as string].layers.map((layer) => layer.name)).toEqual(['Base', 'Mid', 'Top'])
  })

  it('offers the basic shapes first in Basic, the rounded box chosen, and says nothing of a run', () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    open(['a', 'b'])
    expect(chosen()).toBe('Rounded box')
    expect(document.querySelector('.picks__title')?.textContent).toBe('Basic shapes')
    expect($('[data-wrap-run]')).toBeNull()
    for (const kind of ['zone', 'text', 'note', 'image']) expect(document.querySelector(`.pick[data-pick="kind:${kind}"]`), kind).toBeNull()
    key(search(), 'Enter')
    key(name(), 'Enter')
    const [id] = ui().selection.nodeIds
    expect(doc().nodes[id]).toMatchObject({ kind: 'roundedBox', label: 'Box' })
    expect(doc().nodes[id].concept).toBeUndefined()
  })

  it('says before a wrap round a wrapped shape that what its connectors said inside it will lead to that shape, in Basic too', () => {
    const said = '1 connector goes in at or comes out of a shape inside “Checks”. After the wrap it leads to “Checks”, and inside it the app chooses.'
    const rows = (): string[] => [...document.querySelectorAll('[data-wrap-run] li')].map((li) => li.textContent ?? '')
    // Client and Route wrapped as "Checks": its connector to Store comes out of Route.
    let first = ''
    act(() => {
      first = wrapShapes(['a', 'b'], { concept: 'step', label: 'Checks' }) as string
    })
    open([first, 'm'])
    expect(rows()).toEqual([said])
    act(() => useUI.getState().openDialog(null))
    act(() => useUI.setState({ appMode: 'basic' }))
    open([first, 'm'])
    expect([...document.querySelectorAll('.wrap__label')].map((label) => label.textContent)).toContain('Connectors')
    expect(rows()).toEqual([said])
  })

  it('finds a service of AWS by a search, wraps as it with Enter, Enter, and keeps it as the kind of the next wrap', async () => {
    open(['a', 'b'])
    type(search(), 'agentcore runtime')
    expect(document.querySelector('.picks__title')?.textContent).toBe('AWS')
    expect(document.querySelector('.pick[data-pick="aws-bedrock-agentcore-runtime"]')?.textContent).toContain('AgentCore Runtime')
    key(search(), 'Enter')
    await frame()
    expect(chosen()).toBe('AWS Bedrock AgentCore Runtime')
    expect(name().value).toBe('AWS Bedrock AgentCore Runtime')
    expect(document.activeElement).toBe(name())
    key(name(), 'Enter')
    expect(ui().dialog).toBeNull()
    const [id] = ui().selection.nodeIds
    expect(doc().nodes[id]).toMatchObject({ concept: 'aws-bedrock-agentcore-runtime', label: 'AWS Bedrock AgentCore Runtime' })
    expect(Object.keys(doc().diagrams?.[doc().nodes[id].explodesTo as string].nodes ?? {})).toEqual(['a', 'b'])
    // A service of AWS is not among what was used lately (the rail's rule): that list is the catalogue's.
    expect(recentConcepts()).not.toContain('aws-bedrock-agentcore-runtime')

    // The next wrap opens with it chosen. The list is the catalogue alone, and Enter alone keeps the kind.
    open([id, 'c'])
    expect(chosen()).toBe('AWS Bedrock AgentCore Runtime')
    expect(search().value).toBe('')
    expect(document.querySelectorAll('.pick').length).toBeGreaterThan(100)
    expect(document.querySelector('.pick[data-pick="aws-bedrock-agentcore-runtime"]')).toBeNull()
    const enter = key(search(), 'Enter')
    expect(enter.defaultPrevented).toBe(true)
    await frame()
    expect(ui().dialog).toBe('wrap')
    expect(document.activeElement).toBe(name())
    key(name(), 'Enter')
    expect(ui().dialog).toBeNull()
    const [outer] = ui().selection.nodeIds
    expect(outer).not.toBe(id)
    expect(doc().nodes[outer]).toMatchObject({ concept: 'aws-bedrock-agentcore-runtime' })
  })

  it('closes when a live change takes one of the shapes', () => {
    open(['a', 'b'])
    act(() => useDoc.getState().removeItems(['a'], []))
    expect(ui().dialog).toBeNull()
  })
})

describe('the names in the dialog', () => {
  it('the head calls each shape what the stage calls it, and follows a phase and a step while the dialog is open', () => {
    open(['a', 'b'])
    expect(head()).toMatch(/^Client and Route become the diagram inside it/)
    act(() => showLaterNames({ b: 'Second look' }))
    expect(head()).toMatch(/^Client and Second look become the diagram inside it/)
    act(() => wearNames({ b: 'Look at noon' }))
    expect(head()).toMatch(/^Client and Look at noon become the diagram inside it/)
    act(drawnAsFile)
    expect(head()).toMatch(/^Client and Route become the diagram inside it/)
  })
})
