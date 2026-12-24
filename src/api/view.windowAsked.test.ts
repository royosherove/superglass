import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { goesToOnePage, HELD_WHILE_PRESENTING, LONGEST_TUTORIAL_ID, OPEN_STANDS_ALONE, resolveUiActions, SETTINGS_PLACES, TO_ONE_PAGE, UI_ACTION_TYPES, UiActionError, WINDOW_WORDS } from './view'

/*
 * The action that puts a window of the app on the page of a person: it names the window by one word of a closed
 * list, and beside Settings a place, beside the tutorials the id of one. Whether that tutorial is in the list
 * is the page's to say: the page knows its list.
 */

const doc = createDocument('Bakery orders')
const read = (...actions: unknown[]) => resolveUiActions(doc, actions)
const refusal = (...actions: unknown[]): string => {
  try {
    read(...actions)
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}
/** Text made from code points: a row never holds a mark that is not seen. */
const mark = (...points: number[]): string => String.fromCodePoint(...points)

const ONE_OF = '"what" must be one of "shortcuts", "tutorials", "settings", "roadmap", "factoryFolders", "explanationPicture", not '

describe('the action that opens a window of the app', () => {
  it('stands right after "openDrawing" in the list of actions, goes to one page and is held back while a person presents', () => {
    expect(UI_ACTION_TYPES.slice(UI_ACTION_TYPES.indexOf('openDrawing'), UI_ACTION_TYPES.indexOf('openDrawing') + 2)).toEqual(['openDrawing', 'open'])
    expect(UI_ACTION_TYPES).toHaveLength(15)
    expect(TO_ONE_PAGE).toContain('open')
    expect(goesToOnePage({ type: 'open', what: 'shortcuts' })).toBe(true)
    expect(HELD_WHILE_PRESENTING).toContain('open')
  })

  it('has six windows and ten places of Settings', () => {
    expect(WINDOW_WORDS).toEqual(['shortcuts', 'tutorials', 'settings', 'roadmap', 'factoryFolders', 'explanationPicture'])
    expect(SETTINGS_PLACES).toEqual(['general', 'look', 'agent', 'packs', 'zoneWalls', 'cardStay', 'connections', 'textSize', 'hearing', 'voice'])
  })

  it.each(WINDOW_WORDS)('takes the word "%s" and hands it on as it is', (what) => {
    expect(read({ type: 'open', what })).toEqual([{ type: 'open', what }])
  })

  it.each(SETTINGS_PLACES)('takes the place "%s" of Settings', (at) => {
    expect(read({ type: 'open', what: 'settings', at })).toEqual([{ type: 'open', what: 'settings', at }])
  })

  it('takes the id of a tutorial beside the tutorials, letters alone and no longer than the bound', () => {
    expect(read({ type: 'open', what: 'tutorials', at: 'kneadingDough' })).toEqual([{ type: 'open', what: 'tutorials', at: 'kneadingDough' }])
    expect(read({ type: 'open', what: 'tutorials', at: 'k'.repeat(LONGEST_TUTORIAL_ID) })).toHaveLength(1)
    const said = '"at" must be the id of a tutorial (letters alone, 80 at the most), not '
    for (const at of ['', 'k'.repeat(LONGEST_TUTORIAL_ID + 1), 'oven 2', 'oven-two', `oven${mark(10)}two`, `${mark(0x202e)}oven`, '__proto__', 7, ['oven'], null]) {
      expect(refusal({ type: 'open', what: 'tutorials', at })).toContain(said)
    }
  })

  it('refuses a place that Settings does not have', () => {
    const said = '"at" must be a place of Settings: "general", "look", "agent", "packs", "zoneWalls", "cardStay", "connections", "textSize", "hearing", "voice", not '
    for (const at of ['', 'Packs', 'pointer', 'constructor', '__proto__', 3, ['packs'], null]) {
      expect(refusal({ type: 'open', what: 'settings', at })).toContain(said)
    }
  })

  it.each(WINDOW_WORDS.filter((what) => what !== 'settings' && what !== 'tutorials'))('refuses "at" beside the window "%s", which takes none', (what) => {
    expect(refusal({ type: 'open', what, at: 'packs' })).toBe(`actions[0] (open): "at" goes with "settings" and "tutorials" alone: leave it out beside "${what}".`)
  })

  it('refuses whatever is no word of the list in one sentence that names the six', () => {
    const eightyOne = 'w'.repeat(81)
    for (const what of [4, ['settings'], '', 'SHORTCUTS', 'Settings', eightyOne, `short${mark(10)}cuts`, '__proto__', 'constructor', 'toString', 'file.export', undefined, null, { export: true }]) {
      expect(refusal({ type: 'open', what })).toContain(ONE_OF)
    }
    expect(refusal({ type: 'open', what: 'examples' })).toBe(`actions[0] (open): ${ONE_OF}"examples".`)
  })

  it.each(['export', 'document', 'case'])('has no word for "%s", a window in which Enter alone saves a file', (what) => {
    expect(refusal({ type: 'open', what })).toBe(`actions[0] (open): ${ONE_OF}"${what}".`)
  })

  it('refuses a field that it does not have, "evenPresenting" too', () => {
    expect(refusal({ type: 'open', what: 'settings', format: 'png' })).toBe('actions[0] (open): unknown field "format". Fields here: "what", "at".')
    expect(refusal({ type: 'open', what: 'settings', evenPresenting: true })).toBe('actions[0] (open): unknown field "evenPresenting". Fields here: "what", "at".')
  })

  it('stands alone in its list: beside any other action, before it or behind it, the list is refused whole in one sentence', () => {
    const alone = (index: number): string => `actions[${index}] (open): ${OPEN_STANDS_ALONE}`
    expect(OPEN_STANDS_ALONE).toBe('the window takes the keyboard of the person, at once or not at all: send "open" alone, as the one action of its list.')
    expect(OPEN_STANDS_ALONE.length).toBeLessThanOrEqual(120)
    expect(refusal({ type: 'view', fit: 'all' }, { type: 'open', what: 'shortcuts' })).toBe(alone(1))
    expect(refusal({ type: 'showAll' }, { type: 'open', what: 'settings', at: 'packs' })).toBe(alone(1))
    expect(refusal({ type: 'open', what: 'shortcuts' }, { type: 'toast', message: 'Two loaves left' })).toBe(alone(0))
    expect(refusal({ type: 'toast', message: 'Two loaves left' }, { type: 'open', what: 'tutorials' })).toBe(alone(1))
    expect(refusal({ type: 'open', what: 'shortcuts' }, { type: 'open', what: 'settings' })).toBe(alone(0))
    expect(refusal(...Array.from({ length: 50 }, () => ({ type: 'open', what: 'shortcuts' })))).toBe(alone(0))
    expect(read({ type: 'open', what: 'shortcuts' })).toEqual([{ type: 'open', what: 'shortcuts' }])
  })
})

describe('what stood before the action that opens a window', () => {
  it('reads a message to the letter, by the last case of the resolver', () => {
    expect(read({ type: 'toast', message: '  Two   loaves\nleft ', tone: 'success' })).toEqual([{ type: 'toast', message: 'Two loaves left', tone: 'success' }])
    expect(refusal({ type: 'toast', message: 'Two loaves', what: 'settings' })).toBe('actions[0] (toast): unknown field "what". Fields here: "message", "tone".')
    expect(refusal({ type: 'toast' })).toBe('actions[0] (toast): "message" must be a short text, not nothing.')
  })

  it('keeps a list that ends with "openDrawing" as it was', () => {
    expect(read({ type: 'showAll' }, { type: 'openDrawing', drawing: 'bakery-night' })).toEqual([{ type: 'showAll' }, { type: 'openDrawing', drawing: 'bakery-night' }])
    expect(goesToOnePage({ type: 'openDrawing', drawing: 'bakery-night' })).toBe(true)
    expect(goesToOnePage({ type: 'openDiagram', shape: 'n1' })).toBe(false)
  })
})
