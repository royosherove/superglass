// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { PNG } from '../../model/testing/pictures'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { KEEP_MINE, KEEP_THERE, MEANWHILE, MEANWHILE_AGAIN, nowGone, ONE_STAYS, THERE_NOW } from '../explain/words'
import { NOTE_DOC } from './noteDocCommands'
import { NoteDocDialog } from './NoteDocDialog'
import { MODE, NOT_A_NOTE_NOW } from './noteDocWords'

/*
 * Another writer while the dialog of a sticky note is open, in a DOM without layout: an operation or a second
 * window writes the note under the dialog (here: the store, as either lays it). What a press that would write
 * then writes, what the dialog says and shows, and what each of the two choices keeps.
 */

const BEGAN = 'Ask the night shift'
const MINE = `${BEGAN}\n\n- and the porter`
/** What the other writes: a heading and a link, which the dialog must draw as words that cannot be pressed. */
const THEIRS = '# Gate log\n\nSee the [rota](https://rota.example/night) first'
const PICTURED = `${BEGAN}\n\n![the gate](picture 1)`

function drawing(): ArchDocument {
  const doc = createDocument()
  doc.nodes.note = createNode({ layerId: doc.layers[0].id, id: 'note', kind: 'note', label: BEGAN })
  return doc
}

let root: Root
let host: HTMLElement
const note = () => useDoc.getState().doc.nodes.note
const steps = () => useDoc.getState().past.length
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const field = () => dialog()!.querySelector('textarea')!
const there = () => dialog()!.querySelector<HTMLElement>('[data-testid="note-doc-there"]')
const alerts = () => [...dialog()!.querySelectorAll('[role="alert"]')].map((one) => one.textContent ?? '')
const button = (words: string) => [...dialog()!.querySelectorAll('button')].find((one) => one.textContent?.trim().startsWith(words))!
const press = (words: string) => act(() => button(words).click())
const key = (init: KeyboardEventInit) => act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })))
function type(value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
  act(() => {
    setter.call(field(), value)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function open(): Promise<void> {
  act(() => {
    useUI.getState().select({ nodeIds: ['note'] })
    useUI.getState().openDialog(NOTE_DOC)
  })
  await act(async () => {
    await import('./NoteDocBody')
    await Promise.resolve()
  })
}
/** Another writes the note under the open dialog; the steps of Undo are counted from after its write. */
function otherWrites(write: () => void): { before: number; drawing: ArchDocument } {
  act(write)
  return { before: steps(), drawing: useDoc.getState().doc }
}
/** The other lays a picture into the note, with its line and the word. */
const picturedByAnother = (draft: ArchDocument): void => {
  Object.assign(draft.nodes.note, { label: PICTURED, labelAs: 'markdown', pictures: [PNG] })
}
const closeButton = () => act(() => dialog()!.querySelector<HTMLElement>('button[aria-label^="Close"]')!.click())
const pressBeside = () => act(() => void document.querySelector<HTMLElement>('.k-scrim')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))
const otherLabels = (label = THEIRS) => otherWrites(() => useDoc.getState().updateNode('note', { label, labelAs: 'markdown' }))
/** The dialog stays, has written nothing since the other wrote, and says so once. */
function staysAndSaysSo({ before, drawing }: { before: number; drawing: ArchDocument }, sentence = MEANWHILE): void {
  expect([dialog() !== null, useDoc.getState().doc === drawing, steps() - before]).toEqual([true, true, 0])
  expect(alerts()).toEqual([`${sentence} ${ONE_STAYS}`])
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useDoc.getState().setDocument(drawing())
  useUI.setState({ dialog: null, selection: { nodeIds: [], edgeIds: [] } })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<NoteDocDialog />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('another writer while the dialog of a sticky note is open', () => {
  it('at Done with words typed writes nothing, stays, says so, and shows what is there now beside the words of the person', async () => {
    await open()
    type(MINE)
    const other = otherLabels()
    press('Done')
    staysAndSaysSo(other)
    expect([note().label, field().value]).toEqual([THEIRS, MINE])
    expect(dialog()!.querySelector(`#${CSS.escape(there()!.getAttribute('aria-labelledby')!)}`)!.textContent).toBe(THERE_NOW)
    expect([there()!.querySelector('.explain__heading')!.textContent, there()!.textContent]).toEqual(['Gate log', expect.stringContaining('See the rota first')])
    // What another wrote is drawn told that nothing can be pressed: a link is its words.
    expect(there()!.querySelector('a')).toBeNull()
    expect(document.activeElement).toBe(button(KEEP_MINE))
    expect(button('Done')).toBeUndefined()
  })

  it('Keep mine writes the text of the person as one step of Undo, and one Undo brings back what the other wrote', async () => {
    await open()
    type(MINE)
    const other = otherWrites(() => useDoc.getState().apply(picturedByAnother))
    press('Done')
    press(KEEP_MINE)
    // The hand of the dialog holds no picture: the one that the other laid goes with their words.
    expect([dialog(), note().label, note().labelAs, note().pictures, steps() - other.before]).toEqual([null, MINE, 'markdown', undefined, 1])
    act(() => useDoc.getState().undo())
    expect([note().label, note().labelAs, note().pictures]).toEqual([PICTURED, 'markdown', [PNG]])
    expect(useDoc.getState().doc).toBe(other.drawing)
  })

  it('Keep mine writes the words of the person also where they typed them back to what the dialog opened with', async () => {
    await open()
    type(MINE)
    const other = otherLabels()
    press('Done')
    type(BEGAN)
    press(KEEP_MINE)
    expect([dialog(), note().label, note().labelAs, steps() - other.before]).toEqual([null, BEGAN, undefined, 1])
  })

  it('Keep what is there now closes and writes nothing: the drawing is the same object', async () => {
    await open()
    type(MINE)
    const other = otherLabels()
    press('Done')
    press(KEEP_THERE)
    expect([dialog(), useDoc.getState().doc === other.drawing, steps() - other.before]).toEqual([null, true, 0])
  })

  it.each([KEEP_MINE, KEEP_THERE])('changed once more before "%s": nothing is written, it says so again, shows the new words, and the keyboard stays on the choice', async (choice) => {
    await open()
    type(MINE)
    otherLabels()
    press('Done')
    const again = otherLabels('Gate log, second watch')
    act(() => button(choice).focus())
    press(choice)
    staysAndSaysSo(again, MEANWHILE_AGAIN)
    expect([there()!.textContent, field().value, document.activeElement === button(choice)]).toEqual(['Gate log, second watch', MINE, true])
  })

  it('with nothing typed every way out closes and writes nothing: a picture and the word that the other laid stay', async () => {
    for (const out of [() => press('Done'), () => key({ key: 'Enter', ctrlKey: true }), () => key({ key: 'Escape' }), closeButton, pressBeside]) {
      act(() => useDoc.getState().setDocument(drawing()))
      await open()
      const other = otherWrites(() => useDoc.getState().apply(picturedByAnother))
      out()
      expect([dialog(), useDoc.getState().doc === other.drawing, steps() - other.before]).toEqual([null, true, 0])
    }
  })

  it.each<[string, () => void]>([
    ['Mod+Enter', () => key({ key: 'Enter', ctrlKey: true })],
    ['Esc', () => key({ key: 'Escape' })],
    ['the close button', closeButton],
    ['a press beside the dialog', pressBeside],
  ])('%s with words typed asks first too: nothing is written and the dialog stays', async (_, out) => {
    await open()
    type(MINE)
    const other = otherLabels()
    out()
    staysAndSaysSo(other)
    expect(document.activeElement).toBe(button(KEEP_MINE))
    // While the choice stands a way out writes nothing, loses nothing and leaves the keyboard on the first choice.
    act(() => button(KEEP_THERE).focus())
    out()
    staysAndSaysSo(other)
    expect([field().value, document.activeElement === button(KEEP_MINE)]).toEqual([MINE, true])
  })

  it('Esc with words typed keeps them where nobody else wrote: one step of Undo', async () => {
    await open()
    const before = steps()
    type(MINE)
    key({ key: 'Escape' })
    expect([dialog(), note().label, steps() - before]).toEqual([null, MINE, 1])
  })

  it.each<[string, () => void, string]>([
    ['taken out of the drawing', () => useDoc.getState().removeNodes(['note']), nowGone(1, 1)],
    ['turned into another shape', () => useDoc.getState().updateNode('note', { kind: 'box' }), NOT_A_NOTE_NOW],
  ])('a note %s: the dialog says so, Keep mine cannot be pressed, and the keyboard is on the choice that is left', async (_, write, sentence) => {
    await open()
    type(MINE)
    const other = otherWrites(write)
    press('Done')
    staysAndSaysSo(other)
    expect([there()!.textContent, button(KEEP_MINE).disabled, document.activeElement === button(KEEP_THERE)]).toEqual([sentence, true, true])
    press(KEEP_THERE)
    expect([dialog(), useDoc.getState().doc === other.drawing]).toEqual([null, true])
  })

  it.each([KEEP_MINE, KEEP_THERE])('the second press of a double press takes no choice: "%s"', async (choice) => {
    await open()
    type(MINE)
    const other = otherLabels()
    press('Done')
    act(() => void button(choice).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 })))
    staysAndSaysSo(other)
  })

  it('under "As it looks" too: Done writes nothing, says so, and shows what is there now over the look that is typed into', async () => {
    await open()
    type(MINE)
    act(() => [...dialog()!.querySelector(`[aria-label="${MODE}"]`)!.querySelectorAll('button')].find((one) => one.textContent === 'As it looks')!.click())
    const other = otherLabels()
    press('Done')
    staysAndSaysSo(other)
    const typedInto = dialog()!.querySelector<HTMLElement>('[data-testid="note-looks"]')!
    expect([there()!.querySelector('.explain__heading')!.textContent, there()!.querySelector('a'), typedInto.textContent]).toEqual(['Gate log', null, expect.stringContaining('and the porter')])
    expect(there()!.compareDocumentPosition(typedInto) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    press(KEEP_MINE)
    expect([dialog(), note().label, steps() - other.before]).toEqual([null, MINE, 1])
  })
})
