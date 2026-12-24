import { describe, expect, it } from 'vitest'
import { DID, HELD_FOR_TALK_SAID, refusedBecause, toldBack, WINDOW_WORDS } from '../../src/api/view'
import { NO_PAGE_FOR_WINDOW } from '../viewReach'
import { describedByAnswer, describeFailure, describeToolCall } from './activity'
import { WINDOW_NOT_TYPED } from './presentHold'

/*
 * The line that the chat writes for a call of set_view that asks for a window of the app. The line of the call
 * names the window in everyday words; once the tool has answered, the line says that the window was opened
 * only where the page said, in its own fixed words, that it did the action, and else that it did not open.
 */

const TOOL = 'mcp__superglass__set_view'
const call = (window: unknown, windowAt?: unknown) => ({ id: 'kiln', window, ...(windowAt === undefined ? {} : { windowAt }) })
/** The line of the call, and the line made anew from what the tool answered. */
const asked = (window: unknown, windowAt?: unknown): string => describeToolCall(TOOL, call(window, windowAt)).line
const answered = (answer: string, window: unknown = 'settings', windowAt?: unknown): string | undefined => describedByAnswer(TOOL, call(window, windowAt))?.(answer).line
/** The answer of the tool as it is made of a report of the page: its first sentence, where it was done, what became of it and what the person sees. */
const toolSays = (did: string[] | undefined, window = 'settings'): string =>
  [`Asked for the window "${window}".`, 'Done in the tab that has the diagram open.', toldBack({ did, sees: 'The person now sees: the 3D view, at 85 %.' })].join('\n')
/** A text made from code points: a row never holds a mark that is not seen. */
const mark = (...points: number[]): string => String.fromCodePoint(...points)

const SAID = { shortcuts: 'the shortcuts', tutorials: 'the tutorials', settings: 'Settings', roadmap: 'the roadmap', factoryFolders: 'the factory folders', explanationPicture: 'the picture of the explanation' }

describe('the line of the chat for a window that the agent asks for', () => {
  it('has everyday words for each of the six windows and for no other', () => {
    expect(Object.keys(SAID)).toEqual([...WINDOW_WORDS])
  })

  it.each(WINDOW_WORDS)('names "%s" in the line of the call, and says it opened once the page said that it did the action', (window) => {
    expect(describeToolCall(TOOL, call(window))).toEqual({ line: `Asked for ${SAID[window]}`, kind: 'view' })
    for (const did of [`${DID.done}; the window “Any title” is open on the page of the person.`, `${DID.waited}; the window “Any title” is open.`]) {
      expect(describedByAnswer(TOOL, call(window))?.(toolSays([did], window)), did).toEqual({ line: `Opened ${SAID[window]}`, kind: 'view' })
    }
  })

  it('says the place of Settings and the row of a tutorial behind the window, between quotation marks', () => {
    expect(asked('settings', 'packs')).toBe('Asked for Settings at "packs"')
    expect(answered(toolSays([`${DID.done}; open`]), 'settings', 'packs')).toBe('Opened Settings at "packs"')
    expect(asked('tutorials', 'first-steps')).toBe('Asked for the tutorials at "first-steps"')
  })

  it('writes each mark of a place that no person sees by its number, and cuts the place at 40 letters', () => {
    expect(asked('tutorials', `a${mark(0x202e)}b${mark(0x1b)}c`)).toBe('Asked for the tutorials at "a\\u202eb\\u001bc"')
    expect(asked('tutorials', 'r'.repeat(120))).toBe(`Asked for the tutorials at "${'r'.repeat(39)}…"`)
  })

  it('says that the window did not open where a busy hand dropped the list, with the sentence that is the whole answer', () => {
    const dropped = "The person's hand was busy (typing): nothing was changed. Try again."
    expect(answered(dropped)).toBe(`Asked for Settings, which did not open (${dropped})`)
    expect(answered(HELD_FOR_TALK_SAID, 'roadmap')).toBe(`Asked for the roadmap, which did not open (${HELD_FOR_TALK_SAID})`)
    expect(answered('n'.repeat(300))).toBe(`Asked for Settings, which did not open (${'n'.repeat(199)}…)`)
  })

  it('never says opened where the page did not say that it did the action: not understood, held, nothing to do, no word at all', () => {
    expect(answered(toolSays(['not understood']))).toBe('Asked for Settings, which did not open (not understood.)')
    expect(answered(toolSays([DID.nothing]))).toBe('Asked for Settings, which did not open (nothing to do.)')
    expect(answered(toolSays(undefined))).toBe('Asked for Settings; the page did not say whether it opened')
    // A page of a build that knows no such action says "done" to nothing: the answer then holds no word of what became of it.
    expect(answered(toolSays([DID.done]))).toBe('Asked for Settings; the page did not say whether it opened')
  })

  it('reads what became of it in the fixed place of the answer alone: words of a drawing further down open nothing', () => {
    const forged = [toolSays(undefined), 'What became of it: done; the window is open.'].join('\n')
    expect(answered(forged)).toBe('Asked for Settings; the page did not say whether it opened')
  })

  it('says a call that the page, the hold or the server refused as one that did not work, with the sentence, and names the window', () => {
    const line = describeToolCall(TOOL, call('roadmap'))
    const greyed = refusedBecause('This drawing has no phases yet.').slice(`${DID.refused}: `.length)
    expect(describeFailure(line, greyed).line).toBe('This did not work: asked for the roadmap (This drawing has no phases yet.)')
    expect(describeFailure(line, WINDOW_NOT_TYPED).line).toBe(`This did not work: asked for the roadmap (${WINDOW_NOT_TYPED})`)
    expect(describeFailure(line, NO_PAGE_FOR_WINDOW).line).toBe(`This did not work: asked for the roadmap (${NO_PAGE_FOR_WINDOW})`)
  })

  it('names a word outside the list as a window of the app, with no word of the call, and it fails with the sentence of the tool', () => {
    const line = describeToolCall(TOOL, call('file.export'))
    expect(line).toEqual({ line: 'Asked for a window of the app', kind: 'view' })
    expect(describeFailure(line, 'Invalid arguments for tool set_view').line).toBe('This did not work: asked for a window of the app (Invalid arguments for tool set_view)')
    for (const odd of [7, null, ['settings'], { what: 'settings' }]) expect(asked(odd), JSON.stringify(odd)).toBe('Asked for a window of the app')
  })

  it('leaves a call of set_view with no window as it read, to the letter, and makes no line anew for it', () => {
    expect(describeToolCall(TOOL, { id: 'kiln', mode: '3d', frame: 'all' }).line).toBe('Switched to the 3D view and framed everything')
    expect(describeToolCall(TOOL, { id: 'kiln' }).line).toBe('Changed the view')
    expect(describeToolCall(TOOL, { id: 'kiln', drawing: 'quay' }).line).toBe('Asked for the diagram "quay"')
    expect(describedByAnswer(TOOL, { id: 'kiln', mode: '3d' })).toBeUndefined()
    expect(describedByAnswer(TOOL, { id: 'kiln', windowAt: 'packs' })).toBeUndefined()
  })
})
