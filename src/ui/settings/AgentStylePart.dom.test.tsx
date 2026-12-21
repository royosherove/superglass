// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AgentApiError, agentApi } from '../../remote/agent'
import type { AgentStyleGuide } from '../../remote/agent'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { KEEP_MINE, KEEP_THERE } from '../explain/words'
import { AGENT_STYLE_PART_ID, AGENT_STYLE_TITLE, PUT_BACK_OWN, STYLE_CHANGED_SINCE } from './agentStyleWords'
import { chooseGesture, resetGestures } from './choices'
import { forgetAskedPart, openSettingsAt } from './openAt'
import { READING_STYLE } from './AgentStylePart'
import { SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'
import { KEEP_BOUND_MS, NOT_KEPT_YET, useStyleHeld } from './styleDraftHeld'
import { CLOSE_WITHOUT, GO_BACK, notKept } from '../shapeOptions/words'
import { DONE, KEEPING, RESET, SAYS_KEEPING_AFTER_MS, TAB_AGENT, TAB_GENERAL } from './words'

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
/** Lets every answer on its way arrive, and what the dialog does with it. */
const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 6; turn++) await settle()
}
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
  useStyleHeld.setState(useStyleHeld.getInitialState())
  server = OWN
  asked = vi.spyOn(agentApi, 'style').mockImplementation(async () => server)
  set = vi.spyOn(agentApi, 'setStyle').mockImplementation(async (text) => (server = text === null ? OWN : { ...MINE, text }))
  act(() => resetGestures())
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
})

afterEach(async () => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  // The part that went with the page sends what it holds a breath later: to the stand-in, whose answer is
  // taken before the stand-in is taken away.
  await settled()
  // A row may end with Settings standing at the part it was asked to open at, or come back to.
  forgetAskedPart()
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

  it('a change that the server refuses as the heading closes over it: the heading opens again with "Not kept." in sight and the typed text in the field, and Settings closed over it asks the server no more', async () => {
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
    expect(set.mock.calls).toEqual([['Kept for later.']])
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

  it('says nothing of the dialog\'s "Reset this tab to defaults" under a person\'s text: its tab has no such button, and the reset of the tab "General" leaves the text alone', async () => {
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

describe('Settings closing over a typed style guide', () => {
  const REFUSAL = 'The local Superglass server is not answering.'
  const TYPED = 'Orange for every gate.'
  const NOT_KEPT = `Not kept. ${REFUSAL}`

  const refuses = (): void => {
    set.mockImplementation(async () => {
      throw new AgentApiError('no-server', REFUSAL)
    })
  }
  /** A server that answers a keep when the row says so: with the text kept, or with its refusal. */
  const answersWhenTold = (): { keeps: () => void; refusesIt: () => void } => {
    let keeps = (): void => {}
    let refusesIt = (): void => {}
    set.mockImplementation(
      (text: string | null) =>
        new Promise<AgentStyleGuide>((kept, refused) => {
          keeps = () => kept((server = { ...MINE, text: String(text) }))
          refusesIt = () => refused(new AgentApiError('no-server', REFUSAL))
        }),
    )
    return { keeps: () => act(() => keeps()), refusesIt: () => act(() => refusesIt()) }
  }
  /** Lets what waits for the press to end happen. */
  const soon = (): Promise<void> => act(async () => void (await new Promise((done) => setTimeout(done))))
  const shownIn = () => useUI.getState().dialog
  const tabShown = () => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent
  const status = () => part().querySelector('[role="status"]')?.textContent
  /** What the foot asks or says beside its buttons. */
  const footSays = () => document.querySelector('.settings__asks')?.textContent ?? ''
  const typeOpened = async (): Promise<void> => {
    await drawOpen()
    type(TYPED)
  }

  const doors: [string, () => void][] = [
    ['Esc in the field', () => void field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))],
    [
      'Done pressed from the field',
      () => {
        field().blur()
        button(DONE).click()
      },
    ],
    ['the x', () => document.querySelector<HTMLButtonElement>('.settings button[aria-label="Close"]')!.click()],
    ['a press beside the dialog', () => void document.querySelector('.k-scrim')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))],
  ]
  const leaveBy = async (door: () => void): Promise<void> => {
    act(door)
    await settled()
  }
  const esc = (): Promise<void> => leaveBy(doors[0][1])

  /** Settings as it stays, or comes back, over a text that is not kept. */
  const standsOverIt = (says = NOT_KEPT): void => {
    expect(shownIn()).toBe('settings')
    expect(tabShown()).toBe(TAB_AGENT)
    expect(open()).toEqual(['true', false])
    expect(status()).toBe(says)
    expect(field().value).toBe(TYPED)
    expect(document.activeElement).toBe(field())
  }

  afterEach(() => {
    vi.useRealTimers()
  })

  it.each(doors)('%s over a change that the server refuses: Settings stays on the tab, the heading open, "Not kept." in sight, the text in the field and the keyboard in it, after one try', async (_, door) => {
    await typeOpened()
    refuses()
    await leaveBy(door)
    standsOverIt()
    expect(set.mock.calls).toEqual([[TYPED]])
  })

  it('a refusal said on a tab that no longer shows, then Done: Settings stays and shows the tab, the heading open and the keyboard in the field', async () => {
    await typeOpened()
    refuses()
    act(() => field().blur())
    show(TAB_GENERAL)
    await settled()
    expect([tabShown(), open()]).toEqual([TAB_GENERAL, ['true', false]])
    await leaveBy(() => button(DONE).click())
    standsOverIt()
    expect(set.mock.calls).toEqual([[TYPED]])
  })

  it('closed again over the same text it asks once, in the words of a field that does not take what was typed, and shows the text nowhere but in the field', async () => {
    await typeOpened()
    refuses()
    await esc()
    expect(footSays()).toBe('')
    await esc()
    expect(shownIn()).toBe('settings')
    expect(footSays()).toBe(`${notKept(AGENT_STYLE_TITLE)}${GO_BACK}${CLOSE_WITHOUT}`)
    expect(field().value).toBe(TYPED)
    const besideTheField = document.body.cloneNode(true) as HTMLElement
    besideTheField.querySelectorAll('textarea').forEach((one) => one.remove())
    expect(besideTheField.innerHTML).not.toContain(TYPED)
    expect(set.mock.calls).toEqual([[TYPED]])
  })

  it('"Go back to it" takes the question away and hands the keyboard to the field', async () => {
    await typeOpened()
    refuses()
    await esc()
    await esc()
    act(() => button(GO_BACK).click())
    await soon()
    expect(footSays()).toBe('')
    standsOverIt()
  })

  it('typing on answers the question: the changed text is sent when Settings closes next', async () => {
    await typeOpened()
    refuses()
    await esc()
    await esc()
    type('Orange for every gate, green for the rest.')
    expect(footSays()).toBe('')
    set.mockImplementation(async (text: string | null) => (server = { ...MINE, text: String(text) }))
    await esc()
    expect(shownIn()).toBeNull()
    expect(server.text).toBe('Orange for every gate, green for the rest.')
  })

  /** A text typed, refused, and closed without: Settings is closed and the text is held. */
  const closedWithout = async (): Promise<void> => {
    await typeOpened()
    refuses()
    await esc()
    await esc()
    await leaveBy(() => button(CLOSE_WITHOUT).click())
  }
  /** The server answers again, and keeps what it is sent. */
  const takesAgain = (): void => {
    set.mockImplementation(async (text: string | null) => (server = text === null ? OWN : { ...MINE, text }))
  }
  /** Settings opened as its command opens it: on its first tab, the style guide's tab not shown. */
  const openElsewhere = async (): Promise<void> => {
    act(() => useUI.getState().openDialog('settings'))
    await settle()
    expect(tabShown()).toBe(TAB_GENERAL)
  }
  /** Settings opened and the style guide's tab shown: the held text is in sight. */
  const openInSight = async (): Promise<void> => {
    act(() => useUI.getState().openDialog('settings'))
    await draw()
  }
  /** As the command does (./commands.ts): the store closes the dialog, and no door of the dialog is asked. */
  const byTheCommand = (): void => useUI.getState().openDialog(null)
  /** Every way out of a Settings that shows another tab than the style guide's. */
  const waysOut: [string, () => void][] = [['Done', () => button(DONE).click()], ...doors.slice(2), ['the command', byTheCommand]]
  const THEIRS = 'Kept by another hand meanwhile.'
  /** Another hand wrote the file while the typed text was held. */
  const fileChanged = (): void => {
    server = { ...MINE, text: THEIRS }
  }

  it('"Close without it" closes Settings and asks the server no more; the text is in the field at the next opening, the heading open and "Not kept." in sight, and Done then tries once more and closes', async () => {
    await closedWithout()
    expect(shownIn()).toBeNull()
    await openInSight()
    expect([open(), status(), field().value]).toEqual([['true', false], NOT_KEPT, TYPED])
    await leaveBy(() => button(DONE).click())
    expect(shownIn()).toBeNull()
    expect(set.mock.calls).toEqual([[TYPED], [TYPED]])
    await openInSight()
    expect([status(), field().value]).toEqual([NOT_KEPT, TYPED])
  })

  it('"Close without it" pressed from the field that holds the refused text asks the server no more: leaving the field sends a refused text only once it is changed', async () => {
    await typeOpened()
    refuses()
    await esc()
    await esc()
    await leaveBy(() => {
      field().blur()
      button(CLOSE_WITHOUT).click()
    })
    expect([shownIn(), set.mock.calls]).toEqual([null, [[TYPED]]])
  })

  it.each(waysOut)('a text that Settings closed without, in sight at a later opening: %s sends it once, and the server that answers again keeps it', async (_, way) => {
    await closedWithout()
    takesAgain()
    await openInSight()
    await leaveBy(way)
    expect([shownIn(), server.text, set.mock.calls]).toEqual([null, TYPED, [[TYPED], [TYPED]]])
  })

  it('a text that was in sight on its tab is sent by a closing from another tab', async () => {
    await closedWithout()
    takesAgain()
    await openInSight()
    show(TAB_GENERAL)
    await leaveBy(() => button(DONE).click())
    expect([shownIn(), server.text]).toEqual([null, TYPED])
  })

  it.each(waysOut)('Settings opened on another tab and closed by %s sends nothing and says nothing: the file keeps what it took meanwhile, and the text stays held', async (_, way) => {
    await closedWithout()
    takesAgain()
    fileChanged()
    await openElsewhere()
    await leaveBy(way)
    expect([shownIn(), server.text, set.mock.calls, footSays()]).toEqual([null, THEIRS, [[TYPED]], ''])
    await openElsewhere()
    await leaveBy(way)
    expect([shownIn(), server.text, set.mock.calls]).toEqual([null, THEIRS, [[TYPED]]])
    await openInSight()
    expect(field().value).toBe(TYPED)
  })

  it('a server that does not say what it holds as Settings opens: the file may have taken another text, and a closing with the typed one in sight sends nothing', async () => {
    await closedWithout()
    takesAgain()
    fileChanged()
    asked.mockImplementation(async () => {
      throw new AgentApiError('no-server', REFUSAL)
    })
    await openInSight()
    expect([status(), field().value]).toEqual([NOT_KEPT, TYPED])
    await leaveBy(() => button(DONE).click())
    expect([shownIn(), server.text, set.mock.calls]).toEqual([null, THEIRS, [[TYPED]]])
  })

  it('the command over a text in sight that the server refuses again: one more try, Settings stays closed and holds the text', async () => {
    await closedWithout()
    await openInSight()
    await leaveBy(byTheCommand)
    expect([shownIn(), set.mock.calls]).toEqual([null, [[TYPED], [TYPED]]])
    await openElsewhere()
    await leaveBy(byTheCommand)
    expect(set.mock.calls).toEqual([[TYPED], [TYPED]])
    await openInSight()
    expect([status(), field().value]).toEqual([NOT_KEPT, TYPED])
  })

  describe('where the file took another text while the typed one was held', () => {
    const CHANGED = `Not kept. ${STYLE_CHANGED_SINCE}`
    const choices = () => [KEEP_MINE, KEEP_THERE].map((name) => button(name)?.textContent)
    const heldInSight = async (): Promise<void> => {
      await closedWithout()
      takesAgain()
      fileChanged()
      await openInSight()
    }

    it('the part says so in one sentence over the typed text, with the two choices under it and the heading open', async () => {
      await heldInSight()
      expect([open(), status(), field().value, field().getAttribute('aria-invalid'), choices()]).toEqual([['true', false], CHANGED, TYPED, 'true', [KEEP_MINE, KEEP_THERE]])
    })

    it('the two choices stand nowhere else: not as Settings opens, not over a refusal, not over a text closed without while the file is as it was', async () => {
      await typeOpened()
      expect(choices()).toEqual([undefined, undefined])
      refuses()
      await esc()
      expect(choices()).toEqual([undefined, undefined])
      await esc()
      await leaveBy(() => button(CLOSE_WITHOUT).click())
      await openInSight()
      expect([status(), choices()]).toEqual([NOT_KEPT, [undefined, undefined]])
    })

    it('a closing sends nothing: Settings stays with the sentence and the keyboard in the field, the next closing asks once, and "Close without it" leaves the file and the held text as they are', async () => {
      await heldInSight()
      await leaveBy(() => button(DONE).click())
      standsOverIt(CHANGED)
      expect(footSays()).toBe('')
      await leaveBy(() => button(DONE).click())
      expect(footSays()).toContain(notKept(AGENT_STYLE_TITLE))
      await leaveBy(() => button(CLOSE_WITHOUT).click())
      expect([shownIn(), server.text, set.mock.calls]).toEqual([null, THEIRS, [[TYPED]]])
      await openInSight()
      expect([status(), field().value, choices()]).toEqual([CHANGED, TYPED, [KEEP_MINE, KEEP_THERE]])
    })

    it('the command over it sends nothing and Settings stays closed', async () => {
      await heldInSight()
      await leaveBy(byTheCommand)
      expect([shownIn(), server.text, set.mock.calls]).toEqual([null, THEIRS, [[TYPED]]])
    })

    it('the field entered and left with nothing typed sends nothing', async () => {
      await heldInSight()
      act(() => field().focus())
      await leave()
      expect([server.text, set.mock.calls, status()]).toEqual([THEIRS, [[TYPED]], CHANGED])
    })

    it(`"${KEEP_MINE}" sends the typed text once: the file has it, the part says whose it is, the choices are gone and Settings closes`, async () => {
      await heldInSight()
      act(() => button(KEEP_MINE).click())
      await settled()
      expect([server.text, set.mock.calls, status(), choices(), field().getAttribute('aria-invalid')]).toEqual([TYPED, [[TYPED], [TYPED]], `Yours, kept as the file ${FILE}.`, [undefined, undefined], null])
      await leaveBy(() => button(DONE).click())
      expect([shownIn(), set.mock.calls.length]).toEqual([null, 2])
    })

    it(`"${KEEP_THERE}" sends nothing: the field holds the file's text, the choices are gone, and no later closing sends the typed one`, async () => {
      await heldInSight()
      act(() => button(KEEP_THERE).click())
      await settled()
      expect([field().value, status(), choices(), field().getAttribute('aria-invalid')]).toEqual([THEIRS, `Yours, kept as the file ${FILE}.`, [undefined, undefined], null])
      await leaveBy(() => button(DONE).click())
      await openInSight()
      await leaveBy(() => button(DONE).click())
      expect([shownIn(), server.text, set.mock.calls]).toEqual([null, THEIRS, [[TYPED]]])
    })

    /** A text typed whose keep the server leaves unanswered past its bound, and Settings closed without it: that keep is still out. */
    const closedOverLateKeep = async (): Promise<ReturnType<typeof answersWhenTold>> => {
      vi.useFakeTimers()
      await typeOpened()
      const told = answersWhenTold()
      await esc()
      act(() => void vi.advanceTimersByTime(KEEP_BOUND_MS))
      await settled()
      await esc()
      await leaveBy(() => button(CLOSE_WITHOUT).click())
      return told
    }

    it(`"${PUT_BACK_OWN}" refused under it leaves the two choices, and no later closing sends the typed text`, async () => {
      await heldInSight()
      refuses()
      act(() => button(PUT_BACK_OWN).click())
      await settled()
      expect([status(), field().value, choices()]).toEqual([NOT_KEPT, TYPED, [KEEP_MINE, KEEP_THERE]])
      takesAgain()
      await leaveBy(() => button(DONE).click())
      await leaveBy(() => button(DONE).click())
      await leaveBy(() => button(CLOSE_WITHOUT).click())
      expect(shownIn()).toBeNull()
      await openInSight()
      expect([status(), choices()]).toEqual([CHANGED, [KEEP_MINE, KEEP_THERE]])
      await leaveBy(byTheCommand)
      expect([shownIn(), server.text, set.mock.calls]).toEqual([null, THEIRS, [[TYPED], [null]]])
    })

    it('an older keep of the typed text that the server refuses after the part said so leaves the two choices, and no later closing sends the typed text', async () => {
      const { refusesIt } = await closedOverLateKeep()
      fileChanged()
      await openInSight()
      refusesIt()
      await settled()
      expect([status(), choices()]).toEqual([NOT_KEPT, [KEEP_MINE, KEEP_THERE]])
      takesAgain()
      await leaveBy(byTheCommand)
      await openInSight()
      await leaveBy(byTheCommand)
      expect([shownIn(), server.text, set.mock.calls]).toEqual([null, THEIRS, [[TYPED]]])
    })

    it('where the server does not say what it holds as Settings opens the sentence stands without the two choices, and one press closes', async () => {
      await heldInSight()
      await leaveBy(byTheCommand)
      asked.mockRejectedValue(new AgentApiError('no-server', REFUSAL))
      await openInSight()
      expect([status(), field().value, field().getAttribute('aria-invalid'), choices()]).toEqual([CHANGED, TYPED, 'true', [undefined, undefined]])
      await leaveBy(() => button(DONE).click())
      expect([shownIn(), server.text, set.mock.calls]).toEqual([null, THEIRS, [[TYPED]]])
    })

    it('the two choices come once the server says late what it holds', async () => {
      await heldInSight()
      await leaveBy(byTheCommand)
      let says = (): void => {}
      asked.mockImplementation(() => new Promise<AgentStyleGuide>((answer) => (says = () => answer(server))))
      await openInSight()
      expect([status(), choices()]).toEqual([CHANGED, [undefined, undefined]])
      act(() => says())
      await settled()
      expect([status(), choices()]).toEqual([CHANGED, [KEEP_MINE, KEEP_THERE]])
    })

    it(`while "${KEEP_MINE}" is on its way the two choices rest, and "${KEEP_THERE}" pressed then changes nothing`, async () => {
      await heldInSight()
      const { keeps } = answersWhenTold()
      act(() => button(KEEP_MINE).click())
      expect([greyed(KEEP_MINE), greyed(KEEP_THERE)]).toEqual([true, true])
      act(() => button(KEEP_THERE).click())
      act(() => button(KEEP_MINE).click())
      expect([field().value, status(), set.mock.calls]).toEqual([TYPED, CHANGED, [[TYPED], [TYPED]]])
      keeps()
      await settled()
      expect([server.text, field().value, status(), choices()]).toEqual([TYPED, TYPED, `Yours, kept as the file ${FILE}.`, [undefined, undefined]])
    })

    it(`"${KEEP_MINE}" pressed while an older keep of the same text is past its bound asks the server once more, and a closing over that older keep asks none`, async () => {
      const { keeps } = await closedOverLateKeep()
      await openInSight()
      await leaveBy(() => button(DONE).click())
      await leaveBy(byTheCommand)
      expect([shownIn(), set.mock.calls]).toEqual([null, [[TYPED]]])
      fileChanged()
      await openInSight()
      expect([status(), choices()]).toEqual([CHANGED, [KEEP_MINE, KEEP_THERE]])
      act(() => button(KEEP_MINE).click())
      expect(set.mock.calls).toEqual([[TYPED], [TYPED]])
      keeps()
      await settled()
      expect([server.text, status(), choices()]).toEqual([TYPED, `Yours, kept as the file ${FILE}.`, [undefined, undefined]])
    })

    it('the answer of that older keep, come after the new one was taken, changes nothing', async () => {
      const older = await closedOverLateKeep()
      fileChanged()
      await openInSight()
      takesAgain()
      act(() => button(KEEP_MINE).click())
      await settled()
      const kept = [server.text, status(), choices(), set.mock.calls]
      expect(kept).toEqual([TYPED, `Yours, kept as the file ${FILE}.`, [undefined, undefined], [[TYPED], [TYPED]]])
      older.refusesIt()
      await settled()
      expect([server.text, status(), choices(), set.mock.calls]).toEqual(kept)
    })

    describe('and where another hand writes the file while Settings stands open over the held text', () => {
      const WRITTEN_SINCE = 'Teal for every counter, set by the night shift.'
      /** How often the server was asked what it holds, and how often to keep a text. */
      const counts = () => [asked.mock.calls.length, set.mock.calls.length]
      /** The held text in sight and the file as it was when the text was refused: the counts before a closing. */
      const inSightAsItWas = async (): Promise<number[]> => {
        await closedWithout()
        takesAgain()
        await openInSight()
        return counts()
      }
      const writesSince = (text = WRITTEN_SINCE): void => {
        server = { ...MINE, text }
      }
      /** The server's next answer to what it holds comes when the row says so. */
      const saysWhenTold = (): (() => void) => {
        let says = (): void => {}
        asked.mockImplementationOnce(() => new Promise<AgentStyleGuide>((answer) => (says = () => answer(server))))
        return () => act(() => says())
      }
      const done = (): Promise<void> => leaveBy(() => button(DONE).click())
      const everyWay: [string, () => void][] = [...doors, ['the command', byTheCommand]]
      const twoWays: [string, () => void][] = [['Done', () => button(DONE).click()], ['the command', byTheCommand]]
      /** A door stayed over the change, and the command closed over it and Settings opened again: both show the two choices. */
      const toTheChoices: [string, () => Promise<void>][] = [
        ['a door stayed', done],
        [
          'the command closed and Settings opened again',
          async () => {
            await leaveBy(byTheCommand)
            await openInSight()
          },
        ],
      ]

      it.each<[string, string | null, () => void]>([...doors.map(([name, door]): [string, null, () => void] => [name, null, door]), ['Done from the tab General', TAB_GENERAL, () => button(DONE).click()]])(
        '%s asks the server once and sends nothing: Settings stands on the tab of the text with the sentence, both choices and the keyboard in the field; the next closing asks its question, and "Close without it" leaves the file as the other hand wrote it',
        async (_, tab, door) => {
          const [readings, keeps] = await inSightAsItWas()
          writesSince()
          if (tab) show(tab)
          await leaveBy(door)
          standsOverIt(CHANGED)
          expect([counts(), choices(), greyed(KEEP_MINE), greyed(KEEP_THERE), footSays()]).toEqual([[readings + 1, keeps], [KEEP_MINE, KEEP_THERE], false, false, ''])
          await done()
          expect(footSays()).toContain(notKept(AGENT_STYLE_TITLE))
          await leaveBy(() => button(CLOSE_WITHOUT).click())
          expect([shownIn(), server.text, counts()]).toEqual([null, WRITTEN_SINCE, [readings + 1, keeps]])
        },
      )

      it('the command asks the server once and sends nothing: Settings is closed, the file is as the other hand wrote it, and the next opening shows the sentence and both choices', async () => {
        const [readings, keeps] = await inSightAsItWas()
        writesSince()
        await leaveBy(byTheCommand)
        expect([shownIn(), server.text, counts()]).toEqual([null, WRITTEN_SINCE, [readings + 1, keeps]])
        await openInSight()
        expect([status(), field().value, choices()]).toEqual([CHANGED, TYPED, [KEEP_MINE, KEEP_THERE]])
      })

      it.each(toTheChoices)(`after %s, "${KEEP_MINE}" sends the typed text once, the file has it and one press closes`, async (_, to) => {
        await inSightAsItWas()
        writesSince()
        await to()
        const [readings, keeps] = counts()
        act(() => button(KEEP_MINE).click())
        await settled()
        expect([server.text, counts()]).toEqual([TYPED, [readings, keeps + 1]])
        await done()
        expect([shownIn(), server.text, counts()]).toEqual([null, TYPED, [readings, keeps + 1]])
      })

      it.each(toTheChoices)(`after %s, "${KEEP_THERE}" sends nothing: the field holds what the other hand wrote, and no later closing sends the typed text`, async (_, to) => {
        await inSightAsItWas()
        writesSince()
        await to()
        const [, keeps] = counts()
        act(() => button(KEEP_THERE).click())
        await settled()
        expect([field().value, choices()]).toEqual([WRITTEN_SINCE, [undefined, undefined]])
        await done()
        await openInSight()
        await done()
        expect([shownIn(), server.text, set.mock.calls.length]).toEqual([null, WRITTEN_SINCE, keeps])
      })

      it.each(everyWay)('over the file as it was, %s asks the server once and sends the typed text once: Settings closes and the file has it', async (_, way) => {
        const [readings, keeps] = await inSightAsItWas()
        await leaveBy(way)
        expect([shownIn(), server.text, counts()]).toEqual([null, TYPED, [readings + 1, keeps + 1]])
      })

      it.each(everyWay)('over the file as it was and a server that refuses the text again, %s asks once and sends once: Settings is closed and holds the text', async (_, way) => {
        const [readings, keeps] = await inSightAsItWas()
        refuses()
        await leaveBy(way)
        expect([shownIn(), counts()]).toEqual([null, [readings + 1, keeps + 1]])
        await openElsewhere()
        await leaveBy(byTheCommand)
        expect(set.mock.calls.length).toBe(keeps + 1)
        await openInSight()
        expect([status(), field().value]).toEqual([NOT_KEPT, TYPED])
      })

      describe.each([
        ['the file changed', true],
        ['the file as it was', false],
      ])('a server that does not say what it holds as Settings closes, %s', (_, changed) => {
        it.each(twoWays)('%s closes Settings and sends nothing, the part that goes sends nothing either, and the text is held for the next opening', async (_, way) => {
          const [readings, keeps] = await inSightAsItWas()
          if (changed) writesSince()
          asked.mockRejectedValueOnce(new AgentApiError('no-server', REFUSAL))
          await leaveBy(way)
          await settled()
          expect([shownIn(), counts()]).toEqual([null, [readings + 1, keeps]])
          await openInSight()
          expect([status(), field().value, choices()]).toEqual(changed ? [CHANGED, TYPED, [KEEP_MINE, KEEP_THERE]] : [NOT_KEPT, TYPED, [undefined, undefined]])
        })
      })

      it('a server that does not answer what it holds: until the bound Settings stands and no door sends or asks more; at the bound it closes with nothing sent, and the answer that comes late sends nothing', async () => {
        vi.useFakeTimers()
        const [readings, keeps] = await inSightAsItWas()
        const says = saysWhenTold()
        await done()
        for (const [, door] of doors) await leaveBy(door)
        expect([shownIn(), counts()]).toEqual(['settings', [readings + 1, keeps]])
        act(() => void vi.advanceTimersByTime(KEEP_BOUND_MS))
        await settled()
        expect([shownIn(), counts()]).toEqual([null, [readings + 1, keeps]])
        says()
        await settled()
        expect(counts()).toEqual([readings + 1, keeps])
      })

      it.each([
        ['the file as it was: the typed text is sent once', false, 1],
        ['the file changed: nothing is sent', true, 0],
      ])('the command pressed while the asking of a door is out closes Settings at once and asks no more; the answer then comes within the bound, %s', async (_, changed, sends) => {
        const [readings, keeps] = await inSightAsItWas()
        if (changed) writesSince()
        const says = saysWhenTold()
        await done()
        await leaveBy(byTheCommand)
        expect([shownIn(), counts()]).toEqual([null, [readings + 1, keeps]])
        says()
        await settled()
        expect([shownIn(), counts(), server.text]).toEqual([null, [readings + 1, keeps + sends], changed ? WRITTEN_SINCE : TYPED])
      })

      it.each(twoWays)('another hand wrote the very text that was typed, and %s: one asking, nothing sent, Settings closes and the next opening marks nothing', async (_, way) => {
        const [readings, keeps] = await inSightAsItWas()
        writesSince(TYPED)
        await leaveBy(way)
        expect([shownIn(), counts()]).toEqual([null, [readings + 1, keeps]])
        await openInSight()
        expect([status(), field().value, field().getAttribute('aria-invalid')]).toEqual([`Yours, kept as the file ${FILE}.`, TYPED, null])
      })

      it('Settings opened again before the server answered the asking of the command: that asking sends nothing, and the new opening reads for itself', async () => {
        const [readings, keeps] = await inSightAsItWas()
        const says = saysWhenTold()
        await leaveBy(byTheCommand)
        await openInSight()
        says()
        await settled()
        expect([shownIn(), counts(), server.text]).toEqual(['settings', [readings + 2, keeps], OWN.text])
      })

      it('while a door only asks the server the foot says nothing for a blink, then that the style guide is read; once the typed text is sent it says that the text is kept, and Settings closes as the server takes it', async () => {
        vi.useFakeTimers()
        await inSightAsItWas()
        const says = saysWhenTold()
        const { keeps } = answersWhenTold()
        await done()
        expect([shownIn(), footSays()]).toEqual(['settings', ''])
        act(() => void vi.advanceTimersByTime(SAYS_KEEPING_AFTER_MS))
        expect(footSays()).toBe(READING_STYLE)
        says()
        await settled()
        expect([shownIn(), footSays()]).toEqual(['settings', KEEPING])
        keeps()
        await settled()
        expect([shownIn(), server.text]).toEqual([null, TYPED])
      })

      it.each([
        ['the server says that the file changed: the foot says nothing more, and Settings stays', true],
        ['the server does not answer: the foot says so until the bound, and Settings closes', false],
      ])('where nothing is sent the foot never says that the typed text is kept; %s', async (_, answers) => {
        vi.useFakeTimers()
        const [readings, keeps] = await inSightAsItWas()
        writesSince()
        const says = saysWhenTold()
        await done()
        act(() => void vi.advanceTimersByTime(KEEP_BOUND_MS - 1))
        expect([shownIn(), footSays()]).toEqual(['settings', READING_STYLE])
        if (answers) says()
        else act(() => void vi.advanceTimersByTime(1))
        await settled()
        expect([shownIn(), footSays(), counts()]).toEqual([answers ? 'settings' : null, '', [readings + 1, keeps]])
      })

      describe('a keep that is refused while the asking is out, over a file that another hand wrote', () => {
        /** The next opening: the sentence and both choices over the typed text, and the file as the other hand wrote it. */
        const nextOpeningChooses = async (): Promise<void> => {
          await openInSight()
          expect([status(), field().value, choices(), server.text]).toEqual([CHANGED, TYPED, [KEEP_MINE, KEEP_THERE], WRITTEN_SINCE])
        }

        it(`"${PUT_BACK_OWN}" refused while a door asks: the typed text is not sent, Settings closes, and the next opening shows the sentence and both choices`, async () => {
          const [readings, keeps] = await inSightAsItWas()
          writesSince()
          const says = saysWhenTold()
          await done()
          refuses()
          act(() => button(PUT_BACK_OWN).click())
          await settled()
          takesAgain()
          says()
          await settled()
          expect([shownIn(), set.mock.calls.slice(keeps), asked.mock.calls.length]).toEqual([null, [[null]], readings + 1])
          await nextOpeningChooses()
        })

        it('an older keep of the typed text, out past its bound, refused while the command asks: the typed text is not sent, and the next opening shows the sentence and both choices', async () => {
          const { refusesIt } = await closedOverLateKeep()
          await openInSight()
          const [readings, keeps] = counts()
          writesSince()
          const says = saysWhenTold()
          await leaveBy(byTheCommand)
          refusesIt()
          await settled()
          takesAgain()
          says()
          await settled()
          expect([shownIn(), counts()]).toEqual([null, [readings + 1, keeps]])
          await nextOpeningChooses()
        })
      })

      describe.each([
        ['while Settings was closed', true],
        ['while Settings stands open', false],
      ])('a file that is no plain text, laid by another hand %s', (_, before) => {
        /** "Teal for queues." as an editor may save it: 34 bytes of UTF-16 with its mark. */
        const LAID = [0xff, 0xfe, ...[...'Teal for queues.'].flatMap((letter) => [letter.charCodeAt(0), 0])]

        it.each(twoWays)('%s asks the server once and sends nothing: the 34 bytes of the file stay as they are, and the typed text stays held', async (_, way) => {
          await closedWithout()
          let bytes = LAID
          /** Of such a file the server tells the app's own text and names the problem. */
          const lays = (): void => {
            server = { ...OWN, problem: 'not-text' }
          }
          // A text that the server keeps takes the file's place.
          set.mockImplementation(async (text: string | null) => {
            bytes = [...new TextEncoder().encode(String(text))]
            return (server = { ...MINE, text: String(text) })
          })
          if (before) lays()
          await openInSight()
          const [readings, keeps] = counts()
          if (!before) lays()
          await leaveBy(way)
          expect([shownIn(), counts(), bytes]).toEqual([null, [readings + 1, keeps], LAID])
          expect(LAID).toHaveLength(34)
          await openInSight()
          expect([status(), field().value, choices()]).toEqual([NOT_KEPT, TYPED, [undefined, undefined]])
        })
      })

      describe('what a closing asked before, it asks as before', () => {
        it('a text typed in this opening is sent once, with no reading more', async () => {
          await typeOpened()
          const [readings, keeps] = counts()
          await esc()
          expect([shownIn(), server.text, counts()]).toEqual([null, TYPED, [readings, keeps + 1]])
        })

        it('nothing typed: no request', async () => {
          await drawOpen()
          const before = counts()
          await esc()
          expect([shownIn(), counts()]).toEqual([null, before])
        })

        it.each(waysOut)('a held text that was not in sight in this opening, and %s: no request', async (_, way) => {
          await closedWithout()
          takesAgain()
          await openElsewhere()
          const before = counts()
          await leaveBy(way)
          expect([shownIn(), counts()]).toEqual([null, before])
        })

        it(`"${KEEP_MINE}" over a file that changed before Settings opened: one keep and no reading more`, async () => {
          await heldInSight()
          const [readings, keeps] = counts()
          act(() => button(KEEP_MINE).click())
          await settled()
          expect([server.text, counts()]).toEqual([TYPED, [readings, keeps + 1]])
        })
      })
    })
  })

  it('"Put back the app\'s own" refused over a typed text: the text is the one not kept, no closing of that opening sends it, and a later Settings closed on another tab sends nothing', async () => {
    await typeOpened()
    refuses()
    await leave()
    act(() => button(PUT_BACK_OWN).click())
    await settled()
    takesAgain()
    await leaveBy(() => button(DONE).click())
    standsOverIt()
    await leaveBy(() => button(DONE).click())
    expect(footSays()).toContain(notKept(AGENT_STYLE_TITLE))
    await leaveBy(() => button(CLOSE_WITHOUT).click())
    await openElsewhere()
    await leaveBy(() => button(DONE).click())
    expect([shownIn(), server, set.mock.calls]).toEqual([null, OWN, [[TYPED], [null]]])
  })

  it('Settings closed by its command over a change that the server refuses comes back with it; closed so again over the same text it stays closed and holds it', async () => {
    await typeOpened()
    refuses()
    // As the command does (./commands.ts): the store closes the dialog, and no door of the dialog is asked.
    act(() => useUI.getState().openDialog(null))
    await settled()
    standsOverIt()
    act(() => useUI.getState().openDialog(null))
    await settled()
    expect(shownIn()).toBeNull()
    expect(set.mock.calls).toEqual([[TYPED]])
    act(() => useUI.getState().openDialog('settings'))
    await draw()
    expect([status(), field().value]).toEqual([NOT_KEPT, TYPED])
  })

  it('a change that the server keeps as Settings closes: closed, with one try and no question', async () => {
    await typeOpened()
    await esc()
    expect([shownIn(), server.text]).toEqual([null, TYPED])
    expect(set.mock.calls).toEqual([[TYPED]])
  })

  it('a server that answers late: Settings waits, says nothing new for a blink and then that it keeps what was typed, and closes as the answer comes', async () => {
    vi.useFakeTimers()
    await typeOpened()
    const { keeps } = answersWhenTold()
    await esc()
    expect([shownIn(), footSays()]).toEqual(['settings', ''])
    act(() => void vi.advanceTimersByTime(SAYS_KEEPING_AFTER_MS))
    expect(footSays()).toBe(KEEPING)
    keeps()
    await settled()
    expect([shownIn(), server.text]).toEqual([null, TYPED])
  })

  it('a server that never answers: past the bound Settings stays and says "Not kept yet." over the text in the field', async () => {
    vi.useFakeTimers()
    await typeOpened()
    set.mockImplementation(() => new Promise<AgentStyleGuide>(() => {}))
    await esc()
    act(() => void vi.advanceTimersByTime(KEEP_BOUND_MS))
    await settled()
    standsOverIt(NOT_KEPT_YET)
    expect(footSays()).toBe('')
  })

  it('an answer that comes after the bound is still taken: the line says whose text it is, and Settings then closes with no second try', async () => {
    vi.useFakeTimers()
    await typeOpened()
    const { keeps } = answersWhenTold()
    await esc()
    act(() => void vi.advanceTimersByTime(KEEP_BOUND_MS))
    await settled()
    keeps()
    await settled()
    expect([status(), field().value, field().getAttribute('aria-invalid')]).toEqual([`Yours, kept as the file ${FILE}.`, TYPED, null])
    await esc()
    expect(shownIn()).toBeNull()
    expect(set.mock.calls).toEqual([[TYPED]])
  })

  it('Settings opened again by a door while the save of the first is on its way shows the typed text, and says "Not kept." over it where the server then refuses', async () => {
    await typeOpened()
    const { refusesIt } = answersWhenTold()
    act(() => useUI.getState().openDialog(null))
    await settled()
    act(() => openSettingsAt(AGENT_STYLE_PART_ID))
    await settled()
    expect(field().value).toBe(TYPED)
    refusesIt()
    await settled()
    standsOverIt()
    expect(set.mock.calls).toEqual([[TYPED]])
  })

  it('Settings opened again while the save is on its way, and the server keeps it: the text is in the field as the person\'s own', async () => {
    await typeOpened()
    const { keeps } = answersWhenTold()
    act(() => useUI.getState().openDialog(null))
    await settled()
    act(() => openSettingsAt(AGENT_STYLE_PART_ID))
    await settled()
    keeps()
    await settled()
    expect([status(), field().value, server.text]).toEqual([`Yours, kept as the file ${FILE}.`, TYPED, TYPED])
  })
})

describe('the style guide while a refusal stands, and answers that come out of their order', () => {
  const REFUSAL = 'The local Superglass server is not answering.'

  /** The heading closed over a typed text that the server refuses: it has opened again, with the sentence in sight. */
  const refusedBehindTheHeading = async (): Promise<void> => {
    await draw()
    set.mockImplementation(async () => {
      throw new AgentApiError('no-server', REFUSAL)
    })
    press()
    type('Kept for later.')
    press()
    await settle()
    expect(open()).toEqual(['true', false])
  }
  /** A server that takes each keep as it is asked and answers it when the row says so: the n-th by `answer(n)`. */
  const answersInTurn = (): ((nth: number) => Promise<void>) => {
    const answers: (() => void)[] = []
    set.mockImplementation((text: string | null) => {
      const holds = (server = { ...MINE, text: String(text) })
      return new Promise<AgentStyleGuide>((kept) => answers.push(() => kept(holds)))
    })
    return async (nth) => {
      act(() => answers[nth]())
      await settle()
      await settle()
    }
  }

  it('a second press on the heading while the refusal stands leaves it open, with "Not kept." in sight and nothing asked again', async () => {
    await refusedBehindTheHeading()
    press()
    await settle()
    expect(open()).toEqual(['true', false])
    expect(part().querySelector('[role="status"]')?.textContent).toBe(`Not kept. ${REFUSAL}`)
    expect(set.mock.calls).toEqual([['Kept for later.']])
  })

  it('the field entered again with nothing typed, then the heading pressed: it stays open while the refusal stands', async () => {
    await refusedBehindTheHeading()
    act(() => field().focus())
    press()
    await settle()
    expect(open()).toEqual(['true', false])
    expect(field().value).toBe('Kept for later.')
  })

  it('the text changed after a refusal and the heading pressed: it closes over the change, which the server then keeps', async () => {
    await refusedBehindTheHeading()
    set.mockImplementation(async (text: string | null) => (server = { ...MINE, text: String(text) }))
    type('Kept now.')
    press()
    await settle()
    expect([open(), server.text]).toEqual([['false', true], 'Kept now.'])
  })

  it('an answer that comes after more was typed leaves the field as it was typed, and the rest is sent when Settings closes', async () => {
    await drawOpen()
    const answer = answersInTurn()
    type('Green for every store.')
    await leave()
    type('Green for every store, red for every gate.')
    await answer(0)
    expect(field().value).toBe('Green for every store, red for every gate.')
    act(() => useUI.getState().openDialog(null))
    await settle()
    await settle()
    expect(set.mock.calls).toEqual([['Green for every store.'], ['Green for every store, red for every gate.']])
  })

  it('two keeps answered in the wrong order: the field holds the later text, as the server does, and says that it is kept', async () => {
    await drawOpen()
    const answer = answersInTurn()
    type('First text.')
    await leave()
    type('Second text.')
    await leave()
    await answer(1)
    await answer(0)
    expect([field().value, server.text]).toEqual(['Second text.', 'Second text.'])
    expect(said()).toContain(`Yours, kept as the file ${FILE}.`)
  })

  it('the text read as Settings opens that arrives after a keep was answered does not take the place of what was kept', async () => {
    await drawOpen()
    const answer = answersInTurn()
    type('Second text.')
    act(() => useUI.getState().openDialog(null))
    await settle()
    await settle()
    let arrives = (): void => {}
    asked.mockImplementation(() => new Promise<AgentStyleGuide>((read) => (arrives = () => read(OWN))))
    act(() => openSettingsAt(AGENT_STYLE_PART_ID))
    await settle()
    await answer(0)
    act(() => arrives())
    await settle()
    expect(field().value).toBe('Second text.')
  })
})
