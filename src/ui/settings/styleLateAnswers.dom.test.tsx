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
import { CLOSE_WITHOUT } from '../shapeOptions/words'
import { HOVER_DELAY } from '../kit/Tooltip'
import { AGENT_STYLE_TITLE, KEEP_THERE_WAITS, PUT_BACK_OWN, STYLE_CHANGED_SINCE } from './agentStyleWords'
import { resetGestures } from './choices'
import { forgetAskedPart } from './openAt'
import { SettingsDialog } from './SettingsDialog'
import { KEEP_BOUND_MS, NOT_KEPT_YET, useStyleHeld } from './styleDraftHeld'
import { DONE } from './words'

/**
 * The part "Agent's style guide" of Settings where the server answers late: a keep that is taken or refused
 * after its bound, after a newer keep, or after Settings closed. Each row counts the requests that reached the
 * stand-in for the server and reads what the page says; the clock is a made one.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const FILE = '/srv/plant/agent-style.md'
const APP_OWN: AgentStyleGuide = { text: 'Draw each line once.', own: true, most: 4000, file: FILE }
const TYPED = 'Grey for every conveyor.'
const TYPED_ON = 'Grey for every conveyor, amber for a buffer.'
const OTHERS = 'Written by the evening crew.'
const SAYS_NO = 'The stand-in has no room on its disk.'
const SAYS_NO_LATE = 'The stand-in gave the keep up.'
const WHOSE = `Yours, kept as the file ${FILE}.`
const OWN_SAYS = `This is the app’s own text. Change it, and yours is kept as the file ${FILE}.`
const CHANGED = `Not kept. ${STYLE_CHANGED_SINCE}`
const notKept = (says: string): string => `Not kept. ${says}`
const asFile = (text: string): AgentStyleGuide => ({ text, own: false, most: 4000, file: FILE })

/** A keep that reached the stand-in, and how the row has it answered. */
interface Keep {
  text: string | null
  taken: () => Promise<void>
  refused: (says: string) => Promise<void>
}

let page: { host: HTMLDivElement; root: Root }
/** What the stand-in's file holds. */
let file: AgentStyleGuide
/** Every keep that was asked for, in its order. */
let keeps: Keep[]
/** How often the stand-in was asked what it holds. */
let reads: number
/** What the stand-in does with a keep as it arrives: `holds` leaves it for the row to answer. */
let answers: 'takes' | 'refuses' | 'holds'
/** The readings that the stand-in holds back, where the row has it hold them. */
let heldReads: (() => void)[] | null

const part = () => document.querySelector<HTMLElement>(`section[aria-label="${AGENT_STYLE_TITLE}"]`)!
const field = () => part().querySelector<HTMLTextAreaElement>('textarea')!
const marked = () => field().getAttribute('aria-invalid') === 'true'
const statusLine = () => part().querySelector<HTMLElement>('[role="status"]')!
const status = () => statusLine().textContent
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
const greyed = (name: string) => button(name).getAttribute('aria-disabled') === 'true'
const choices = () => [KEEP_MINE, KEEP_THERE].map((name) => button(name)?.textContent)
const BOTH = [KEEP_MINE, KEEP_THERE]
const shownIn = () => useUI.getState().dialog
const texts = () => keeps.map((keep) => keep.text)
/** Lets every answer on its way arrive, and what the dialog does with it. */
const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 6; turn++) await act(async () => void (await Promise.resolve()))
}
const press = async (name: string): Promise<void> => {
  act(() => button(name).click())
  await settled()
}
/** Draws the dialog and shows the tab of the part. */
const draw = async (): Promise<void> => {
  act(() => page.root.render(<SettingsDialog />))
  act(() => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === 'Agent')!.click())
  await settled()
}
const type = (text: string): void =>
  act(() => {
    field().focus()
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field(), text)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
/** Settings opened with the tab of the part shown: a held text is in sight. */
const openInSight = async (): Promise<void> => {
  act(() => useUI.getState().openDialog('settings'))
  await draw()
}
/** Settings closed as its command closes it: no door of the dialog is asked. */
const byTheCommand = async (): Promise<void> => {
  act(() => useUI.getState().openDialog(null))
  await settled()
}
/** The field left, as a press elsewhere leaves it. */
const fieldLeft = async (): Promise<void> => {
  act(() => field().blur())
  await settled()
}
/** What the button is described by while a pointer rests on it: the words that a hover shows. */
const saidOnHover = (name: string): string | undefined => {
  act(() => void button(name).dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
  act(() => void vi.advanceTimersByTime(HOVER_DELAY))
  const by = button(name).getAttribute('aria-describedby')
  return by === null ? undefined : document.getElementById(by)?.textContent
}
const boundPasses = async (): Promise<void> => {
  act(() => void vi.advanceTimersByTime(KEEP_BOUND_MS))
  await settled()
}
const typedFirst = async (): Promise<void> => {
  await draw()
  act(() => part().querySelector<HTMLButtonElement>('.settings-fold__line')!.click())
  type(TYPED)
}
/** A text typed, refused and closed without: Settings is closed, the text is held, and the stand-in takes keeps again. */
const heldUnkept = async (): Promise<void> => {
  await typedFirst()
  answers = 'refuses'
  await press(DONE)
  await press(DONE)
  await press(CLOSE_WITHOUT)
  answers = 'takes'
}
/** That held text in sight again, over the file as it was. */
const heldInSight = async (): Promise<void> => {
  await heldUnkept()
  await openInSight()
}
/** That held text in sight again after another hand wrote the file: the part says so and offers the two choices. */
const heldOverChange = async (): Promise<void> => {
  await heldUnkept()
  file = asFile(OTHERS)
  await openInSight()
}
/** A text typed whose keep the stand-in holds past its bound, and Settings closed without it: that keep is still out. */
const olderKeepOut = async (): Promise<Keep> => {
  await typedFirst()
  answers = 'holds'
  await press(DONE)
  await boundPasses()
  await press(DONE)
  await press(CLOSE_WITHOUT)
  return keeps[0]
}
/** That keep still out, another hand wrote the file, and Settings opened on the sentence of the change. */
const olderKeepOutOverChange = async (): Promise<Keep> => {
  const older = await olderKeepOut()
  file = asFile(OTHERS)
  await openInSight()
  return older
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas for the pictures of the other parts.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  useStyleHeld.setState(useStyleHeld.getInitialState())
  file = APP_OWN
  keeps = []
  reads = 0
  answers = 'takes'
  heldReads = null
  vi.spyOn(agentApi, 'style').mockImplementation(() => {
    reads++
    return new Promise<AgentStyleGuide>((says) => {
      if (heldReads) heldReads.push(() => says(file))
      else says(file)
    })
  })
  vi.spyOn(agentApi, 'setStyle').mockImplementation(
    (text) =>
      new Promise<AgentStyleGuide>((take, refuse) => {
        const write = (): void => take((file = text === null ? APP_OWN : asFile(text)))
        const fail = (says: string): void => refuse(new AgentApiError('no-server', says))
        keeps.push({
          text,
          taken: async () => {
            act(write)
            await settled()
          },
          refused: async (says) => {
            act(() => fail(says))
            await settled()
          },
        })
        if (answers === 'takes') write()
        if (answers === 'refuses') fail(SAYS_NO)
      }),
  )
  act(() => resetGestures())
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
})

afterEach(async () => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  await settled()
  forgetAskedPart()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('the line under the field where two keeps of one text are answered out of their order', () => {
  it('the newer keep refused and the older then taken: the line says whose text the file holds, the field is not marked, and one press on Done closes', async () => {
    const older = await olderKeepOutOverChange()
    expect([status(), choices()]).toEqual([CHANGED, BOTH])
    await press(KEEP_MINE)
    await keeps[1].refused(SAYS_NO_LATE)
    expect([status(), marked()]).toEqual([notKept(SAYS_NO_LATE), true])
    await older.taken()
    expect([status(), marked(), field().value, file.text]).toEqual([WHOSE, false, TYPED, TYPED])
    await press(DONE)
    expect([shownIn(), texts(), reads]).toEqual([null, [TYPED, TYPED], 2])
  })

  it('the older keep taken while the newer is out, and the newer then refused: the line says whose text the file holds at both steps, and one press on Done closes', async () => {
    const older = await olderKeepOutOverChange()
    await press(KEEP_MINE)
    await older.taken()
    expect([status(), marked(), field().value, file.text]).toEqual([WHOSE, false, TYPED, TYPED])
    await keeps[1].refused(SAYS_NO_LATE)
    expect([status(), marked(), field().value, file.text]).toEqual([WHOSE, false, TYPED, TYPED])
    await press(DONE)
    expect([shownIn(), texts(), reads]).toEqual([null, [TYPED, TYPED], 2])
  })
})

describe('the two choices pressed in one task, with no drawing between the presses', () => {
  /** Both buttons as the last drawing left them, pressed one after the other before the page is drawn again. */
  const pressedTogether = async (first: string, second: string): Promise<void> => {
    const [one, other] = [button(first), button(second)]
    act(() => {
      one.click()
      other.click()
    })
    await settled()
  }

  it(`"${KEEP_MINE}" and then "${KEEP_THERE}": one keep is asked for and the typed text stays in the field`, async () => {
    await heldOverChange()
    answers = 'holds'
    await pressedTogether(KEEP_MINE, KEEP_THERE)
    expect([texts(), field().value, useStyleHeld.getState().draft, reads]).toEqual([[TYPED, TYPED], TYPED, TYPED, 2])
  })

  it(`"${KEEP_THERE}" and then "${KEEP_MINE}": no keep is asked for and the field holds the text of the file`, async () => {
    await heldOverChange()
    await pressedTogether(KEEP_THERE, KEEP_MINE)
    expect([texts(), field().value, file.text, reads]).toEqual([[TYPED], OTHERS, OTHERS, 2])
  })
})

describe(`"${KEEP_THERE}" while a keep of the typed text is out past its bound`, () => {
  it('rests, greyed, and a press changes nothing; that keep taken late, the line says that the typed text is kept as the file', async () => {
    const older = await olderKeepOutOverChange()
    expect([status(), greyed(KEEP_MINE), greyed(KEEP_THERE)]).toEqual([CHANGED, false, true])
    await press(KEEP_THERE)
    expect([field().value, status(), texts()]).toEqual([TYPED, CHANGED, [TYPED]])
    await older.taken()
    expect([status(), marked(), field().value, file.text, texts(), reads]).toEqual([WHOSE, false, TYPED, TYPED, [TYPED], 2])
  })

  it('that keep refused late: the line says its sentence, both choices stand, and the press then takes the text of the file', async () => {
    const older = await olderKeepOutOverChange()
    await press(KEEP_THERE)
    await older.refused(SAYS_NO_LATE)
    expect([status(), choices(), greyed(KEEP_THERE), field().value]).toEqual([notKept(SAYS_NO_LATE), BOTH, false, TYPED])
    await press(KEEP_THERE)
    expect([field().value, marked(), file.text, texts(), reads]).toEqual([OTHERS, false, OTHERS, [TYPED], 2])
  })
})

describe(`a closing while "${PUT_BACK_OWN}" is on its way, pressed over a held text in sight`, () => {
  /** The held text in sight and the button pressed: the stand-in holds its answer. */
  const ownAskedBack = async (): Promise<Keep> => {
    await heldInSight()
    answers = 'holds'
    await press(PUT_BACK_OWN)
    return keeps[1]
  }
  const NO_MORE = [TYPED, null]

  it('Done waits for that keep and sends nothing; the keep taken, Settings closes and the file and the field hold the app\'s own text', async () => {
    const own = await ownAskedBack()
    await press(DONE)
    expect([shownIn(), texts()]).toEqual(['settings', NO_MORE])
    await own.taken()
    expect([shownIn(), file.text, texts()]).toEqual([null, APP_OWN.text, NO_MORE])
    await openInSight()
    expect([field().value, marked(), texts(), reads]).toEqual([APP_OWN.text, false, NO_MORE, 3])
  })

  it('Done waits for that keep; the keep refused, Settings stays with the typed text in the field, said as not kept', async () => {
    const own = await ownAskedBack()
    await press(DONE)
    await own.refused(SAYS_NO_LATE)
    expect([shownIn(), field().value, marked(), status(), texts(), reads]).toEqual(['settings', TYPED, true, notKept(SAYS_NO_LATE), NO_MORE, 2])
  })

  it('the command closes at once and sends nothing; the keep taken, the next opening shows the app\'s own text', async () => {
    const own = await ownAskedBack()
    await byTheCommand()
    expect([shownIn(), texts()]).toEqual([null, NO_MORE])
    await own.taken()
    await openInSight()
    expect([file.text, field().value, marked(), texts(), reads]).toEqual([APP_OWN.text, APP_OWN.text, false, NO_MORE, 3])
  })

  it('the command closes at once and sends nothing; the keep refused, the next opening shows the typed text, said as not kept', async () => {
    const own = await ownAskedBack()
    await byTheCommand()
    await own.refused(SAYS_NO_LATE)
    await openInSight()
    expect([file.text, field().value, marked(), status(), texts(), reads]).toEqual([APP_OWN.text, TYPED, true, notKept(SAYS_NO_LATE), NO_MORE, 3])
  })

  it(`"${CLOSE_WITHOUT}" closes and sends nothing`, async () => {
    await olderKeepOut()
    await openInSight()
    await press(DONE)
    await press(DONE)
    await press(PUT_BACK_OWN)
    await press(CLOSE_WITHOUT)
    expect([shownIn(), texts(), reads]).toEqual([null, NO_MORE, 2])
    await keeps[1].taken()
    await openInSight()
    expect([file.text, field().value, marked(), texts()]).toEqual([APP_OWN.text, APP_OWN.text, false, NO_MORE])
  })

  it('the server asked by Done before the press answers while that keep is out: nothing is sent', async () => {
    await heldInSight()
    answers = 'holds'
    heldReads = []
    await press(DONE)
    await press(PUT_BACK_OWN)
    act(() => heldReads!.forEach((says) => says()))
    await settled()
    expect([shownIn(), texts(), reads]).toEqual(['settings', NO_MORE, 3])
    await keeps[1].taken()
    expect([shownIn(), file.text, texts()]).toEqual([null, APP_OWN.text, NO_MORE])
  })

  it('a text typed after the press is a new text: Done sends it, once', async () => {
    await ownAskedBack()
    type(TYPED_ON)
    await press(DONE)
    expect([texts(), reads]).toEqual([[TYPED, null, TYPED_ON], 2])
  })
})

describe(`"${PUT_BACK_OWN}" taken late, after a later keep of the typed text was refused`, () => {
  it('the typed text stays in the field, marked, and is not said to be kept; closed over, the next opening says that the file changed and offers both choices', async () => {
    await heldOverChange()
    answers = 'holds'
    await press(PUT_BACK_OWN)
    await boundPasses()
    expect([status(), greyed(KEEP_MINE), greyed(KEEP_THERE)]).toEqual([NOT_KEPT_YET, false, false])
    await press(KEEP_MINE)
    await keeps[2].refused(SAYS_NO_LATE)
    await keeps[1].taken()
    expect([file.text, field().value, marked(), useStyleHeld.getState().draft, status()]).toEqual([APP_OWN.text, TYPED, true, TYPED, notKept(SAYS_NO_LATE)])
    await byTheCommand()
    await openInSight()
    expect([status(), choices(), field().value, texts(), reads]).toEqual([CHANGED, BOTH, TYPED, [TYPED, null, TYPED], 3])
  })
})

describe(`a text typed after the press on "${PUT_BACK_OWN}", while that keep is out`, () => {
  /** A text kept as the file, the button pressed and its answer held, and more typed in the field. */
  const typedAfterThePress = async (): Promise<Keep> => {
    await typedFirst()
    await fieldLeft()
    answers = 'holds'
    await press(PUT_BACK_OWN)
    type(TYPED_ON)
    return keeps[1]
  }
  const NOT_SENT = [TYPED, null]

  it('stays in the field when that keep is taken, and Done sends it, once', async () => {
    const own = await typedAfterThePress()
    await own.taken()
    expect([file.text, field().value, useStyleHeld.getState().draft, marked(), status(), texts()]).toEqual([APP_OWN.text, TYPED_ON, TYPED_ON, false, OWN_SAYS, NOT_SENT])
    answers = 'takes'
    await press(DONE)
    expect([shownIn(), file.text, texts(), reads]).toEqual([null, TYPED_ON, [...NOT_SENT, TYPED_ON], 1])
  })

  it('past the bound it is said to be not kept yet; that keep taken, it stays, and the field left sends it, once', async () => {
    const own = await typedAfterThePress()
    await boundPasses()
    expect([status(), marked(), field().value]).toEqual([NOT_KEPT_YET, true, TYPED_ON])
    await own.taken()
    expect([file.text, field().value, marked(), status(), texts()]).toEqual([APP_OWN.text, TYPED_ON, false, OWN_SAYS, NOT_SENT])
    answers = 'takes'
    await fieldLeft()
    expect([file.text, field().value, status(), texts(), reads]).toEqual([TYPED_ON, TYPED_ON, WHOSE, [...NOT_SENT, TYPED_ON], 1])
  })
})

describe(`"${PUT_BACK_OWN}" pressed again over what was typed since, while the first press is still out`, () => {
  it('no closing sends the typed text behind it, and that keep taken late leaves the app\'s own text in the file and the field', async () => {
    await heldInSight()
    answers = 'holds'
    await press(PUT_BACK_OWN)
    type(TYPED_ON)
    await boundPasses()
    await fieldLeft()
    await press(PUT_BACK_OWN)
    await byTheCommand()
    await openInSight()
    await press(DONE)
    expect([shownIn(), field().value, texts()]).toEqual(['settings', TYPED_ON, [TYPED, null]])
    await keeps[1].taken()
    expect([file.text, field().value, marked(), texts(), reads]).toEqual([APP_OWN.text, APP_OWN.text, false, [TYPED, null], 3])
  })
})

describe(`"${KEEP_THERE}" after "${PUT_BACK_OWN}" was refused, while the older keep of the typed text is out`, () => {
  /** The older keep of the typed text out over a changed file, and the app's own asked back and refused at once. */
  const ownRefusedOverOlder = async (): Promise<Keep> => {
    const older = await olderKeepOutOverChange()
    answers = 'refuses'
    await press(PUT_BACK_OWN)
    return older
  }
  const BOTH_ASKED = [TYPED, null]

  it('rests, greyed, and a press changes nothing; the older keep taken late, the line says that the typed text is kept as the file', async () => {
    const older = await ownRefusedOverOlder()
    expect([status(), choices(), greyed(KEEP_MINE), greyed(KEEP_THERE)]).toEqual([notKept(SAYS_NO), BOTH, false, true])
    await press(KEEP_THERE)
    expect([field().value, texts()]).toEqual([TYPED, BOTH_ASKED])
    await older.taken()
    expect([status(), marked(), field().value, file.text, texts(), reads]).toEqual([WHOSE, false, TYPED, TYPED, BOTH_ASKED, 2])
  })

  it('the older keep refused late: the button is live again, and the press takes the text of the file', async () => {
    const older = await ownRefusedOverOlder()
    await older.refused(SAYS_NO_LATE)
    expect([choices(), greyed(KEEP_THERE)]).toEqual([BOTH, false])
    await press(KEEP_THERE)
    expect([field().value, marked(), file.text, texts(), reads]).toEqual([OTHERS, false, OTHERS, BOTH_ASKED, 2])
  })
})

describe('a text taken while a refusal of an earlier text is said', () => {
  it(`the later text kept while "${PUT_BACK_OWN}" is out: the line says whose text the file holds`, async () => {
    await typedFirst()
    answers = 'refuses'
    await fieldLeft()
    expect([status(), marked()]).toEqual([notKept(SAYS_NO), true])
    answers = 'holds'
    type(TYPED_ON)
    await fieldLeft()
    await press(PUT_BACK_OWN)
    await keeps[1].taken()
    expect([status(), marked(), field().value, file.text, texts()]).toEqual([WHOSE, false, TYPED_ON, TYPED_ON, [TYPED, TYPED_ON, null]])
  })
})

describe(`"${KEEP_THERE}" says why it rests`, () => {
  it('greyed while a keep of the typed text is out: the pointer on it shows the reason, and the button is described by it', async () => {
    await olderKeepOutOverChange()
    expect([greyed(KEEP_THERE), saidOnHover(KEEP_THERE)]).toEqual([true, KEEP_THERE_WAITS])
  })

  it('live: the pointer on it shows nothing', async () => {
    await heldOverChange()
    expect([greyed(KEEP_THERE), saidOnHover(KEEP_THERE)]).toEqual([false, undefined])
  })
})

describe('the line under the field', () => {
  const NOT_KEPT_CLASS = 'settings__flag-not-kept'

  it('bears the class of a refusal while it says one, and not while it says whose text the field shows', async () => {
    await typedFirst()
    expect(statusLine().classList.contains(NOT_KEPT_CLASS)).toBe(false)
    answers = 'refuses'
    await press(DONE)
    expect([status(), statusLine().classList.contains(NOT_KEPT_CLASS)]).toEqual([notKept(SAYS_NO), true])
    answers = 'takes'
    type(TYPED_ON)
    act(() => field().blur())
    await settled()
    expect([status(), statusLine().classList.contains(NOT_KEPT_CLASS)]).toEqual([WHOSE, false])
  })
})
