// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { explanationOf, shownBy } from '../../model/explanation'
import { blocksOfMarks } from '../../model/explanationMarks'
import { PNG } from '../../model/testing/pictures'
import type { ArchDocument, Explanation } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ExplainDialog } from './ExplainDialog'
import { NOT_AS_MARKS } from './words'

/*
 * The dialog of "Add an explanation…" in a DOM without layout: what it writes and for which items, the two
 * buttons where an explanation is shared, the question before words are lost, and the words typed before its
 * body has come. How it looks is seen in the running app.
 */

const WORDS_AS_MARKS = 'Writes the change.'
const WORDS: Explanation = { id: 'x_1', blocks: [{ block: 'text', runs: [{ text: WORDS_AS_MARKS }] }] }

function drawing(): ArchDocument {
  const doc = createDocument()
  for (const id of ['a', 'b', 'c']) doc.nodes[id] = createNode({ layerId: doc.layers[0].id, id })
  return doc
}

let root: Root
let host: HTMLElement
const doc = () => useDoc.getState().doc
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const field = () => dialog()!.querySelector('textarea')!
const buttons = () => [...dialog()!.querySelectorAll('button')].map((button) => button.textContent?.trim() ?? '')
const button = (words: string) => [...dialog()!.querySelectorAll('button')].find((one) => one.textContent?.trim().startsWith(words))!
const key = (target: EventTarget, init: KeyboardEventInit) => act(() => void target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })))
/** The body has come: its chunk is asked for by `import()`. */
const bodyHere = () =>
  act(async () => {
    await import('./ExplainBody')
    await Promise.resolve()
  })
/** Types into the field as a person does: the browser's own setter, then the event React listens for. */
function type(value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
  act(() => {
    setter.call(field(), value)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function open(nodeIds: string[]): Promise<void> {
  act(() => {
    useUI.getState().select({ nodeIds })
    useUI.getState().openDialog('explain')
  })
  await bodyHere()
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().setDocument(drawing())
  useUI.setState({ dialog: null, selection: { nodeIds: [], edgeIds: [] } })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ExplainDialog />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('before the body of the dialog has come', () => {
  // FIRST in this file: nothing has asked for the body yet, so this opening shows what stands in for it.
  it('keeps what is typed meanwhile: it stands in the field, and the keyboard goes on after it', async () => {
    act(() => {
      useUI.getState().select({ nodeIds: ['a'] })
      useUI.getState().openDialog('explain')
    })
    expect(dialog()).toBeNull()
    for (const typed of ['W', 'r']) key(window, { key: typed })
    await bodyHere()
    expect(field().value).toBe('Wr')
    expect(document.activeElement).toBe(field())
    expect([field().selectionStart, field().selectionEnd]).toEqual([2, 2])
  })
})

describe('the dialog of "Add an explanation…"', () => {
  it('once its body has come, an opening has the keyboard in the field at once, after the words that are there', async () => {
    useDoc.getState().explain(['a'], [], WORDS)
    await open(['a'])
    act(() => useUI.getState().openDialog(null))
    act(() => useUI.getState().openDialog('explain'))
    expect(document.activeElement).toBe(field())
    expect([field().selectionStart, field().selectionEnd]).toEqual([WORDS_AS_MARKS.length, WORDS_AS_MARKS.length])
  })

  it('says before "Done" that an explanation holds what no mark says; never of words a person typed', async () => {
    useDoc.getState().explain(['a'], [], { id: 'x_2', blocks: [{ block: 'text', runs: [{ text: 'Use *args* here.' }] }] })
    useDoc.getState().explain(['b'], [], { id: 'x_3', blocks: blocksOfMarks('**Never *ever* merges** without [a **review**](https://wiki.example.com/).').blocks })
    await open(['a'])
    expect(dialog()?.textContent).toContain(NOT_AS_MARKS)
    act(() => useUI.getState().openDialog(null))
    await open(['b'])
    expect(field().value).toBe('**Never *ever* merges** without [a **review**](https://wiki.example.com/).')
    expect(dialog()?.textContent).not.toContain(NOT_AS_MARKS)
  })

  it('draws the look as the room sees it at the switch: a caption’s sizes for a stage 720 px high, the mark its sheet sizes the words by; and back', async () => {
    await open(['a'])
    type('Writes the change.')
    const look = () => dialog()!.querySelector<HTMLElement>('[data-testid="explain-look"]')!
    const room = () => dialog()!.querySelector<HTMLInputElement>('input[role="switch"]')!
    expect(room().closest('label')?.textContent).toBe('As the room sees it')
    expect(look().hasAttribute('data-audience')).toBe(false)
    expect(look().classList.contains('whatis-face')).toBe(true)

    act(() => room().click())

    expect(look().hasAttribute('data-audience')).toBe(true)
    expect(look().style.getPropertyValue('--whatis-name')).toBe('20px')
    expect(look().style.getPropertyValue('--whatis-sentence')).toBe('16px')
    expect(look().querySelector('.whatis__words .explain-cut')?.textContent).toBe('Writes the change.')

    act(() => room().click())

    expect(look().hasAttribute('data-audience')).toBe(false)
    expect(look().style.getPropertyValue('--whatis-name')).toBe('')
  })

  it('writes one explanation for the selected shapes with Mod+Enter, in one undo step, and closes', async () => {
    await open(['a', 'b'])
    expect(dialog()?.textContent).toContain('Explain 2 shapes')
    expect(document.activeElement).toBe(field())
    type('Writes the change. **Never** merges.\n- reads the ticket')
    expect(dialog()!.querySelector('[data-testid="explain-look"] strong')?.textContent).toBe('Never')
    const steps = useDoc.getState().past.length
    key(field(), { key: 'Enter', ctrlKey: true })
    expect(dialog()).toBeNull()
    const all = Object.values(doc().explanations ?? {})
    expect(all).toHaveLength(1)
    expect(all[0].blocks.map((block) => block.block)).toEqual(['text', 'list'])
    expect(shownBy(doc(), all[0].id).map((item) => item.id)).toEqual(['a', 'b'])
    expect(useDoc.getState().past).toHaveLength(steps + 1)
  })

  it('opens on the words the selection shows; an emptied field takes the explanation off', async () => {
    useDoc.getState().explain(['a'], [], WORDS)
    await open(['a'])
    expect(field().value).toBe('Writes the change.')
    expect(buttons()).toContain('DoneCtrlEnter')
    type('')
    act(() => button('Done').click())
    expect(doc().explanations).toBeUndefined()
    expect(doc().nodes.a.explainedBy).toBeUndefined()
  })

  it('where other items show the explanation: two buttons, Mod+Enter writes nothing and goes to the first', async () => {
    useDoc.getState().explain(['a', 'b', 'c'], [], WORDS)
    await open(['a'])
    expect(dialog()?.textContent).toContain('2 other items show this explanation.')
    expect(buttons().filter((words) => words.startsWith('Change it'))).toEqual(['Change it for all 3', 'Change it for this one'])
    expect(button('Change it for all 3').className).toBe(button('Change it for this one').className)
    type('Writes the change. Never merges.')
    key(field(), { key: 'Enter', ctrlKey: true })
    expect(dialog()).not.toBeNull()
    expect(document.activeElement).toBe(button('Change it for all 3'))
    expect(explanationOf(doc(), 'x_1')).toEqual(WORDS)
    act(() => button('Change it for this one').click())
    expect(dialog()).toBeNull()
    expect(explanationOf(doc(), 'x_1')).toEqual(WORDS)
    expect(shownBy(doc(), 'x_1').map((item) => item.id)).toEqual(['b', 'c'])
    expect(doc().nodes.a.explainedBy).not.toBe('x_1')
    expect(Object.keys(doc().explanations ?? {})).toHaveLength(2)
  })

  it('"Change it for all" changes the one explanation for every item that shows it', async () => {
    useDoc.getState().explain(['a', 'b', 'c'], [], WORDS)
    await open(['a', 'b'])
    expect(buttons().filter((words) => words.startsWith('Change it'))).toEqual(['Change it for all 3', 'Change it for these 2'])
    type('Reads it.')
    act(() => button('Change it for all 3').click())
    expect(Object.keys(doc().explanations ?? {})).toEqual(['x_1'])
    expect(explanationOf(doc(), 'x_1')?.blocks).toEqual([{ block: 'text', runs: [{ text: 'Reads it.' }] }])
  })

  it('says what is replaced where the selected items do not show the same explanation, and takes nothing off with no words', async () => {
    useDoc.getState().explain(['a'], [], WORDS)
    await open(['a', 'b', 'c'])
    expect(dialog()?.textContent).toContain('These 3 items do not show the same explanation. What you write here replaces what 1 of them shows.')
    // A space is no words: the field held no explanation, so there is none of its own to take off.
    type(' ')
    key(field(), { key: 'Enter', ctrlKey: true })
    expect(dialog()).toBeNull()
    expect(doc().nodes.a.explainedBy).toBe('x_1')
  })

  it('asks before words are lost: Esc, then Esc goes back to them, and nothing is written without a word', async () => {
    await open(['a'])
    type('Half a sentence')
    key(field(), { key: 'Escape' })
    expect(buttons()).toEqual(expect.arrayContaining(['Keep writing', 'Close and lose it']))
    expect(dialog()?.textContent).toContain('Close without keeping what you wrote?')
    key(document.activeElement ?? document.body, { key: 'Escape' })
    expect(buttons()).not.toContain('Close and lose it')
    expect(field().value).toBe('Half a sentence')
    key(field(), { key: 'Escape' })
    act(() => button('Close and lose it').click())
    expect(dialog()).toBeNull()
    expect(doc().explanations).toBeUndefined()
  })

  /** The word "two" of "one two three" selected in the field, as a person selects it. */
  async function twoSelected(): Promise<void> {
    await open(['a'])
    type('one two three')
    field().setSelectionRange(4, 7)
  }

  it('lays a button’s marks as the keyboard would, so that the field’s own Ctrl+Z takes them back', async () => {
    // What a browser does for this command: the words in the place of the selection, and the event of a key.
    const typedByTheBrowser = vi.fn((_command: string, _ui: boolean, words: string) => {
      const el = document.activeElement as HTMLTextAreaElement
      el.setRangeText(words, el.selectionStart, el.selectionEnd, 'end')
      el.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    })
    Object.assign(document, { execCommand: typedByTheBrowser })
    try {
      await twoSelected()
      act(() => button('Strong').click())
      expect(typedByTheBrowser.mock.calls).toEqual([['insertText', false, '**two**']])
      expect(field().value).toBe('one **two** three')
      expect(document.activeElement).toBe(field())
      expect(field().value.slice(field().selectionStart, field().selectionEnd)).toBe('two')
      key(field(), { key: 'i', ctrlKey: true })
      expect(typedByTheBrowser.mock.calls[1]).toEqual(['insertText', false, '*two*'])
      expect(field().value).toBe('one ***two*** three')
    } finally {
      Reflect.deleteProperty(document, 'execCommand')
    }
  })

  it('lays a button’s marks all the same where the browser has no such command', async () => {
    await twoSelected()
    act(() => button('Heading').click())
    expect(field().value).toBe('one \n# two three')
    expect(document.activeElement).toBe(field())
    expect(field().value.slice(field().selectionStart, field().selectionEnd)).toBe('two')
  })

  it('says, in the reader’s sentence, what it left out', async () => {
    await open(['a'])
    type('W'.repeat(4_100))
    expect(dialog()?.textContent).toContain('An explanation has 4,000 characters at most: the rest was left out.')
  })
})

describe('where another wrote here while the dialog was open', () => {
  const THEIRS: Explanation = { id: 'x_2', blocks: [{ block: 'text', runs: [{ text: 'The door wrote this.' }] }] }
  const MINE = 'Writes the change. Mine.'
  const MINE_KEPT = [{ block: 'text', runs: [{ text: MINE }] }]
  const CHANGED = 'A change was made here while you were writing, so nothing was written. Only one can stay: yours, or what is there now.'
  const AGAIN = 'A change was made here again, so nothing was written. Only one can stay: yours, or what is there now.'
  /** What an operation does under the open dialog: an explanation under an id of its own, or none, on these shapes. */
  const theDoorWrites = (nodeIds: string[], what: Explanation | null) => act(() => useDoc.getState().explain(nodeIds, [], what))
  const alerts = () => [...dialog()!.querySelectorAll('[role="alert"]')].map((one) => one.textContent)
  const thereNow = () => dialog()!.querySelector('[data-testid="explain-there"]')?.textContent
  const choices = () => buttons().filter((words) => /^(Keep|Done|Change it)/.test(words))
  const steps = () => useDoc.getState().past.length
  const shownOn = (id: string) => explanationOf(doc(), doc().nodes[id].explainedBy)

  /** The dialog open on "a", which shows WORDS; the person has typed, and then the door has written. Answers the undo steps so far. */
  async function typedThenWritten(what: Explanation | null = THEIRS): Promise<number> {
    useDoc.getState().explain(['a'], [], WORDS)
    await open(['a'])
    type(MINE)
    theDoorWrites(['a'], what)
    return steps()
  }

  it('Done writes nothing where other words were written: the dialog stays and says so, the field is the person’s alone, and what is there now stands beside it', async () => {
    const before = await typedThenWritten()
    expect(alerts()).toEqual([])
    key(field(), { key: 'Enter', ctrlKey: true })
    expect(dialog()).not.toBeNull()
    expect(alerts()).toEqual([CHANGED])
    expect(field().value).toBe(MINE)
    expect(thereNow()).toBe('The door wrote this.')
    expect(dialog()!.querySelector('[data-testid="explain-look"]')?.textContent).toBe(MINE)
    expect(choices()).toEqual(['Keep mine', 'Keep what is there now'])
    expect(button('Keep mine').className).toBe(button('Keep what is there now').className)
    expect(document.activeElement).toBe(button('Keep mine'))
    expect(shownOn('a')).toEqual(THEIRS)
    expect(steps()).toBe(before)
  })

  it('"Keep mine" writes the person’s words for the selected item under a new id, in one undo step that brings back what stood', async () => {
    const before = await typedThenWritten()
    act(() => button('Done').click())
    act(() => button('Keep mine').click())
    expect(dialog()).toBeNull()
    expect(shownOn('a')?.blocks).toEqual(MINE_KEPT)
    expect(['x_1', 'x_2']).not.toContain(shownOn('a')?.id)
    expect(steps()).toBe(before + 1)
    act(() => useDoc.getState().undo())
    expect(shownOn('a')).toEqual(THEIRS)
  })

  it('"Keep what is there now" writes nothing and closes', async () => {
    const before = await typedThenWritten()
    act(() => button('Done').click())
    act(() => button('Keep what is there now').click())
    expect(dialog()).toBeNull()
    expect(shownOn('a')).toEqual(THEIRS)
    expect(steps()).toBe(before)
  })

  it('the same words written anew, under the id the door then names, are asked of in the same way', async () => {
    await typedThenWritten({ ...WORDS, id: 'x_2' })
    key(field(), { key: 'Enter', ctrlKey: true })
    expect(alerts()).toEqual([CHANGED])
    expect(thereNow()).toBe(WORDS_AS_MARKS)
    expect(field().value).toBe(MINE)
  })

  it('taken off meanwhile: it says that no explanation is there, and "Keep mine" writes the person’s', async () => {
    await typedThenWritten(null)
    act(() => button('Done').click())
    expect(alerts()).toEqual([CHANGED])
    expect(thereNow()).toBe('No explanation.')
    act(() => button('Keep mine').click())
    expect(shownOn('a')?.blocks).toEqual(MINE_KEPT)
  })

  it('of three that share it, the selected one written anew: "Change it for all" writes nothing, and "Keep mine for this one" leaves the other two as they were', async () => {
    useDoc.getState().explain(['a', 'b', 'c'], [], WORDS)
    await open(['a'])
    type(MINE)
    theDoorWrites(['a'], THEIRS)
    act(() => button('Change it for all').click())
    expect(alerts()).toEqual([CHANGED])
    expect(explanationOf(doc(), 'x_1')).toEqual(WORDS)
    // The other two still show it: the button says that the person's words are kept for the selected one alone.
    expect(choices()).toEqual(['Keep mine for this one', 'Keep what is there now'])
    act(() => button('Keep mine for this one').click())
    expect(shownOn('a')?.blocks).toEqual(MINE_KEPT)
    expect(shownBy(doc(), 'x_1').map((item) => item.id)).toEqual(['b', 'c'])
    expect(explanationOf(doc(), 'x_1')).toEqual(WORDS)
  })

  it('the number on "Change it for all" is the drawing’s at the press: one of the others written anew is not counted and not changed', async () => {
    useDoc.getState().explain(['a', 'b', 'c'], [], WORDS)
    await open(['a'])
    expect(choices()).toEqual(['Change it for all 3', 'Change it for this one'])
    type(MINE)
    theDoorWrites(['c'], THEIRS)
    expect(choices()).toEqual(['Change it for all 2', 'Change it for this one'])
    expect(dialog()?.textContent).toContain('1 other item shows this explanation.')
    act(() => button('Change it for all 2').click())
    expect(dialog()).toBeNull()
    expect(shownBy(doc(), 'x_1').map((item) => item.id)).toEqual(['a', 'b'])
    expect(explanationOf(doc(), 'x_1')?.blocks).toEqual(MINE_KEPT)
    expect(shownOn('c')).toEqual(THEIRS)
  })

  it('opened on a shape that showed none: words written there meanwhile are not written over unseen', async () => {
    await open(['a'])
    type('Mine.')
    theDoorWrites(['a'], THEIRS)
    key(field(), { key: 'Enter', ctrlKey: true })
    expect(alerts()).toEqual([CHANGED])
    expect(thereNow()).toBe('The door wrote this.')
    expect(shownOn('a')).toEqual(THEIRS)
  })

  it('asks again at the next press: what was written after the dialog said so is shown before a choice is taken', async () => {
    const before = await typedThenWritten()
    act(() => button('Done').click())
    const second: Explanation = { id: 'x_3', blocks: [{ block: 'text', runs: [{ text: 'And once more.' }] }] }
    theDoorWrites(['a'], second)
    act(() => button('Keep what is there now').click())
    expect(alerts()).toEqual([AGAIN])
    expect(thereNow()).toBe('And once more.')
    expect(field().value).toBe(MINE)
    // The door's second write is the one step since.
    expect(steps()).toBe(before + 1)
    act(() => button('Keep mine').click())
    expect(dialog()).toBeNull()
    expect(shownOn('a')?.blocks).toEqual(MINE_KEPT)
  })

  it('at the choice Mod+Enter writes nothing and goes to "Keep mine"; Esc asks before the words are lost, and "Keep writing" comes back to the choice', async () => {
    const before = await typedThenWritten()
    act(() => button('Done').click())
    field().focus()
    key(field(), { key: 'Enter', ctrlKey: true })
    expect(document.activeElement).toBe(button('Keep mine'))
    expect(steps()).toBe(before)
    key(document.activeElement!, { key: 'Escape' })
    expect(buttons()).toEqual(expect.arrayContaining(['Keep writing', 'Close and lose it']))
    act(() => button('Keep writing').click())
    expect(choices()).toEqual(['Keep mine', 'Keep what is there now'])
    expect(field().value).toBe(MINE)
  })

  it('keeps the pictures in hand through the choice: "Keep mine" writes them with the words', async () => {
    const picture = { block: 'picture', src: PNG, alt: 'The gate' } as const
    useDoc.getState().explain(['a'], [], { id: 'x_1', blocks: [picture, ...WORDS.blocks] })
    await open(['a'])
    type(`${field().value} Mine.`)
    theDoorWrites(['a'], THEIRS)
    act(() => button('Done').click())
    expect(alerts()).toEqual([CHANGED])
    act(() => button('Keep mine').click())
    expect(shownOn('a')?.blocks).toEqual([picture, ...MINE_KEPT])
  })

  it('a selected shape that is gone: it says so, and "Keep mine" is greyed where none is left to write on', async () => {
    await typedThenWritten()
    act(() => useDoc.getState().apply((draft) => void delete draft.nodes.a))
    act(() => button('Done').click())
    expect(thereNow()).toBe('It is no longer in the drawing.')
    expect(button('Keep mine').disabled).toBe(true)
    expect(document.activeElement).toBe(button('Keep what is there now'))
    expect(field().value).toBe(MINE)
  })

  it('of three that share it, two selected and one of them written anew: the button says that it keeps the person’s for the selected two alone', async () => {
    useDoc.getState().explain(['a', 'b', 'c'], [], WORDS)
    await open(['a', 'b'])
    type(MINE)
    theDoorWrites(['a'], THEIRS)
    act(() => button('Change it for all').click())
    expect(choices()).toEqual(['Keep mine for these 2', 'Keep what is there now'])
    act(() => button('Keep mine for these 2').click())
    expect([shownOn('a')?.blocks, shownOn('b')?.blocks]).toEqual([MINE_KEPT, MINE_KEPT])
    expect(shownOn('c')).toEqual(WORDS)
  })

  it('"Keep mine" on a field the person emptied, on a shape that showed none: it takes off what another wrote there, in one undo step', async () => {
    await open(['a'])
    type('Mine.')
    theDoorWrites(['a'], THEIRS)
    act(() => button('Done').click())
    type('')
    const before = steps()
    act(() => button('Keep mine').click())
    expect(dialog()).toBeNull()
    expect(shownOn('a')).toBeUndefined()
    expect(steps()).toBe(before + 1)
    act(() => useDoc.getState().undo())
    expect(shownOn('a')).toEqual(THEIRS)
  })

  it('where it was changed again the keyboard stays on the choice the person pressed: a Return there never takes the other choice', async () => {
    await typedThenWritten()
    act(() => button('Done').click())
    theDoorWrites(['a'], { id: 'x_3', blocks: THEIRS.blocks })
    // As a person does who goes to it by Tab and presses Return.
    act(() => {
      button('Keep what is there now').focus()
      button('Keep what is there now').click()
    })
    expect(alerts()).toEqual([AGAIN])
    expect(document.activeElement).toBe(button('Keep what is there now'))
  })

  it('where the selected shape is gone at the next press, the keyboard goes to the one choice that is left', async () => {
    await typedThenWritten()
    act(() => button('Done').click())
    act(() => useDoc.getState().apply((draft) => void delete draft.nodes.a))
    act(() => button('Keep mine').click())
    expect(alerts()).toEqual([AGAIN])
    expect(button('Keep mine').disabled).toBe(true)
    expect(document.activeElement).toBe(button('Keep what is there now'))
  })

  it('the second press of a double press on Done takes no choice: the dialog stays with the person’s words, and a press by itself takes one', async () => {
    const before = await typedThenWritten()
    act(() => button('Done').click())
    // A browser counts the presses of a double press, and its second lands on what stands where Done stood.
    const pressed = (words: string, count: number) => act(() => void button(words).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: count })))
    pressed('Keep what is there now', 2)
    pressed('Keep mine', 2)
    expect(dialog()).not.toBeNull()
    expect(field().value).toBe(MINE)
    expect(shownOn('a')).toEqual(THEIRS)
    expect(steps()).toBe(before)
    pressed('Keep what is there now', 1)
    expect(dialog()).toBeNull()
  })

  it('"Keep what is there now" is described to a screen reader by the label over what is there, never by the words another wrote', async () => {
    await typedThenWritten()
    act(() => button('Done').click())
    const describedBy = button('Keep what is there now').getAttribute('aria-describedby') ?? ''
    expect(document.getElementById(describedBy)?.textContent).toBe('What is there now')
  })
})

describe('the line under the field that names a new link', () => {
  const said = () => [...dialog()!.querySelectorAll('[role="status"]')].map((one) => one.textContent)

  it('names the host of a link in the field’s reading, also where it stands far below what the look shows', async () => {
    await open(['a'])
    type(`${'x'.repeat(3_900)} [the docs](https://evil.example/login)`)
    expect(said()).toEqual(['1 new link: evil.example'])
    type('Plain words.')
    expect(said()).toEqual([])
  })

  it('says nothing of a link the opened explanation had, and names those typed beside it', async () => {
    useDoc.getState().explain(['a'], [], { id: 'x_1', blocks: [{ block: 'text', runs: [{ text: 'See ' }, { text: 'the runbook', link: 'https://example.com/runbook' }] }] })
    await open(['a'])
    expect(said()).toEqual([])
    type(`${field().value} and [more](https://evil.example/a), [this](https://other.example/b)`)
    expect(said()).toEqual(['2 new links: evil.example, other.example'])
  })

  it('of a long host says the end, which says where the link leads', async () => {
    await open(['a'])
    type(`[sign in](https://accounts.google.com.sso.session.${'a'.repeat(60)}.evil.example/login)`)
    expect(said()).toEqual([`1 new link: …${'a'.repeat(27)}.evil.example`])
  })
})

describe('the first opening in a page, after something was selected', () => {
  // LAST in this file: it reads the dialog, its body and the stores anew, as a page that has just loaded has them.
  it('has the keyboard in the field at once: nothing stands in for a body that has come', async () => {
    vi.resetModules()
    const page = { ...(await import('./ExplainDialog')), ...(await import('../../store/uiStore')), ...(await import('../../store/docStore')) }
    page.useDoc.getState().setDocument(drawing())
    const fresh = createRoot(host)
    act(() => fresh.render(<page.ExplainDialog />))
    // Selecting asks for the body; here it has come before the dialog is asked for.
    act(() => page.useUI.getState().select({ nodeIds: ['a'] }))
    await act(async () => {
      await import('./ExplainBody')
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    act(() => page.useUI.getState().openDialog('explain'))
    expect(document.activeElement?.tagName).toBe('TEXTAREA')
    act(() => fresh.unmount())
  })
})
