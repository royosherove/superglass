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
 * The part "Agent's style guide" as Settings draws it: where it stands, its field of several lines with the
 * text the server holds, that a change is kept when the field is left and when the dialog closes, its own way
 * back to the app's text, and that the dialog's reset leaves a person's text alone.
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
    await draw()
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
    await draw()
    type('Green for every store.')
    expect(set).not.toHaveBeenCalled()
    await leave()
    expect(set.mock.calls).toEqual([['Green for every store.']])
    expect(said()).toContain(`Yours, kept as the file ${FILE}.`)
    expect(field().value).toBe('Green for every store.')
  })

  it('a field that is left as the server holds it asks nothing: no file is made of the app\'s own text', async () => {
    await draw()
    type('Something else.')
    type(OWN.text)
    await leave()
    act(() => useUI.getState().openDialog(null))
    await settle()
    expect(set).not.toHaveBeenCalled()
  })

  it('the dialog closing under a change that was not kept keeps it', async () => {
    await draw()
    type('Typed, and then Esc.')
    act(() => useUI.getState().openDialog(null))
    await settle()
    expect(set.mock.calls).toEqual([['Typed, and then Esc.']])
  })

  it('"Put back the app\'s own" asks the server for the app\'s own, shows it, and is greyed again', async () => {
    server = MINE
    await draw()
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
  })

  it('asked for from the chat\'s menu: the keyboard is in the field once its text has come', async () => {
    act(() => useUI.getState().openDialog(null))
    act(() => openSettingsAt(AGENT_STYLE_PART_ID))
    await draw()
    expect(document.activeElement).toBe(field())
    forgetAskedPart()
  })

  it('opened as Settings always opens: the keyboard is not taken into the field', async () => {
    await draw()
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

  it('a change the server refuses: its sentence is said, and the text stays in the field', async () => {
    await draw()
    set.mockImplementation(async () => {
      throw new AgentApiError('refused', 'The style guide may be 4,000 letters long at the most: this one has 4,001.', 400, 'bad-style')
    })
    type('Too long.')
    await leave()
    expect(said()).toContain('Not kept. The style guide may be 4,000 letters long at the most: this one has 4,001.')
    expect(field().value).toBe('Too long.')
  })
})
