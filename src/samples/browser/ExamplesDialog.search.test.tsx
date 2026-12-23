// @vitest-environment jsdom
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { card, cards, dialog, dialogOnAPage, doc, focused, inFront, open, press, show, shown, tabs } from './ExamplesDialog.testkit'
import { findExamples, SEARCH_EXAMPLES } from './search'

/** The search of the examples browser, on the kit's page. The tabs and the cards have a file of their own. */

// The search itself, counted: one row reads that the dialog asks nothing of it until a letter is typed.
vi.mock('./search', async (original) => {
  const search = await original<typeof import('./search')>()
  return { ...search, findExamples: vi.fn(search.findExamples) }
})

/** The search's field, and what stands in the place of the strip while it holds a word. */
const field = () => document.querySelector<HTMLInputElement>('.ex-search input')
const found = () => document.querySelector('.ex-found')?.textContent ?? null
const facts = (id: string) => card(id).querySelector('.ex-card__meta')?.textContent
const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!

/** Typing as a browser does it: each letter is a key where the keyboard is, and a key that nothing took is laid in the field under the keyboard. */
function type(text: string): void {
  for (const key of text) {
    const at = document.activeElement
    let left = true
    act(() => {
      left = at?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) ?? true
    })
    if (!left || !(at instanceof HTMLInputElement)) continue
    act(() => {
      setValue.call(at, at.value + key)
      at.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
}

dialogOnAPage()

describe('the search of the examples dialog', () => {
  it('is one field, “Search examples”, above the strip of tabs; the first card keeps the keyboard as the dialog opens', () => {
    open()
    expect([field()?.placeholder, field()?.getAttribute('aria-label')]).toEqual([SEARCH_EXAMPLES, SEARCH_EXAMPLES])
    expect(field()!.compareDocumentPosition(tabs()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(focused()).toBe('agent-platform-2027')
    expect(found()).toBeNull()
  })

  it('takes a letter typed on a card: the keyboard goes to the field, the strip gives way to how many examples match, and the cards that are found stand under it, each with its kind first', () => {
    open()
    type('phases')
    expect(field()?.value).toBe('phases')
    expect(document.activeElement).toBe(field())
    expect(tabs()).toEqual([])
    expect(found()).toBe('9 examples match')
    expect(shown()).toEqual(['ticket-in-three-phases', 'abstract-factory', 'release-in-steps', 'one-server-to-two-regions', 'stations-on-the-network', 'failed-run', 'abstract-one-station', 'threats-and-fixes', 'threats-in-layers'])
    expect(facts('ticket-in-three-phases')).toMatch(/^AI factories\. 3 phases, /)
    expect(facts('abstract-factory')).toMatch(/^Factory specs\. 4 phases, /)
  })

  it('takes a letter or a digit from anywhere in the dialog: a tab of the strip, the button that closes it', () => {
    open()
    act(() => inFront().focus())
    type('2')
    expect([field()?.value, document.activeElement]).toEqual(['2', field()])
    press('Escape')
    act(() => dialog()!.querySelector<HTMLButtonElement>('.k-dialog__head button')!.focus())
    type('r')
    expect([field()?.value, document.activeElement]).toEqual(['r', field()])
  })

  it('leaves a letter alone that is typed with Ctrl, Cmd or Alt held', () => {
    open()
    for (const held of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      act(() => {
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true, cancelable: true, ...held }))
      })
    }
    expect(field()?.value).toBe('')
    expect(focused()).toBe('agent-platform-2027')
  })

  it('says “1 example matches” for one; where nothing is found it says what was typed and three words to try, and shows no card', () => {
    open()
    type('blank')
    expect([found(), shown()]).toEqual(['1 example matches', ['blank']])
    press('Escape')
    type('xyz')
    expect(found()).toBe('No example matches "xyz". Try "aws", "phases" or "review".')
    expect(cards()).toEqual([])
  })

  it('finds the threats to a rider’s app first by “security”, a word of its sentence, before the same drawing in layers, the trust levels on storeys, the attack tree, the data flows, the ride request, the stolen access key, the ransomware, the data that leaves through a staff account, the six threats with their responses and the six examples that hold a shape of that name; the three, the attack tree, the data flows, the ride request, the data that leaves through a staff account and the six threats with their responses by “threat”, a word of three names and of six sentences, and by “boundary” the data flows and the ride request, a word of their sentences, before the three, a word of the names of their zones', () => {
    open()
    type('security')
    expect([found(), shown()[0]]).toEqual(['16 examples match', 'threats-and-fixes'])
    const three = ['threats-and-fixes', 'threats-in-layers', 'threats-by-trust']
    for (const [word, finds] of [['threat', [...three, 'attack-tree', 'data-flows', 'ride-request', 'data-leaves-through-a-staff-account', 'six-threats-and-responses']], ['boundary', ['data-flows', 'ride-request', ...three]]] as const) {
      press('Escape')
      type(word)
      expect([word, found(), shown()]).toEqual([word, `${finds.length} examples match`, finds])
    }
  })

  it('opens the first card found by Enter in the field', () => {
    open()
    type('phases')
    press('Enter')
    expect(dialog()).toBeNull()
    expect(doc().name).toBe('Ticket to pull request in three phases')
  })

  it('goes from the field to the first card by Down: the first found while it holds a word, the first of the tab in front while it is empty', () => {
    open()
    type('phases')
    press('ArrowDown')
    expect(focused()).toBe('ticket-in-three-phases')
    press('Escape')
    expect(document.activeElement).toBe(field())
    press('ArrowDown')
    expect(focused()).toBe('agent-platform-2027')
  })

  it('clears the field by Esc while it holds a word, from the field and from a found card: the tabs are back as they were, the keyboard in the field; Esc in the empty field closes the dialog', () => {
    open()
    show('Process')
    const process = shown()
    type('phases')
    press('Escape')
    expect(dialog()).not.toBeNull()
    expect([field()?.value, found(), inFront().textContent, shown()]).toEqual(['', null, 'Process', process])
    expect(document.activeElement).toBe(field())

    type('phases')
    press('ArrowDown')
    press('Escape')
    expect(dialog()).not.toBeNull()
    expect([field()?.value, found(), inFront().textContent, shown()]).toEqual(['', null, 'Process', process])
    expect(document.activeElement).toBe(field())

    press('Escape')
    expect(dialog()).toBeNull()
  })

  it('says “Clear” for Esc in its foot while the field holds a word, with no word of the tabs that are not there, and “Close” again once it is empty', () => {
    open()
    type('aws')
    const legend = () => document.querySelector('.ex-keys')!.textContent
    expect(legend()).toMatch(/Move.*Open.*Clear/)
    expect(legend()).not.toMatch(/The tabs|Close/)
    press('Escape')
    expect(legend()).toMatch(/Move.*Open.*The tabs.*Close/)
  })

  it('names one key in its foot where nothing is found, Esc with “Clear”: no card is there to move to or to open', () => {
    open()
    type('xyz')
    const legend = () => document.querySelector('.ex-keys')!
    expect(legend().querySelectorAll('.ex-keys__item')).toHaveLength(1)
    expect(legend().textContent).toMatch(/^Esc\s*Clear$/)
    press('Escape')
    type('aws')
    expect(legend().textContent).toMatch(/Move.*Open.*Clear/)
  })

  it('shows nothing under the sentence where nothing is found: the sentence is the last thing in the dialog’s body, and its sheet draws no rule under the last thing', () => {
    open()
    type('aws')
    const sentence = () => document.querySelector('.ex-found')!
    expect(sentence().nextElementSibling?.classList.contains('ex-cards')).toBe(true)
    press('Escape')
    type('xyz')
    expect(sentence().nextElementSibling).toBeNull()
  })

  it('has no field while Patterns is in front, and takes no letter and no digit typed there', () => {
    open()
    show('Patterns')
    expect(field()).toBeNull()
    type('a2')
    expect([field(), found(), inFront().textContent]).toEqual([null, null, 'Patterns'])
  })

  it('forgets what was typed when the dialog closes: it opens on its tabs', () => {
    open()
    type('phases')
    act(() => useUI.getState().openDialog(null))
    open()
    expect([field()?.value, found()]).toEqual(['', null])
    expect(inFront().textContent).toBe('Start here')
  })

  it('asks nothing of the search as the dialog opens and as its tabs change: the first typed letter does', () => {
    vi.mocked(findExamples).mockClear()
    open()
    show('AI factories')
    expect(findExamples).not.toHaveBeenCalled()
    type('p')
    expect(findExamples).toHaveBeenCalledWith('p')
  })
})
