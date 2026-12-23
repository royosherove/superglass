// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { sign } from './asLooks/noteDocStepsTexts'
import { CUT } from './noteDocBound'
import { NOTE_DOC } from './noteDocCommands'
import { NoteDocDialog } from './NoteDocDialog'
import { keepModeUsed } from './noteDocLastMode'
import { MODES, NOT_AS_IT_LOOKS } from './noteDocWords'

/*
 * A sticky note whose Markdown the look would not write back whole is typed as Markdown, in a DOM without
 * layout, also in a browser that last typed as it looks: a note longer than the dialog holds, and a note where
 * fences hold blanks alone. Left with no key pressed, such a note is the letters it was. The words are a
 * made-up firing log of a pottery.
 */

const TICKS = sign(0x60).repeat(3)
const fenced = (text: string): string => `${TICKS}\n${text}\n${TICKS}`
/** 1,400 rows of a schedule: more letters than the dialog holds of one note, so its bound falls among them. */
const SCHEDULE = Array.from({ length: 1_400 }, (_, row) => `dry ${String(row).padStart(4, '0')}`).join('\n')
const LONGER_THAN_THE_DIALOG_HOLDS = `Kiln log\n\n${fenced(SCHEDULE)}\n\nUnload at noon, then glaze`

/** A block that fences lay around blanks alone, among the words of a note: the reader lays no block of code for it. */
const amongWords = (blanks: string): string => `Bisque firing\n\n${fenced('cone 06')}\n\n${fenced(blanks)}\n\nUnload at noon`

const NOTES: Array<[name: string, note: string]> = [
  ['more letters than the dialog holds, the bound among the lines of a block of code', LONGER_THAN_THE_DIALOG_HOLDS],
  ['fences around three spaces', amongWords('   ')],
  ['fences around two blank lines', amongWords('\n')],
  ['fences around a tab', amongWords(sign(9))],
  ['fences around a blank that does not break (160)', amongWords(sign(160))],
  ['fences around a form feed (12)', amongWords(sign(12))],
  ['two fences with no line between them', `Bisque firing\n\n${TICKS}\n${TICKS}\n\nUnload at noon`],
]

function drawing(label: string): ArchDocument {
  const doc = createDocument()
  doc.nodes.note = createNode({ layerId: doc.layers[0].id, id: 'note', kind: 'note', label })
  return doc
}

let root: Root
let host: HTMLElement
const label = () => useDoc.getState().doc.nodes.note.label
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!
const field = () => dialog().querySelector('textarea')
const typedInto = () => dialog().querySelector<HTMLElement>('[data-testid="note-looks"]')
const saidInTheDialog = () => [...dialog().querySelectorAll('[role="status"]')].map((one) => one.textContent)
const press = (words: string) => act(() => [...dialog().querySelectorAll('button')].find((one) => one.textContent?.trim().startsWith(words))!.click())
/** The dialog of the note, opened in a browser that last typed as it looks, its body come. */
async function openAfterTheLook(note: string): Promise<void> {
  useDoc.getState().setDocument(drawing(note))
  keepModeUsed('looks')
  act(() => {
    useUI.getState().select({ nodeIds: ['note'] })
    useUI.getState().openDialog(NOTE_DOC)
  })
  await act(async () => {
    await import('./NoteDocBody')
    await Promise.resolve()
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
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

describe.each(NOTES)('the dialog of a sticky note that holds %s, in a browser that last typed as it looks', (_name, note) => {
  beforeEach(() => openAfterTheLook(note))

  it('opens under Markdown, with the field', () => {
    expect(field()).not.toBeNull()
    expect(typedInto()).toBeNull()
  })

  it('is not typed into after a press on "As it looks", and says that it is typed as Markdown', () => {
    press(MODES.find((one) => one.value === 'looks')!.label)
    expect(typedInto()).toBeNull()
    expect(saidInTheDialog()).toContain(NOT_AS_IT_LOOKS)
  })

  it('is the letters it was after Done with no key pressed', () => {
    press('Done')
    expect(label()).toBe(note)
  })
})

describe('the dialog of a sticky note that holds more letters than the dialog holds', () => {
  it('says under the field that what came after them was left out', async () => {
    await openAfterTheLook(LONGER_THAN_THE_DIALOG_HOLDS)
    expect(saidInTheDialog()).toContain(CUT)
  })
})
