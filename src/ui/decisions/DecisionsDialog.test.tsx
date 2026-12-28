// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HIGHEST_NUMBER, addDecision, changeDecision, decisionOf, decisionsOf, removeDecision, takesNoneSays } from '../../model/decisions'
import type { DecisionFields } from '../../model/decisions'
import { about, drawing, fields } from '../../model/decisions.testkit'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { DecisionsDialog } from './DecisionsDialog'
import { openDecisions } from './store'
import type { Asked } from './store'
import { CANCEL, DISCARD, gone, KEYS_LINE, NEW_RECORD, PART, removeAbout, removeConsidered, removedConsidered, REPLACED_BY_NEEDED, SAVE_AS_NEW, saved, unsaved } from './words'

/**
 * The dialog of decisions in a DOM without layout, on the real stores: when a form is open under the list and
 * when the list stands alone, and that a form with typed words is never left in silence by a key. How high the
 * list is and how many rows it shows is seen in the running app (e2e/decisions.spec.ts). The keys of the form:
 * Tab stops at fields alone, the options come and go by their own keys, Ctrl+Enter saves from a button too.
 */

let host: HTMLDivElement
let root: Root

const part = <T extends HTMLElement = HTMLElement>(name: string) => document.querySelector<T>(`[data-decisions="${name}"]`)
const isOpen = () => useUI.getState().dialog === 'decisions'
const listAlone = () => document.querySelector('.decisions')!.classList.contains('decisions--list')
const open = (asked?: Asked) => act(() => openDecisions(asked))
const press = (name: string) => act(() => part(name)!.click())
const esc = () => act(() => void (part('title') ?? part('search'))!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
const all = (name: string) => [...document.querySelectorAll<HTMLInputElement>(`[data-decisions="${name}"]`)]
const options = () => all('considered-what')
const key = (on: Element, init: KeyboardEventInit) => act(() => void on.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })))
const ctrlZ = { key: 'z', code: 'KeyZ', ctrlKey: true }
/** Where Tab stops in the form, in the order of the page: the kit's rule (`tabbables`) without the layout this DOM lacks. */
const tabStops = () => [...part('form')!.querySelectorAll<HTMLButtonElement>('button, input, select, textarea, [tabindex]')].filter((el) => el.tabIndex >= 0 && !el.disabled)
const said = () => useUI.getState().toasts.map((up) => up.message)
/** Types into a field ("What was decided" unless another is named) as a person does: the browser's own setter, then the event React listens for. */
function type(words: string, field = part<HTMLInputElement>('title')!): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    setter.call(field, words)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
/** Two decisions: D1 about the shape a, D2 about the whole drawing. */
function decide(): void {
  act(() =>
    useDoc.getState().apply((d) => {
      const doc = d as ArchDocument
      addDecision(doc, 'k1', fields('One gateway', { about: [about(doc, { node: 'a' })] }))
      addDecision(doc, 'k2', fields('Keys rotate monthly'))
    }),
  )
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  // The row in hand is kept in view; a DOM without layout has no such method.
  ;(Element.prototype as { scrollIntoView?: unknown }).scrollIntoView ??= () => {}
  useDoc.getState().setDocument(drawing())
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null, toasts: [] })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<DecisionsDialog />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('a form with typed words is never left in silence by a key', () => {
  it('Esc with nothing typed closes at once', () => {
    open({ record: 'new' })
    esc()
    expect(isOpen()).toBe(false)
  })

  it('Esc with typed words asks the one question, keeps the words, and the foot says what Esc does now', () => {
    open({ record: 'new' })
    type('One gateway')
    esc()
    expect(isOpen()).toBe(true)
    expect(part('says')!.textContent).toContain(unsaved(NEW_RECORD.toLowerCase()))
    expect(part('says')!.textContent).toContain(DISCARD)
    expect(part<HTMLInputElement>('title')!.value).toBe('One gateway')
    expect(document.querySelector('.decisions__keys')!.textContent).toContain(KEYS_LINE.leave)
  })

  it('a second Esc closes and the words are left: nothing is written', () => {
    open({ record: 'new' })
    type('One gateway')
    esc()
    esc()
    expect(isOpen()).toBe(false)
    expect(useDoc.getState().doc.decisions).toBeUndefined()
  })

  it('words typed after the question take it back: the next Esc asks again', () => {
    open({ record: 'new' })
    type('One gateway')
    esc()
    type('One gateway for every model')
    expect(part('says')!.textContent).not.toContain(DISCARD)
    esc()
    expect(isOpen()).toBe(true)
    expect(part('says')!.textContent).toContain(DISCARD)
  })
})

/** A new decision with two options typed, the second by Enter in the first. */
function twoOptions(): void {
  open({ record: 'new' })
  type('One gateway')
  type('Direct calls', options()[0])
  key(options()[0], { key: 'Enter' })
  type('A sidecar', options()[1])
}

describe('Tab walks from field to field, and the options come and go by keys of their own', () => {
  it('with two options no button stands in the Tab road from "What was decided" to "What follows": a space typed after one Tab is a word', () => {
    twoOptions()
    expect(tabStops().slice(0, 7).map((stop) => `${stop.tagName} ${stop.dataset.decisions}`)).toEqual(['INPUT title', 'TEXTAREA why', 'INPUT considered-what', 'INPUT considered-why', 'INPUT considered-what', 'INPUT considered-why', 'TEXTAREA follows'])
  })

  it('Enter in the last option hands the keyboard to a new one once it says something; in an empty one it makes none', () => {
    open({ record: 'new' })
    key(options()[0], { key: 'Enter' })
    expect(options()).toHaveLength(1)
    type('No one place for a key', all('considered-why')[0])
    key(all('considered-why')[0], { key: 'Enter' })
    expect(options()).toHaveLength(2)
    expect(document.activeElement).toBe(options()[1])
  })

  it('Enter in an option that is not the last goes to the next and makes none', () => {
    twoOptions()
    key(options()[0], { key: 'Enter' })
    expect(options()).toHaveLength(2)
    expect(document.activeElement).toBe(options()[1])
  })

  it('Backspace in an option that says nothing removes it, and the keyboard is in the option before', () => {
    open({ record: 'new' })
    type('Direct calls', options()[0])
    key(options()[0], { key: 'Enter' })
    key(options()[1], { key: 'Backspace' })
    expect(options().map((field) => field.value)).toEqual(['Direct calls'])
    expect(document.activeElement).toBe(options()[0])
    expect(part('removed')).toBeNull()
  })

  it.each([
    ['in an option that has a "why not"', {}],
    ['held down', { repeat: true }],
  ])('Backspace %s removes nothing', (_, held) => {
    open({ record: 'new' })
    type('Direct calls', options()[0])
    key(options()[0], { key: 'Enter' })
    if (!('repeat' in held)) type('Twelve to patch', all('considered-why')[1])
    key(options()[1], { key: 'Backspace', ...held })
    expect(options()).toHaveLength(2)
  })

  it('an option removed by its button leaves the keyboard in the option before and says so; one Ctrl+Z in the form puts its words back', () => {
    twoOptions()
    act(() => document.querySelector<HTMLButtonElement>(`[aria-label="${removeConsidered(2)}"]`)!.click())
    expect(options().map((field) => field.value)).toEqual(['Direct calls'])
    expect(document.activeElement).toBe(options()[0])
    expect(part('removed')!.textContent).toContain(removedConsidered(2))
    key(part('follows')!, ctrlZ)
    expect(options().map((field) => field.value)).toEqual(['Direct calls', 'A sidecar'])
    expect(document.activeElement).toBe(options()[1])
    expect(part('removed')).toBeNull()
  })

  it('words typed after a removal end its way back: Ctrl+Z is the field\'s own again', () => {
    twoOptions()
    act(() => document.querySelector<HTMLButtonElement>(`[aria-label="${removeConsidered(2)}"]`)!.click())
    type('One gateway for every model')
    expect(part('removed')).toBeNull()
    key(part('title')!, ctrlZ)
    expect(options()).toHaveLength(1)
  })
})

describe('Ctrl+Enter saves from anywhere in the dialog, and what was said of a save goes with its undo', () => {
  it.each([
    ['"Save"', () => part('save')!],
    ['"Cancel"', () => [...document.querySelectorAll('.decisions__foot button')].find((button) => button.textContent === CANCEL)!],
    ['the "x"', () => document.querySelector('[role="dialog"] [aria-label="Close"]')!],
    ['a field', () => part('follows')!],
  ])('with the keyboard on %s', (_, on) => {
    open({ record: 'new' })
    type('One gateway')
    key(on(), { key: 'Enter', code: 'Enter', ctrlKey: true })
    expect(decisionsOf(useDoc.getState().doc).map((record) => record.title)).toEqual(['One gateway'])
    expect(isOpen()).toBe(false)
  })

  it('"D1 saved" stays through an edit of something else and goes when the save is undone', () => {
    open({ record: 'new' })
    type('One gateway')
    press('save')
    const sentence = saved(decisionsOf(useDoc.getState().doc)[0])
    expect(said()).toEqual([sentence])
    act(() => useDoc.getState().updateNode('b', { label: 'Bedrock, the models' }))
    expect(said()).toEqual([sentence])
    act(() => useDoc.getState().undo())
    act(() => useDoc.getState().undo())
    expect(said()).toEqual([])
  })
})

describe('the list alone, and the list beside an open form', () => {
  it('opened as the list it is the list alone, with nothing to save', () => {
    decide()
    open()
    expect(listAlone()).toBe(true)
    expect(part('form')).toBeNull()
    expect(part('save')).toBeNull()
    expect(part('delete')).toBeNull()
  })

  it('the row in hand opens its form under the list, with the keyboard in "What was decided"', () => {
    decide()
    open()
    press('edit')
    expect(listAlone()).toBe(false)
    expect(part<HTMLInputElement>('title')!.value).toBe('One gateway')
    expect(document.activeElement).toBe(part('title'))
    expect(part('edit')).toBeNull()
  })

  it('a save from the list goes back to the whole list, the keyboard in the search', () => {
    decide()
    open()
    press('edit')
    type('One gateway for every model')
    press('save')
    expect(decisionsOf(useDoc.getState().doc)[0].title).toBe('One gateway for every model')
    expect(isOpen()).toBe(true)
    expect(listAlone()).toBe(true)
    expect(document.activeElement).toBe(part('search'))
  })

  describe('on a drawing that has given the last number a decision can have', () => {
    /** Two decisions, and the table says that the highest number is given; the sentence that the model says of it. */
    function lastGiven(): string {
      decide()
      act(() => useDoc.getState().apply((d) => void ((d as ArchDocument).decisions!.given = HIGHEST_NUMBER)))
      return takesNoneSays(useDoc.getState().doc)
    }

    it('"Add a decision" is off and says so', () => {
      const sentence = lastGiven()
      expect(sentence).toContain('has given the highest number that a decision can have (D999999999999999)')
      open()
      expect(part<HTMLButtonElement>('add')!.disabled).toBe(true)
      expect(part('add')!.title).toBe(sentence)
    })

    it('the form of a new decision says it at once, and its save writes none and says it', () => {
      const sentence = lastGiven()
      open({ record: 'new' })
      expect(part('says')!.textContent).toContain(sentence)
      type('One more')
      press('save')
      expect(said()).toEqual([sentence])
      expect(decisionsOf(useDoc.getState().doc)).toHaveLength(2)
    })
  })

  it('"Add a decision" opens the form of a new one under the list', () => {
    decide()
    open()
    press('add')
    expect(listAlone()).toBe(false)
    expect(part('which')!.textContent).toBe(NEW_RECORD)
    expect(document.activeElement).toBe(part('title'))
  })

  it.each([
    ['at a record, as a tag or a row of the fold opens it', { record: 'k1' }, true],
    ['for a new decision', { record: 'new' }, true],
    ['as the list, on a drawing with no decision', {}, false],
  ] as const)('the form is open from the start when the dialog is opened %s', (_, asked, decided) => {
    if (decided) decide()
    open(asked)
    expect(listAlone()).toBe(false)
    expect(part('form')).not.toBeNull()
  })
})

/** What the drawing holds of D1 or D2. */
const held = (id: string) => decisionOf(useDoc.getState().doc, id)
/** Another window or an agent changes parts of a decision; every other part stays as the drawing has it. */
const byAnother = (id: string, parts: Partial<DecisionFields>) => act(() => useDoc.getState().apply((d) => void changeDecision(d as ArchDocument, id, { ...decisionOf(d as ArchDocument, id)!, ...parts })))
const takenOff = (id: string) => act(() => useDoc.getState().apply((d) => removeDecision(d as ArchDocument, id)))
const undo = () => act(() => useDoc.getState().undo())
const discard = () => act(() => [...part('says')!.querySelectorAll('button')].find((button) => button.textContent === DISCARD)!.click())
const titleSays = () => part<HTMLInputElement>('title')!.value
const whySays = () => document.querySelector<HTMLTextAreaElement>('[data-decisions="why"]')!.value
const stateSays = () => document.querySelector(`[aria-label="${PART.state}"] [aria-checked="true"], [aria-label="${PART.state}"] [aria-pressed="true"]`)!.textContent
const choose = (state: string) => act(() => [...document.querySelectorAll<HTMLElement>(`[aria-label="${PART.state}"] button`)].find((one) => one.textContent === state)!.click())

describe('what the drawing is given while a decision is open', () => {
  beforeEach(() => {
    decide()
    open({ record: 'k1' })
  })

  it('shows in every field that nobody typed in, and Esc asks nothing', () => {
    byAnother('k1', { title: 'One gateway for all', state: 'proposed', why: 'Keys in one place', about: [] })
    expect([titleSays(), stateSays(), whySays()]).toEqual(['One gateway for all', 'Proposed', 'Keys in one place'])
    expect(part('about')!.textContent).not.toContain('Gateway')
    esc()
    expect(isOpen()).toBe(false)
  })

  it('Save writes the field typed here and leaves the others as the drawing has them, as one undo step', () => {
    type('One gateway for every model')
    byAnother('k1', { state: 'proposed', why: 'Keys in one place' })
    const before = held('k1')!
    press('save')
    expect(held('k1')).toEqual({ ...before, title: 'One gateway for every model' })
    undo()
    expect(held('k1')).toEqual(before)
  })

  it('Save with nothing typed writes nothing', () => {
    byAnother('k1', { why: 'Keys in one place' })
    const before = useDoc.getState().doc
    press('save')
    expect(useDoc.getState().doc).toBe(before)
    expect(listAlone()).toBe(true)
  })

  it('a field typed here keeps its words where the drawing changed it too, and "Discard them" shows the drawing', () => {
    type('One gateway for every model')
    byAnother('k1', { title: 'A gateway a team' })
    expect(titleSays()).toBe('One gateway for every model')
    esc()
    discard()
    expect(titleSays()).toBe('A gateway a team')
    expect(held('k1')!.title).toBe('A gateway a team')
  })

  it('typed words that the drawing now says too are nothing to lose: Esc closes at once', () => {
    type('One gateway for every model')
    byAnother('k1', { title: 'One gateway for every model' })
    esc()
    expect(isOpen()).toBe(false)
  })

  it('the list About is one field: once an entry is taken off here, Save writes the list as the form has it', () => {
    act(() => document.querySelector<HTMLButtonElement>(`[aria-label="${removeAbout('Gateway')}"]`)!.click())
    byAnother('k1', { about: [about(useDoc.getState().doc, { node: 'a' }), about(useDoc.getState().doc, { node: 'b' })], why: 'Keys in one place' })
    press('save')
    expect(held('k1')).toMatchObject({ about: [], why: 'Keys in one place' })
  })

  it('an option removed here can be put back after the drawing changed another field', () => {
    byAnother('k1', { considered: [{ what: 'Direct calls' }, { what: 'A sidecar' }] })
    act(() => document.querySelector<HTMLButtonElement>(`[aria-label="${removeConsidered(2)}"]`)!.click())
    byAnother('k1', { why: 'Keys in one place' })
    key(part('follows')!, ctrlZ)
    expect(options().map((field) => field.value)).toEqual(['Direct calls', 'A sidecar', ''])
    expect(whySays()).toBe('Keys in one place')
  })

  it('a state chosen here stays, and one that the drawing sets brings the decision that replaced it', () => {
    byAnother('k1', { state: 'replaced', replacedBy: 'k2' })
    expect(stateSays()).toBe('Replaced')
    type('The old gateway')
    press('save')
    expect(held('k1')).toMatchObject({ title: 'The old gateway', state: 'replaced', replacedBy: 'k2' })
    press('edit')
    choose('Proposed')
    byAnother('k1', { state: 'decided', replacedBy: undefined })
    press('save')
    expect(held('k1')!.state).toBe('proposed')
  })

  it('a new decision keeps what it was opened with, whatever the drawing is given', () => {
    press('add')
    type('Keys live in the vault')
    byAnother('k1', { title: 'A gateway a team' })
    takenOff('k2')
    expect(titleSays()).toBe('Keys live in the vault')
    press('save')
    expect(decisionsOf(useDoc.getState().doc).map((record) => record.title)).toEqual(['A gateway a team', 'Keys live in the vault'])
  })
})

describe('a decision that is taken off the drawing while its form is open', () => {
  beforeEach(() => {
    decide()
    open({ record: 'k1' })
  })

  it('with nothing typed the window goes back to the list and says so, the keyboard in the search', () => {
    takenOff('k1')
    expect(listAlone()).toBe(true)
    expect(document.activeElement).toBe(part('search'))
    expect(document.querySelector('[data-decisions="row"][aria-selected="true"]')!.textContent).toContain('Keys rotate monthly')
    expect(said()).toEqual([gone('D1')])
  })

  it('with typed words the form keeps them, and Save says that the decision is gone and writes nothing', () => {
    type('One gateway for every model')
    takenOff('k1')
    const before = useDoc.getState().doc
    expect(part('which')!.textContent).toBe('D1 One gateway')
    press('save')
    expect(useDoc.getState().doc).toBe(before)
    expect(part('says')!.textContent).toBe(`${gone('D1')} ${SAVE_AS_NEW}`)
    expect(titleSays()).toBe('One gateway for every model')
    expect(said()).toEqual([])
  })

  it('a second Save adds the form as a new decision under the next number, as one undo step', () => {
    type('One gateway for every model')
    takenOff('k1')
    press('save')
    press('save')
    expect(decisionsOf(useDoc.getState().doc).map(({ number, title }) => [number, title])).toEqual([[2, 'Keys rotate monthly'], [3, 'One gateway for every model']])
    expect(decisionsOf(useDoc.getState().doc)[1].about).toEqual([{ node: 'a', name: 'Gateway' }])
    expect(listAlone()).toBe(true)
    undo()
    expect(decisionsOf(useDoc.getState().doc).map(({ number }) => number)).toEqual([2])
  })

  it('"Discard them" goes back to the list', () => {
    type('One gateway for every model')
    takenOff('k1')
    esc()
    discard()
    expect(listAlone()).toBe(true)
  })

  it('a decision that comes back is written again, and Save asks anew where it goes a second time', () => {
    type('One gateway for every model')
    takenOff('k1')
    press('save')
    undo()
    expect(part('says')!.textContent).toBe('')
    takenOff('k1')
    press('save')
    expect(part('says')!.textContent).toContain(gone('D1'))
    undo()
    press('save')
    expect(held('k1')!.title).toBe('One gateway for every model')
  })

  it('on a drawing that takes no new decision Save says that too, and offers none', () => {
    act(() => useDoc.getState().apply((d) => void ((d as ArchDocument).decisions!.given = HIGHEST_NUMBER)))
    type('One gateway for every model')
    takenOff('k1')
    press('save')
    expect(part('says')!.textContent).toBe(gone('D1') + takesNoneSays(useDoc.getState().doc))
    press('save')
    expect(decisionsOf(useDoc.getState().doc)).toHaveLength(1)
    expect(titleSays()).toBe('One gateway for every model')
  })

  it('a replacement that was chosen here and is taken off is asked for again', () => {
    choose('Replaced')
    act(() => document.querySelector<HTMLElement>(`[aria-label="${PART.replacedBy}"]`)!.click())
    act(() => [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((one) => one.textContent!.includes('D2') && !one.dataset.decisions)!.click())
    takenOff('k2')
    press('save')
    expect(part('says')!.textContent).toContain(REPLACED_BY_NEEDED)
    expect(held('k1')!.state).toBe('decided')
  })
})
