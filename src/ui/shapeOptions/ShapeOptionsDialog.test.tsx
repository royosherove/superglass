// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { editCommands } from '../../commands/defs/edit'
import { splitDefs } from '../../commands/meta'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { registerCommands } from '../../commands/registry'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixtureMoved } from '../../model/phasesFixture'
import { budget } from '../../model/testing/sankeys'
import type { EdgeItem, ID, NodeItem } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { resetFolds } from '../factory/build/panel/fieldParts'
import { factUnkept, forgetNewFacts } from '../factory/build/panel/newFacts'
import { ShapeRunSections } from '../factory/build/panel/ShapeRunSections'
import { click, key, mount, prepare, type, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { registerInspectorSections } from '../factory/slots'
import { forgetFolds } from '../inspector/folds'
import { closeTeamMenu, openTeamMenu } from '../teams/store'
import { turnIntoCommands } from '../turnInto/commands'
import { ShapeOptionsDialog } from './ShapeOptionsDialog'
import { forgetShapeOptions, openShapeOptions, OPTIONS } from './store'
import { CLOSE_WITHOUT, GO_BACK, NOT_ADDED, notKept } from './words'

/*
 * The dialog of a shape's options on the real stores, with the Build view's real fields: what it opens with, how
 * it is left and what leaving keeps, Undo inside it, and the doors that leave it and bring it back.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

let stopSync: () => void
let takeBack: () => void

const ui = () => useUI.getState()
const nodes = (): NodeItem[] => Object.values(useDoc.getState().doc.nodes)
const named = (label: string): NodeItem => nodes().find((node) => node.label === label)!
const node = (id: ID): NodeItem => useDoc.getState().doc.nodes[id]
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const title = () => dialog()?.querySelector('h2')?.textContent
const tabs = () => [...document.querySelectorAll<HTMLElement>('[role="tab"]')]
const tab = (words: string) => tabs().find((each) => each.textContent === words)!
const shown = () => tabs().find((each) => each.getAttribute('aria-selected') === 'true')?.textContent
const button = (words: string) => [...document.querySelectorAll<HTMLElement>('[role="dialog"] button')].find((each) => each.textContent?.startsWith(words))!
const name = () => dialog()!.querySelector<HTMLTextAreaElement>('[data-part~="name"] textarea')!
/** The control of the row with that label, in the dialog. */
function field(label: string): HTMLInputElement | HTMLTextAreaElement {
  const row = [...dialog()!.querySelectorAll('.k-field')].find((each) => each.querySelector('.k-field__label')?.textContent === label)
  return row!.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')!
}
const xField = () => dialog()!.querySelector<HTMLInputElement>('input[aria-label="X position"]')!
/** A place of the page beside the dialog, and what it hears of a press. */
function pageBeside(): { place: HTMLElement; heard: string[] } {
  const place = document.body.appendChild(document.createElement('div'))
  const heard: string[] = []
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'click']) place.addEventListener(type, () => heard.push(type))
  return { place, heard }
}
/** One event of a press, as the pointer sends it. */
function send(el: Element, type: string): Event {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true })
  act(() => void el.dispatchEvent(event))
  return event
}
/** Lets what a key decided after its field was left be drawn. */
const settle = () => act(async () => {})

function open(labels: string[], factory = true): ID[] {
  const ids = labels.map((label) => named(label).id)
  act(() => {
    useUI.setState({ appMode: factory ? 'factory' : 'basic' })
    ui().select({ nodeIds: ids, edgeIds: [] })
    openShapeOptions()
  })
  return ids
}

beforeAll(() => registerCommands(splitDefs([...editCommands(), ...turnIntoCommands()])))

const laidOut = HTMLElement.prototype.getClientRects

beforeEach(() => {
  prepare()
  // A DOM without layout gives nothing a box: every control is one the Tab key reaches, as in a window.
  HTMLElement.prototype.getClientRects = () => [new DOMRect()] as unknown as DOMRectList
  resetFolds()
  forgetFolds()
  forgetNewFacts()
  forgetShapeOptions()
  useDoc.getState().setDocument(loadSample('ai-software-factory')!)
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null })
  stopSync = startStoreSync()
  takeBack = registerInspectorSections({ Shape: ShapeRunSections })
  // As the app mounts it: every effect runs twice at a mount, so nothing read at an opening may be read only once.
  mount(
    <StrictMode>
      <ShapeOptionsDialog />
    </StrictMode>,
  )
})
afterEach(() => {
  HTMLElement.prototype.getClientRects = laidOut
  closeTeamMenu()
  unmountAll()
  takeBack()
  stopSync()
})

describe('the dialog of a shape\'s options', () => {
  it('is named after the shape, says what it is, and opens with the name in hand, selected whole', () => {
    open(['Developer'])
    expect(title()).toBe('Developer: options')
    expect(dialog()!.querySelector('.k-dialog__desc')?.textContent).toBe('Someone who writes and reviews code.')
    expect(document.activeElement).toBe(name())
    expect([name().selectionStart, name().selectionEnd]).toEqual([0, 'Developer'.length])
  })

  it('is named after the kind, in the word the button "Kind" says it in, where the shape has no name', () => {
    const id = named('Developer').id
    act(() => useDoc.getState().apply((doc) => void (doc.nodes[id].label = '')))
    act(() => {
      ui().select({ nodeIds: [id], edgeIds: [] })
      openShapeOptions()
    })
    const kind = dialog()!.querySelector('[data-part~="name"] button')!.textContent
    expect(kind).toBe('Developer')
    expect(title()).toBe(`${kind}: options`)
  })

  it('has everything the shape has on tabs, each called as the right bar calls it, and "Place"', () => {
    open(['Developer'])
    expect(tabs().map((each) => each.textContent)).toEqual(['In a run', 'About it', 'Decisions (0)', 'Look', 'Diagram inside', 'Place'])
    click(tab('Place'))
    expect([...dialog()!.querySelectorAll('.shape-options__heading')].map((each) => each.textContent)).toEqual(['Position and size', 'Layer'])
    click(tab('About it'))
    expect([...dialog()!.querySelectorAll('.shape-options__heading')].map((each) => each.textContent)).toEqual(['Explanation', 'About it'])
  })

  it('has nothing of a run in Basic, where the data flow is', () => {
    open(['Developer'], false)
    expect(tabs().map((each) => each.textContent)).toEqual(['Explanation', 'Look', 'Diagram inside', 'Place', 'Data flow'])
    expect(dialog()!.querySelector('.k-dialog__desc')).toBeNull()
  })

  it('is about several shapes together: what they share, and one name for all in one step', () => {
    const ids = open(['Developer', 'Product', 'Planning'])
    expect(title()).toBe('3 shapes: options')
    expect(tabs().map((each) => each.textContent)).not.toContain('Diagram inside')
    const steps = undoSteps()
    type(name(), 'Same')
    key(name(), 'Enter')
    expect(ids.map((id) => node(id).label)).toEqual(['Same', 'Same', 'Same'])
    expect(undoSteps()).toBe(steps + 1)
  })

  it('shows again the tab that was shown last, and the tab it is asked to open at', () => {
    open(['Developer'])
    click(tab('Look'))
    click(button('Done'))
    expect(ui().dialog).toBeNull()
    open(['Product'])
    expect(shown()).toBe('Look')
    click(button('Done'))
    act(() => openShapeOptions({ tab: 'place' }))
    expect(shown()).toBe('Place')
  })
})

describe('Enter in the name', () => {
  it('keeps the name and closes the dialog, as one step', () => {
    const [id] = open(['Developer'])
    const steps = undoSteps()
    type(name(), 'Engineer')
    key(name(), 'Enter')
    expect(node(id).label).toBe('Engineer')
    expect(ui().dialog).toBeNull()
    expect(undoSteps()).toBe(steps + 1)
  })

  it('does not close on the repeat of a held key, nor with Shift, which starts a new line', () => {
    open(['Developer'])
    key(name(), 'Enter', { repeat: true })
    key(name(), 'Enter', { shiftKey: true })
    expect(ui().dialog).toBe(OPTIONS)
  })
})

describe('leaving the dialog', () => {
  it.each(['Esc', 'the x', 'Done'])('by %s keeps a note that was half typed, and asks nothing', async (way) => {
    const [id] = open(['Developer'])
    click(tab('About it'))
    type(field('Notes'), 'Reviews on Fridays')
    if (way === 'Esc') key(field('Notes'), 'Escape')
    else click(way === 'Done' ? button('Done') : dialog()!.querySelector('[aria-label="Close"]')!)
    await settle()
    expect(ui().dialog).toBeNull()
    expect(node(id).factory?.facts?.notes).toBe('Reviews on Fridays')
  })

  it('stands at the first Esc of a number that gives its text back, and closes at the second', async () => {
    const [id] = open(['Developer'])
    click(tab('Place'))
    const before = node(id).position.x
    type(xField(), '4321')
    key(xField(), 'Escape')
    await settle()
    expect(ui().dialog).toBe(OPTIONS)
    expect(node(id).position.x).toBe(before)
    key(xField(), 'Escape')
    await settle()
    expect(ui().dialog).toBeNull()
    expect(node(id).position.x).toBe(before)
  })

  it('shows in Y the place at which the phase shown draws the shape, and the place of the file with the first phase shown', async () => {
    act(() => useDoc.getState().setDocument(phasesFixtureMoved()))
    const [id] = open(['Review'])
    click(tab('Place'))
    const shown = () => Number(dialog()!.querySelector<HTMLInputElement>('input[aria-label="Y position"]')!.value)
    act(() => pressPhase(FIXTURE_PHASES.pilot))
    await settle()
    expect(shown()).toBe(FIXTURE_MOVED.later[0].position.z)
    act(() => pressPhase(FIXTURE_PHASES.today))
    await settle()
    expect(shown()).toBe(node(id).position.z)
    expect(shown()).not.toBe(FIXTURE_MOVED.later[0].position.z)
    act(() => pressPhase(null))
  })

  it('stands at the first Esc of "Stands for", which gives its address back, and closes at the second', async () => {
    const [id] = open(['Developer'])
    click(tab('About it'))
    type(field('Stands for'), 'arn:aws:lambda:eu-west-1:123456789012:function:half')
    key(field('Stands for'), 'Escape')
    await settle()
    expect(ui().dialog).toBe(OPTIONS)
    expect(field('Stands for').value).toBe('')
    expect(dialog()!.contains(document.activeElement)).toBe(true)
    key(document.activeElement!, 'Escape')
    await settle()
    expect(ui().dialog).toBeNull()
    expect(node(id).factory?.facts).toBeUndefined()
  })

  it.each(['the x', 'Done'])('asks once by %s over words that "Stands for" refuses, and "Go back to it" puts the keyboard in the field with them', async (way) => {
    const [id] = open(['Developer'])
    click(tab('About it'))
    act(() => field('Stands for').focus())
    type(field('Stands for'), 'stack:shop')
    act(() => field('Stands for').blur())
    click(way === 'Done' ? button('Done') : dialog()!.querySelector('[aria-label="Close"]')!)
    await settle()
    expect(ui().dialog).toBe(OPTIONS)
    expect(dialog()!.querySelector('[data-shape-options="asks"]')?.textContent).toContain(notKept('Stands for'))
    click(button(GO_BACK))
    expect(document.activeElement).toBe(field('Stands for'))
    expect(field('Stands for').value).toBe('stack:shop')
    expect(dialog()!.querySelector('[data-shape-options="asks"]')?.textContent).toBe('')
    click(button('Done'))
    click(button(CLOSE_WITHOUT))
    expect(ui().dialog).toBeNull()
    expect(node(id).factory?.facts).toBeUndefined()
  })

  it('leaves the keyboard in a field that refuses its words at a press on "Done", and asks from there', async () => {
    open(['Developer'])
    click(tab('About it'))
    act(() => field('Stands for').focus())
    type(field('Stands for'), 'stack:shop')
    key(field('Stands for'), 'Enter')
    await settle()
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    button('Done').dispatchEvent(press)
    expect(press.defaultPrevented).toBe(true)
    click(button('Done'))
    await settle()
    expect(document.activeElement).toBe(field('Stands for'))
    expect(dialog()!.querySelector('[data-shape-options="asks"]')?.textContent).toContain(notKept('Stands for'))
  })

  describe('over a fact that was typed and not added', () => {
    const factBox = (label: string) => dialog()!.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
    function typeFact(): ID {
      const [id] = open(['Developer'])
      click(tab('About it'))
      click(button('Add a fact'))
      type(factBox('Name of the fact'), 'On call')
      type(factBox('What the fact says'), 'Thursdays')
      return id
    }

    it.each(['Esc', 'the x', 'Done'])('asks once by %s, and "Go back to it" puts the keyboard in the row with its words', async (way) => {
      const id = typeFact()
      click(tab('Look'))
      if (way === 'Esc') key(tab('Look'), 'Escape')
      else click(way === 'Done' ? button('Done') : dialog()!.querySelector('[aria-label="Close"]')!)
      await settle()
      expect(ui().dialog).toBe(OPTIONS)
      expect(dialog()!.querySelector('[data-shape-options="asks"]')?.textContent).toContain(NOT_ADDED)
      vi.useFakeTimers()
      click(button(GO_BACK))
      act(() => void vi.runAllTimers())
      vi.useRealTimers()
      expect(shown()).toBe('About it')
      expect(document.activeElement).toBe(factBox('Name of the fact'))
      expect(factBox('Name of the fact').value).toBe('On call')
      expect(factBox('What the fact says').value).toBe('Thursdays')
      expect(dialog()!.querySelector('[data-shape-options="asks"]')?.textContent).toBe('')
      expect(node(id).factory?.facts).toBeUndefined()
    })

    it('hands the question to the keyboard, at "Go back to it"', () => {
      typeFact()
      vi.useFakeTimers()
      click(button('Done'))
      act(() => void vi.runAllTimers())
      vi.useRealTimers()
      expect(document.activeElement).toBe(button(GO_BACK))
    })

    it('asks once by a press beside, and keeps that press from the page whole; a click made by a key afterwards is heard', async () => {
      typeFact()
      const { place, heard } = pageBeside()
      send(place, 'pointerdown')
      await settle()
      expect(ui().dialog).toBe(OPTIONS)
      expect(dialog()!.querySelector('[data-shape-options="asks"]')?.textContent).toContain(NOT_ADDED)
      expect(send(place, 'mousedown').defaultPrevented).toBe(true)
      vi.useFakeTimers()
      send(place, 'pointerup')
      send(place, 'click')
      act(() => void vi.runAllTimers())
      vi.useRealTimers()
      expect(heard).toEqual([])
      send(place, 'click')
      expect(heard).toEqual(['click'])
    })

    it('keeps a second press beside while the question stands: it still asks, and the page hears neither', async () => {
      typeFact()
      const { place, heard } = pageBeside()
      for (let press = 0; press < 2; press++) {
        send(place, 'pointerdown')
        await settle()
      }
      expect(ui().dialog).toBe(OPTIONS)
      expect(dialog()!.querySelector('[data-shape-options="asks"]')?.textContent).toContain(NOT_ADDED)
      expect(heard).toEqual([])
    })

    it('"Close without it" empties the row and closes: a fact is never added by itself', () => {
      const id = typeFact()
      click(button('Done'))
      click(button(CLOSE_WITHOUT))
      expect(ui().dialog).toBeNull()
      expect(factUnkept([id])).toBe(false)
      expect(node(id).factory?.facts).toBeUndefined()
    })
  })
})

describe('a press beside the dialog', () => {
  it('closes the options, keeps what was half typed, and goes on to the page', async () => {
    const [id] = open(['Developer'])
    click(tab('About it'))
    act(() => field('Notes').focus())
    type(field('Notes'), 'Reviews on Fridays')
    const { place, heard } = pageBeside()
    send(place, 'pointerdown')
    await settle()
    expect(ui().dialog).toBeNull()
    expect(node(id).factory?.facts?.notes).toBe('Reviews on Fridays')
    expect(heard).toEqual(['pointerdown'])
  })

  it('leaves nothing where it falls on the dialog, on what the dialog opened over itself, or on a message', () => {
    open(['Developer'])
    const list = document.body.appendChild(document.createElement('div'))
    list.setAttribute('data-k-layer', `${dialog()!.closest('[data-k-layer]')!.getAttribute('data-k-layer')}/list`)
    const message = document.body.appendChild(document.createElement('div'))
    message.setAttribute('role', 'log')
    for (const place of [button('Done'), list, message]) send(place, 'pointerdown')
    expect(ui().dialog).toBe(OPTIONS)
  })
})

describe('the options of one connector', () => {
  const lines = (): EdgeItem[] => Object.values(useDoc.getState().doc.edges)
  const line = (id: ID): EdgeItem => useDoc.getState().doc.edges[id]
  const text = () => dialog()!.querySelector<HTMLTextAreaElement>('[data-part~="label"] textarea')!
  /** Opens the options of the example's first connector, which wears the text "merged". */
  function openLine(factory = true): EdgeItem {
    const [first] = lines()
    act(() => {
      useDoc.getState().apply((doc) => void (doc.edges[first.id].label = 'merged'))
      useUI.setState({ appMode: factory ? 'factory' : 'basic' })
      ui().select({ nodeIds: [], edgeIds: [first.id] })
      openShapeOptions()
    })
    return first
  }

  it('of a band of a Sankey is headed by what a band is, offers no text to type, and opens with the keyboard on the tab shown', () => {
    act(() => {
      useDoc.getState().setDocument(budget())
      useUI.setState({ appMode: 'basic' })
      ui().select({ nodeIds: [], edgeIds: ['e-Budget-Rent'] })
      openShapeOptions()
    })
    expect(title()).toBe('Sankey band: options')
    expect(dialog()!.querySelector('[data-part~="label"]')).toBeNull()
    expect(dialog()!.querySelector('.shape-options__head')!.childElementCount).toBe(0)
    expect(shown()).toBe('Amounts')
    expect(document.activeElement).toBe(tab('Amounts'))
  })

  it('is named after the text on it, says which two shapes it joins, and opens with the text in hand, selected whole', () => {
    const first = openLine()
    expect(title()).toBe('merged: options')
    expect(dialog()!.querySelector('.k-dialog__desc')?.textContent).toBe(`${node(first.source.nodeId).label} to ${node(first.target.nodeId).label}`)
    expect(document.activeElement).toBe(text())
    expect([text().selectionStart, text().selectionEnd]).toEqual([0, 'merged'.length])
  })

  it('has everything a connector has on tabs, each called as the right bar calls it', () => {
    openLine()
    expect(tabs().map((each) => each.textContent)).toEqual(['In a run', 'Explanation', 'Decisions (0)', 'Look', 'Where it attaches'])
  })

  it('has nothing of a run in Basic, where the data flow is', () => {
    openLine(false)
    expect(tabs().map((each) => each.textContent)).toEqual(['Explanation', 'Look', 'Where it attaches', 'Data flow'])
  })

  it('keeps the text and closes at Enter in it, as one step', () => {
    const first = openLine()
    const steps = undoSteps()
    type(text(), 'approved')
    key(text(), 'Enter')
    expect(line(first.id).label).toBe('approved')
    expect(ui().dialog).toBeNull()
    expect(undoSteps()).toBe(steps + 1)
  })

  it('closes when another connector is selected, and when its connector is gone', () => {
    const first = openLine()
    act(() => ui().select({ nodeIds: [], edgeIds: [lines()[1].id] }))
    expect(ui().dialog).toBeNull()
    act(() => {
      ui().select({ nodeIds: [], edgeIds: [first.id] })
      openShapeOptions()
    })
    expect(ui().dialog).toBe(OPTIONS)
    act(() => useDoc.getState().removeEdges([first.id]))
    expect(ui().dialog).toBeNull()
  })
})

describe('Undo inside the dialog', () => {
  it('takes a change back on Mod+Z from a control that is no text field, and leaves a text field its own', () => {
    const [id] = open(['Developer'])
    type(name(), 'Engineer')
    act(() => name().blur())
    expect(node(id).label).toBe('Engineer')
    key(name(), 'z', { ctrlKey: true })
    expect(node(id).label).toBe('Engineer')
    key(tab('In a run'), 'z', { ctrlKey: true })
    expect(node(id).label).toBe('Developer')
    key(tab('In a run'), 'z', { ctrlKey: true, shiftKey: true })
    expect(node(id).label).toBe('Engineer')
  })

  it('brings a change again on Mod+Y as on Shift+Mod+Z from a control that is no text field, and leaves a text field its own', () => {
    const [id] = open(['Developer'])
    type(name(), 'Engineer')
    act(() => name().blur())
    for (const held of [{ ctrlKey: true }, { metaKey: true }]) {
      for (const redo of [{ name: 'y' }, { name: 'z', shiftKey: true }]) {
        key(tab('In a run'), 'z', held)
        expect(node(id).label).toBe('Developer')
        key(name(), redo.name, { ...held, shiftKey: redo.shiftKey })
        expect(node(id).label).toBe('Developer')
        key(tab('In a run'), redo.name, { ...held, shiftKey: redo.shiftKey })
        expect(node(id).label).toBe('Engineer')
      }
    }
    expect(ui().dialog).toBe(OPTIONS)
  })

  it('has "Undo" in its foot with the command\'s chord, greyed while there is nothing to take back', () => {
    const [id] = open(['Developer'])
    const undo = () => dialog()!.querySelector<HTMLElement>('[data-shape-options="undo"]')!
    expect(undo().getAttribute('aria-disabled')).toBe('true')
    expect(undo().getAttribute('aria-keyshortcuts')).not.toBeNull()
    type(name(), 'Engineer')
    act(() => name().blur())
    expect(undo().getAttribute('aria-disabled')).toBeNull()
    click(undo())
    expect(node(id).label).toBe('Developer')
    expect(ui().dialog).toBe(OPTIONS)
  })
})

describe('the dialog is about the selection', () => {
  it('closes when another shape is selected, and keeps what was half typed for the shape it was about', () => {
    const [id] = open(['Developer'])
    click(tab('About it'))
    type(field('Notes'), 'Half a note')
    act(() => ui().select({ nodeIds: [named('Product').id], edgeIds: [] }))
    expect(ui().dialog).toBeNull()
    expect(node(id).factory?.facts?.notes).toBe('Half a note')
    expect(named('Product').factory?.facts?.notes).toBeUndefined()
  })

  it('closes when its shape is gone', () => {
    const [id] = open(['Developer'])
    act(() => useDoc.getState().apply((d) => void delete d.nodes[id]))
    expect(ui().dialog).toBeNull()
  })
})

describe('a door leaves the options, and they come back', () => {
  it('to the tab they were left on, the keyboard on the door and never in the name', () => {
    open(['Developer'])
    click(tab('Decisions (0)'))
    const door = () => button('Add a decision')
    act(() => door().focus())
    act(() => ui().openDialog('decisions'))
    expect(dialog()).toBeNull()
    act(() => ui().openDialog(null))
    expect(title()).toBe('Developer: options')
    expect(shown()).toBe('Decisions (0)')
    expect(document.activeElement).toBe(door())
  })

  it('by "Kind": the keyboard is on "Kind" again, also when its words have changed', () => {
    open(['Developer'])
    const kind = () => dialog()!.querySelector<HTMLElement>('[data-part~="name"] button')!
    act(() => kind().focus())
    act(() => ui().openDialog('turnInto'))
    act(() => ui().openDialog(null))
    expect(document.activeElement).toBe(kind())
  })

  it('do not come back when the selection is another by then', () => {
    open(['Developer'])
    act(() => ui().openDialog('turnInto'))
    act(() => ui().select({ nodeIds: [named('Product').id], edgeIds: [] }))
    act(() => ui().openDialog(null))
    expect(ui().dialog).toBeNull()
  })

  it('go when the team\'s menu opens, so that it is never under a dialog, and stand again when it closes', () => {
    open(['Developer'])
    act(() => button('Set the team').focus())
    act(() => openTeamMenu({ x: 10, y: 10 }))
    expect(ui().dialog).toBeNull()
    act(() => closeTeamMenu())
    expect(ui().dialog).toBe(OPTIONS)
    expect(shown()).toBe('In a run')
    expect(document.activeElement).toBe(button('Set the team'))
  })
})
