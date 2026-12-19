// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AgentApiError, agentApi } from '../../remote/agent'
import type { AgentStyleGuide } from '../../remote/agent'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { AGENT_STYLE_PART_ID, AGENT_STYLE_TITLE, PUT_BACK_OWN } from './agentStyleWords'
import { chooseGesture, resetGestures } from './choices'
import { forgetAskedPart, openSettingsAt } from './openAt'
import { SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'
import { RESET } from './words'

/**
 * The part "Agent's style guide" as Settings draws it: where it stands, behind its heading, its field of
 * several lines with the text the server holds, that a change is kept when the field is left, when the heading
 * closes over it and when the dialog closes, its own way back to the app's text, and that the dialog's reset
 * leaves a person's text alone.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const FILE = '/home/someone/Arch3D/agent-style.md'
const OWN: AgentStyleGuide = { text: 'Keep the drawing readable.', own: true, most: 4000, file: FILE }
const MINE: AgentStyleGuide = { text: 'Blue for every store.', own: false, most: 4000, file: FILE }

let page: { host: HTMLDivElement; root: Root }
/** What the server holds, as the stand-in for it answers. */
let server: AgentStyleGuide
let asked: ReturnType<typeof vi.spyOn>
let set: ReturnType<typeof vi.spyOn>

const part = () => document.querySelector<HTMLElement>(`section[aria-label="${AGENT_STYLE_TITLE}"]`)!
const field = () => part().querySelector<HTMLTextAreaElement>('textarea')!
/** The heading's line: the button that opens and closes the rows behind it. */
const line = () => part().querySelector<HTMLButtonElement>('.settings-fold__line')!
/** The rows behind the heading: the field and all that the part says of it. */
const rows = () => part().querySelector<HTMLElement>('.settings-fold__rows')!
const press = (): void => act(() => line().click())
/** Whether the rows show, as the heading's line says it and as the page has it. */
const open = () => [line().getAttribute('aria-expanded'), rows().hidden]
const said = () => [...part().querySelectorAll('p')].map((p) => p.textContent)
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
const greyed = (name: string) => button(name).getAttribute('aria-disabled') === 'true'
/** Lets the stand-in's answers arrive. */
const settle = (): Promise<void> => act(async () => void (await Promise.resolve()))
/** Shows a tab by a press on its word. */
const show = (name: string): void => act(() => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === name)!.click())
/** Draws the dialog and shows the tab that the part stands on. */
const draw = async (): Promise<void> => {
  act(() => page.root.render(<SettingsDialog />))
  show('Agent')
  await settle()
}
/** Draws the dialog on the part's tab and opens the part's heading, as a person does before they work in the field. */
const drawOpen = async (): Promise<void> => {
  await draw()
  press()
}
const type = (text: string): void =>
  act(() => {
    field().focus()
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field(), text)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
const leave = async (): Promise<void> => {
  act(() => field().blur())
  await settle()
}
/** Settings closed and opened again, on the tab of the part: the part is drawn anew and reads the server. */
const closeAndOpen = async (): Promise<void> => {
  act(() => useUI.getState().openDialog(null))
  await settle()
  act(() => useUI.getState().openDialog('settings'))
  await draw()
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas for the pictures of the other parts.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  server = OWN
  asked = vi.spyOn(agentApi, 'style').mockImplementation(async () => server)
  set = vi.spyOn(agentApi, 'setStyle').mockImplementation(async (text) => (server = text === null ? OWN : { ...MINE, text }))
  act(() => resetGestures())
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "Agent\'s style guide" of Settings', () => {
  it('stands last, under its heading and the one sentence "What the agent in the chat is told about drawing."', async () => {
    await draw()
    expect(SETTINGS_PARTS.at(-1)?.title).toBe(AGENT_STYLE_TITLE)
    expect(part().querySelector('h3')?.textContent).toBe(AGENT_STYLE_TITLE)
    expect(said()[0]).toBe('What the agent in the chat is told about drawing.')
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('stands behind its heading: closed as Settings opens, the heading is the button that opens its rows, and the field is in the page behind it with the text the server holds', async () => {
    server = MINE
    await draw()
    expect(line().type).toBe('button')
    expect(open()).toEqual(['false', true])
    expect(rows().contains(field())).toBe(true)
    expect(field().value).toBe(MINE.text)
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('the closed heading says its own words and nothing of a person\'s text: no word and no attribute outside the rows holds it', async () => {
    server = MINE
    await draw()
    const inSight = part().cloneNode(true) as HTMLElement
    inSight.querySelector('.settings-fold__rows')!.remove()
    expect(inSight.textContent).toBe(AGENT_STYLE_TITLE)
    expect(inSight.outerHTML).not.toContain(MINE.text)
  })

  it('a press on the heading shows the rows and the next hides them: the field stays in the page with what was typed', async () => {
    await drawOpen()
    expect(open()).toEqual(['true', false])
    type('Typed, and the heading pressed.')
    press()
    expect(open()).toEqual(['false', true])
    expect(rows().contains(field())).toBe(true)
    expect(field().value).toBe('Typed, and the heading pressed.')
  })

  it('the heading closed over a typed change keeps it as leaving the field does: the whole text goes to the server, once, and the keyboard is on the heading', async () => {
    await drawOpen()
    type('Green for every store.')
    expect(set).not.toHaveBeenCalled()
    press()
    await settle()
    expect(set.mock.calls).toEqual([['Green for every store.']])
    expect(document.activeElement).toBe(line())
    expect(field().value).toBe('Green for every store.')
  })

  it('a text typed, the heading closed, Settings closed and opened again: the text stands behind the closed heading', async () => {
    await drawOpen()
    type('Green for every store.')
    press()
    await settle()
    await closeAndOpen()
    expect(open()).toEqual(['false', true])
    expect(field().value).toBe('Green for every store.')
    expect(set.mock.calls).toEqual([['Green for every store.']])
  })

  it('Settings closed before the server has answered the heading\'s keep asks again for the same text, and it stands when Settings opens', async () => {
    await drawOpen()
    type('Green for every store.')
    press()
    act(() => useUI.getState().openDialog(null))
    await settle()
    act(() => useUI.getState().openDialog('settings'))
    await draw()
    expect(new Set(set.mock.calls.flat())).toEqual(new Set(['Green for every store.']))
    expect(field().value).toBe('Green for every store.')
  })

  it('a change that the server refuses as the heading closes over it: the heading opens again with "Not kept." in sight and the typed text in the field, and Settings closing asks once more with the same text', async () => {
    await draw()
    set.mockImplementation(async () => {
      throw new AgentApiError('no-server', 'The local Superglass server is not answering.')
    })
    press()
    type('Kept for later.')
    press()
    expect(open()).toEqual(['false', true])
    await settle()
    expect(open()).toEqual(['true', false])
    expect(rows().contains(part().querySelector('[role="status"]'))).toBe(true)
    expect(part().querySelector('[role="status"]')?.textContent).toBe('Not kept. The local Superglass server is not answering.')
    expect(field().value).toBe('Kept for later.')
    act(() => useUI.getState().openDialog(null))
    await settle()
    expect(set.mock.calls).toEqual([['Kept for later.'], ['Kept for later.']])
  })

  it('no fold stands inside a fold on the tab "Agent": the heading\'s line is a fold of the tab itself, and its rows hold none', async () => {
    await draw()
    const tab = part().closest('.settings__panel')!
    expect([...tab.querySelectorAll('.settings-fold__line')]).toContain(line())
    expect(tab.querySelectorAll('.settings-fold__rows .settings-fold__line')).toHaveLength(0)
  })

  it('a field of several lines holds the app\'s own text, named, bounded, and says that it is the app\'s', async () => {
    await draw()
    expect(field().value).toBe(OWN.text)
    expect(field().getAttribute('aria-label')).toBe(AGENT_STYLE_TITLE)
    expect(field().rows).toBeGreaterThan(3)
    expect(field().maxLength).toBe(4000)
    expect(said()).toContain(`This is the app’s own text. Change it, and yours is kept as the file ${FILE}.`)
    expect(greyed(PUT_BACK_OWN)).toBe(true)
  })

  it('the field is six lines high and grows with its text to nine, then it scrolls inside', async () => {
    // No layout here: the words stand as tall as the browser would answer, in lines of 18 px.
    let wordsHeight = 0
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(() => wordsHeight)
    await drawOpen()
    expect(field().rows).toBe(6)
    field().style.lineHeight = '18px'
    wordsHeight = 7 * 18
    type('A text of seven lines.')
    expect([field().style.height, field().style.overflowY]).toEqual(['126px', 'hidden'])
    wordsHeight = 9 * 18
    type('A text of nine lines.')
    expect([field().style.height, field().style.overflowY]).toEqual(['162px', 'hidden'])
    wordsHeight = 30 * 18
    type('A text of thirty lines.')
    expect([field().style.height, field().style.overflowY]).toEqual(['162px', 'auto'])
  })

  it('a person\'s own text is shown as theirs, with where its file lies', async () => {
    server = MINE
    await draw()
    expect(field().value).toBe(MINE.text)
    expect(said()).toContain(`Yours, kept as the file ${FILE}.`)
    expect(greyed(PUT_BACK_OWN)).toBe(false)
  })

  it('a change is kept when the field is left: the whole text goes to the server, once', async () => {
    await drawOpen()
    type('Green for every store.')
    expect(set).not.toHaveBeenCalled()
    await leave()
    expect(set.mock.calls).toEqual([['Green for every store.']])
    expect(said()).toContain(`Yours, kept as the file ${FILE}.`)
    expect(field().value).toBe('Green for every store.')
  })

  it('a field that is left as the server holds it asks nothing: no file is made of the app\'s own text', async () => {
    await drawOpen()
    type('Something else.')
    type(OWN.text)
    await leave()
    act(() => useUI.getState().openDialog(null))
    await settle()
    expect(set).not.toHaveBeenCalled()
  })

  it('the dialog closing under a change that was not kept keeps it', async () => {
    await drawOpen()
    type('Typed, and then Esc.')
    act(() => useUI.getState().openDialog(null))
    await settle()
    expect(set.mock.calls).toEqual([['Typed, and then Esc.']])
  })

  it('"Put back the app\'s own" asks the server for the app\'s own, shows it, and is greyed again', async () => {
    server = MINE
    await drawOpen()
    act(() => button(PUT_BACK_OWN).click())
    await settle()
    expect(set.mock.calls).toEqual([[null]])
    expect(field().value).toBe(OWN.text)
    expect(greyed(PUT_BACK_OWN)).toBe(true)
    act(() => button(PUT_BACK_OWN).click())
    await settle()
    expect(set).toHaveBeenCalledTimes(1)
  })

  it('says nothing of the dialog\'s "Reset to defaults" under a person\'s text: its tab has no such button, and the reset of the tab "General" leaves the text alone', async () => {
    server = MINE
    await draw()
    expect(said().join(' ')).not.toContain(RESET)
    expect(button(RESET)).toBeUndefined()
    act(() => void chooseGesture('pan', 'modDrag'))
    show('General')
    expect(greyed(RESET)).toBe(false)
    act(() => button(RESET).click())
    await settle()
    expect(set).not.toHaveBeenCalled()
    expect(field().value).toBe(MINE.text)
    show('Agent')
    expect(open()).toEqual(['false', true])
  })

  it('asked for from the chat\'s menu: the heading is open, and the keyboard is in the field once its text has come', async () => {
    act(() => useUI.getState().openDialog(null))
    act(() => openSettingsAt(AGENT_STYLE_PART_ID))
    await draw()
    expect(open()).toEqual(['true', false])
    expect(document.activeElement).toBe(field())
    forgetAskedPart()
  })

  it('opened as Settings always opens: the heading is closed and the keyboard is not taken into the field', async () => {
    await draw()
    expect(open()).toEqual(['false', true])
    expect(document.activeElement).not.toBe(field())
  })

  it.each([
    ['longer than the bound', { ...MINE, problem: 'cut' as const }, `The file ${FILE} is longer than 4,000 letters: the agent is told these first 4,000, and a change made here keeps these alone.`],
    ['no plain text', { ...OWN, problem: 'not-text' as const }, `${FILE} is not a plain text file, so the agent is told the app’s own text. A change made here takes its place.`],
  ])('a file that is %s: the part says what the agent is told', async (_what, held, sentence) => {
    server = held
    await draw()
    expect(said()).toContain(sentence)
    expect(greyed(PUT_BACK_OWN)).toBe(false)
  })

  it('a server that does not answer: the part says so and shows no field', async () => {
    asked.mockImplementation(async () => {
      throw new AgentApiError('no-server', 'The local Superglass server is not answering.')
    })
    await draw()
    expect(field()).toBeNull()
    expect(said()).toContain('The style guide is kept by the app’s server. The local Superglass server is not answering.')
    expect(button(PUT_BACK_OWN)).toBeUndefined()
  })

  it('a page with no Superglass server behind it (plain hosting) asks for none and says so', async () => {
    vi.stubEnv('DEV', false)
    await draw()
    expect(asked).not.toHaveBeenCalled()
    expect(field()).toBeNull()
    expect(said()).toEqual(['The style guide is kept by the app’s server, and this page has none behind it.'])
    vi.unstubAllEnvs()
  })

  it('a keep that the server takes leaves the closed heading closed', async () => {
    await drawOpen()
    type('Green for every store.')
    press()
    await settle()
    expect(open()).toEqual(['false', true])
  })

  it('a change the server refuses: its sentence is said, and the text stays in the field', async () => {
    await drawOpen()
    set.mockImplementation(async () => {
      throw new AgentApiError('refused', 'The style guide may be 4,000 letters long at the most: this one has 4,001.', 400, 'bad-style')
    })
    type('Too long.')
    await leave()
    expect(said()).toContain('Not kept. The style guide may be 4,000 letters long at the most: this one has 4,001.')
    expect(field().value).toBe('Too long.')
  })
})
