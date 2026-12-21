// @vitest-environment jsdom
import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { marksOfBlocks } from '../../../model/explanationMarks'
import { linkOf } from '../../../model/explanationRead'
import { ADDRESS_NOT_TAKEN, REMOVE_LINK, SET_LINK } from '../noteDocWords'
import { NOTHING_SELECTED } from './noteDocSteps'
import { blocksOfNote } from './noteDocStepsTexts'
import { button, carried, key, markdown, said, select, selection, shows, surface, tags } from './noteLooksDomKit'

/*
 * The row of an address under the buttons of the look, in a DOM without layout: what a press on Link opens, what
 * lays a link and what lays nothing. Real keys, a real paste into the field and the fit are held in the running
 * app (e2e/note-link-row.spec.ts).
 */

const NOTE = 'Count the tickets\n\n- open ones\n- closed ones\n\nThen call **Dana**.'
const GUIDE = 'https://guide.example/night'
const LINKED = NOTE.replace('tickets', `[tickets](${GUIDE})`)

const row = () => document.querySelector<HTMLElement>('[data-testid="note-looks-link"]')
const field = () => row()!.querySelector('input')!

/** A text typed over what the field holds, as a browser says it. */
function fill(text: string): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(field(), text)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** A key pressed in the field: the event, which says whether it was taken. */
function fieldKey(init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  act(() => void field().dispatchEvent(event))
  return event
}

const press = (words: string) => act(() => button(words).click())

/** The words "tickets" selected and Link pressed. */
function linkOnTickets(began = NOTE): void {
  shows(began)
  select(0, 10, 0, 17)
  press('Link')
}

/** What the look must hold after everything that the row does: no element that could be followed or fetched, none that the renderer does not draw, and the Markdown as the reader reads it back. */
function holdsNoMarkup(): void {
  expect(surface().querySelector('a, [href], [src]')).toBeNull()
  expect(tags().filter((tag) => !['DIV', 'P', 'UL', 'LI', 'STRONG', 'SPAN'].includes(tag))).toEqual([])
  expect(marksOfBlocks(blocksOfNote(markdown()!))).toBe(markdown())
}

describe('the row of an address under the buttons of the look', () => {
  it('opens at a press on Link with the keyboard in its field, https:// selected, and names the words in hand', () => {
    linkOnTickets()
    expect(document.activeElement).toBe(field())
    expect([field().value, field().selectionStart, field().selectionEnd]).toEqual(['https://', 0, 8])
    expect(row()!.textContent).toContain('tickets')
    expect(field().labels?.[0]?.textContent).toContain('tickets')
    expect(button('Link').getAttribute('aria-expanded')).toBe('true')
    expect(button(REMOVE_LINK)).toBeUndefined()
    holdsNoMarkup()
  })

  it('lays the link at Enter: the row goes and the words are selected in the look again', () => {
    linkOnTickets()
    fill(GUIDE)
    expect(fieldKey({ key: 'Enter' }).defaultPrevented).toBe(true)
    expect(markdown()).toBe(LINKED)
    expect(row()).toBeNull()
    expect(document.activeElement).toBe(surface())
    expect(selection().toString()).toBe('tickets')
    holdsNoMarkup()
  })

  it('lays the link at a press on its button, with the spelling of the one rule', () => {
    linkOnTickets()
    fill('  Guide.Example/Night ')
    press(SET_LINK)
    const address = linkOf('https://Guide.Example/Night')!.href
    expect(markdown()).toBe(NOTE.replace('tickets', `[tickets](${address})`))
    holdsNoMarkup()
  })

  it('closes at Esc and lays nothing: the key is taken, so that a dialog around it stays', () => {
    linkOnTickets()
    fill(GUIDE)
    expect(fieldKey({ key: 'Escape' }).defaultPrevented).toBe(true)
    expect(row()).toBeNull()
    expect(markdown()).toBe(NOTE)
    expect(selection().toString()).toBe('tickets')
  })

  it('leaves Enter with Ctrl or Cmd to whoever holds the note', () => {
    linkOnTickets()
    fill(GUIDE)
    expect(fieldKey({ key: 'Enter', ctrlKey: true }).defaultPrevented).toBe(false)
    expect(fieldKey({ key: 'Enter', metaKey: true }).defaultPrevented).toBe(false)
    expect(markdown()).toBe(NOTE)
  })

  it('lays nothing when the field is left', () => {
    linkOnTickets()
    fill(GUIDE)
    act(() => {
      field().blur()
      field().dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(markdown()).toBe(NOTE)
    expect(row()).not.toBeNull()
  })

  it('closes at a second press on Link', () => {
    linkOnTickets()
    press('Link')
    expect(row()).toBeNull()
    expect(markdown()).toBe(NOTE)
    expect(button('Link').getAttribute('aria-expanded')).toBe('false')
  })

  it('is gone when the note changes under it, and nothing of the field is laid', () => {
    linkOnTickets()
    fill(GUIDE)
    select(0, 5)
    carried('paste', { 'text/plain': 's' })
    expect(markdown()).toBe(NOTE.replace('Count', 'Counts'))
    expect(row()).toBeNull()
  })

  it('says to select words first at a caret outside every link, and opens nothing', () => {
    shows(NOTE)
    select(0, 5)
    press('Link')
    expect(row()).toBeNull()
    expect(said()).toEqual([NOTHING_SELECTED])
  })

  it('opens with the address of the link of the caret, and its button takes the link off', () => {
    shows(LINKED)
    select(0, 13)
    press('Link')
    expect([field().value, field().selectionStart, field().selectionEnd]).toEqual([GUIDE, 0, GUIDE.length])
    expect(row()!.textContent).toContain('tickets')
    press(REMOVE_LINK)
    expect(markdown()).toBe(NOTE)
    expect(row()).toBeNull()
    expect(selection().toString()).toBe('tickets')
    holdsNoMarkup()
  })

  it('changes the address of a link', () => {
    linkOnTickets(LINKED)
    fill('https://desk.example/')
    fieldKey({ key: 'Enter' })
    expect(markdown()).toBe(NOTE.replace('tickets', '[tickets](https://desk.example/)'))
    holdsNoMarkup()
  })

  it.each([
    ['a script', 'javascript:void0'],
    ['the https of the field before a second scheme', `https://${GUIDE}`],
    ['a text that fills the field, which may have been cut', `${GUIDE}/${'a'.repeat(2_400)}`],
  ])('keeps the row and the typed text, says why and changes no letter for %s', (_name, text) => {
    linkOnTickets()
    fill(text)
    fieldKey({ key: 'Enter' })
    expect(said()).toEqual([ADDRESS_NOT_TAKEN])
    expect(row()!.nextElementSibling?.getAttribute('role')).toBe('status')
    expect(field().value).toBe(text)
    expect(markdown()).toBe(NOTE)
    holdsNoMarkup()
  })

  it('is no step at Enter on the address that the words wear already', () => {
    shows(LINKED)
    select(0, 5)
    carried('paste', { 'text/plain': 's' })
    const typed = markdown()
    select(0, 14)
    press('Link')
    fieldKey({ key: 'Enter' })
    expect(row()).toBeNull()
    expect(markdown()).toBe(typed)
    // One step back takes the letter: the row left no step of its own.
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe(LINKED)
  })

  it('is taken back whole by one step of Undo, with the words selected, and laid again by one step ahead', () => {
    linkOnTickets()
    fill(GUIDE)
    fieldKey({ key: 'Enter' })
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe(NOTE)
    expect(selection().toString()).toBe('tickets')
    key({ key: 'z', ctrlKey: true, shiftKey: true })
    expect(markdown()).toBe(LINKED)
    holdsNoMarkup()
  })
})
