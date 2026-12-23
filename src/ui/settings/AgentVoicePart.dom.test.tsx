// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { commandUnavailable, splitDefs } from '../../commands/meta'
import { getCommand, registerCommands, runCommand } from '../../commands/registry'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { OF_THIS_MACHINE, REMOTE_DEFAULT, standInVoice } from '../../voice/aloud/testing/standInVoice'
import type { ListedVoice } from '../../voice/aloud/testing/standInVoice'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { setAloud } from '../voice/aloudWay'
import { voiceCommands } from '../voice/commands'
import { voice } from '../voice/voice'
import { chooseVoice } from '../voice/voiceChoice'
import { ALOUD_HINT, ALOUD_TITLE, EVERY_VOICE_SHARES_ITS_NAME, NO_VOICE_HERE } from '../voice/words'
import { AGENT_STYLE_PART_ID } from './agentStyleWords'
import { AGENT_VOICE_PART_ID, AGENT_VOICE_TITLE, BROWSER_DEFAULT, HEAR_IT, HEARD_SENTENCE, moreVoices, NO_VOICE_MATCHES, NOT_HEARD, readsInstead, SEARCH_VOICES, VOICE_ROWS_MOST, VOICES_LIST } from './agentVoiceWords'
import { CONNECTIONS_PART_ID } from './connectionsWords'
import { SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'
import { DONE } from './words'

/**
 * The part "Read the agent's answers aloud" as Settings draws it on the tab "Agent": one line as the dialog opens (the
 * heading, the name of the voice that reads, the switch), and behind the heading the voices of this computer
 * with a search and "Hear it". The browser's voice is a stand-in that makes no sound: a row counts the lines it
 * was asked to say and how often it was silenced.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ALBA: ListedVoice = { name: 'Alba', lang: 'en-GB', localService: true, default: true, voiceURI: 'alba' }
const BRUNO: ListedVoice = { name: 'Bruno', lang: 'pt-BR', localService: true, default: false, voiceURI: 'bruno' }
const CHIARA: ListedVoice = { name: 'Chiara', lang: 'it-IT', localService: true, default: false, voiceURI: 'chiara' }
const REMOTE: ListedVoice = { ...REMOTE_DEFAULT, default: false }
/** A voice that is not made on this computer and bears the name and the language of `voice`. */
const remoteLike = (voice: ListedVoice): ListedVoice => ({ ...voice, localService: false, default: false, voiceURI: `far ${voice.voiceURI}` })
/** A copy of `voice` whose name throws as it is read. */
const unnamed = (voice: ListedVoice): ListedVoice =>
  Object.defineProperty({ ...voice }, 'name', {
    get: () => {
      throw new Error('refused')
    },
  })

const CHOSEN = 'superglass.voice.chosen'
let page: { host: HTMLDivElement; root: Root }
let kept: ReturnType<typeof memoryStorage>
let aloud: ReturnType<typeof standInVoice>['voice']
/** What watches whether the part's rows are in sight: the row tells it, as a browser does after it has drawn. */
let sights: Set<{ tell(): void }>

const part = () => document.querySelector<HTMLElement>(`[data-settings-part="${AGENT_VOICE_PART_ID}"]`)!
const line = () => part().querySelector<HTMLButtonElement>('.settings__part-head button')!
const rows = () => document.getElementById(line().getAttribute('aria-controls')!)!
const toggle = () => part().querySelector<HTMLInputElement>('[role="switch"]')!
const reads = () => part().querySelector('.settings__voice-reads')?.textContent
/** The line under the heading's line that says which voice reads in place of the chosen one: null where it is not said. */
const instead = () => part().querySelector('.settings__part-line [role="status"]')?.textContent ?? null
const field = () => rows().querySelector<HTMLInputElement>('input')
const list = () => rows().querySelector<HTMLElement>('[role="listbox"]')
const options = () => [...rows().querySelectorAll<HTMLElement>('[role="option"]')]
const said = () => options().map((row) => [...row.children].map((one) => one.textContent))
const marked = () => options().filter((row) => row.getAttribute('aria-selected') === 'true').map((row) => row.firstElementChild!.textContent)
const sayings = () => [...rows().querySelectorAll('[role="status"]')].map((one) => one.textContent).filter(Boolean)
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
const tab = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((one) => one.textContent === name)!
const press = (el: HTMLElement): void => act(() => el.click())
const look = (): void => act(() => sights.forEach((sight) => sight.tell()))
const key = (name: string): void => act(() => void list()!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })))

function type(text: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), text)
    field()!.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** Settings on the tab "Agent", as a person who opened it there. */
function openOnAgent(): void {
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
  press(tab('Agent'))
  look()
}

/** The heading's line pressed: the rows open, and the browser tells that they are in sight. */
function openRows(): void {
  press(line())
  look()
}

function lay(voices: ListedVoice[]): void {
  const standIn = standInVoice(voices)
  aloud = standIn.voice
  Object.assign(globalThis, standIn.page)
}

beforeEach(() => {
  kept = memoryStorage()
  vi.stubGlobal('localStorage', kept)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  // A browser of today answers a scroll with a promise.
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => Promise.resolve() as unknown as void)
  sights = new Set()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private watched: Element | null = null
      private readonly hears: (seen: Array<{ isIntersecting: boolean }>) => void
      constructor(hears: (seen: Array<{ isIntersecting: boolean }>) => void) {
        this.hears = hears
      }
      observe(watched: Element): void {
        this.watched = watched
        sights.add(this)
      }
      disconnect(): void {
        sights.delete(this)
      }
      tell(): void {
        this.hears([{ isIntersecting: !this.watched?.closest('[hidden]') }])
      }
    },
  )
  countWhatIsInThePageAsOnScreen()
  lay([REMOTE, ALBA, BRUNO, CHIARA])
  page = placeInPage()
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  act(() => setAloud(false))
  chooseVoice(null)
  Reflect.deleteProperty(globalThis, 'speechSynthesis')
  Reflect.deleteProperty(globalThis, 'SpeechSynthesisUtterance')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "Read the agent’s answers aloud" of Settings', () => {
  it('stands on the tab "Agent" between "Connections" and the style guide: one line as Settings opens, its heading the button that opens its rows, beside it the name of the voice that reads and the switch, off', () => {
    openOnAgent()
    expect(SETTINGS_PARTS.map((one) => one.id).slice(-4)).toEqual([CONNECTIONS_PART_ID, 'appHears', AGENT_VOICE_PART_ID, AGENT_STYLE_PART_ID])
    expect(part().querySelector('.settings__part-head')?.textContent).toBe(AGENT_VOICE_TITLE)
    expect(AGENT_VOICE_TITLE).toBe('Read the agent’s answers aloud')
    expect([line().type, line().getAttribute('aria-expanded'), rows().hidden]).toEqual(['button', 'false', true])
    expect(reads()).toBe('Alba')
    expect([toggle().getAttribute('aria-label'), toggle().checked, toggle().disabled]).toEqual([ALOUD_TITLE, false, false])
    expect(part().querySelector('.settings__part-line')?.contains(toggle())).toBe(true)
  })

  it('its heading says what the switch beside it turns: the words of the switch\'s own name, which are the title of the command', () => {
    openOnAgent()
    expect(line().textContent).toBe(toggle().getAttribute('aria-label'))
    expect(line().textContent).toBe(ALOUD_TITLE)
    expect(line().parentElement?.parentElement).toBe(toggle().closest('.settings__part-line'))
  })

  it('its switch is the row "Read the agent’s answers aloud" of the list of commands: turned in Settings the row is ticked and this browser keeps it; turned by the row, the switch of the open Settings follows', () => {
    registerCommands(splitDefs(voiceCommands()))
    const row = getCommand('voice.aloud')
    openOnAgent()
    press(toggle())
    expect([toggle().checked, row?.checked?.(), kept.getItem('superglass.voice.aloud')]).toEqual([true, true, 'on'])
    act(() => void runCommand('voice.aloud'))
    expect([toggle().checked, row?.checked?.(), kept.getItem('superglass.voice.aloud')]).toEqual([false, false, 'off'])
  })

  it('behind its heading: what the switch does, the field "Search voices", the list "Voices of this computer" with the browser’s default first and each voice by its name and its language, and "Hear it"; a remote voice is in no row', () => {
    openOnAgent()
    openRows()
    expect([line().getAttribute('aria-expanded'), rows().hidden]).toEqual(['true', false])
    expect(rows().querySelector('.settings__flag-whose')?.textContent).toBe(`${ALOUD_HINT}.`)
    expect([field()?.getAttribute('aria-label'), field()?.placeholder]).toEqual([SEARCH_VOICES, SEARCH_VOICES])
    expect([list()?.getAttribute('aria-label'), list()?.tabIndex]).toEqual([VOICES_LIST, 0])
    expect(said()).toEqual([
      [BROWSER_DEFAULT, 'Alba'],
      ['Alba', 'en-GB'],
      ['Bruno', 'pt-BR'],
      ['Chiara', 'it-IT'],
    ])
    expect(marked()).toEqual([BROWSER_DEFAULT])
    expect(rows().contains(button(HEAR_IT))).toBe(true)
    expect(sayings()).toEqual([])
    expect(aloud.asked).toEqual([])
  })

  it('letters typed into the field narrow the list to the rows that hold them in a name or a language, small and capital letters alike; the first row shows only where it matches; where none does it says "No voice matches."; an empty field shows all again', () => {
    openOnAgent()
    openRows()
    type('BR')
    expect(said()).toEqual([
      [BROWSER_DEFAULT, 'Alba'],
      ['Bruno', 'pt-BR'],
    ])
    type('it-')
    expect(said()).toEqual([['Chiara', 'it-IT']])
    type('alba')
    expect(said().map(([name]) => name)).toEqual([BROWSER_DEFAULT, 'Alba'])
    type('remote')
    expect([said(), list(), sayings()]).toEqual([[], null, [NO_VOICE_MATCHES]])
    type('')
    expect(said()).toHaveLength(4)
    expect(sayings()).toEqual([])
  })

  it('a press on a row chooses that voice: its name stands beside the heading at once, the row is marked and this browser keeps one key; the first row gives the choice back and nothing is kept; a pick says nothing', () => {
    openOnAgent()
    openRows()
    press(options()[2])
    expect([reads(), marked(), [...kept.items]]).toEqual(['Bruno', ['Bruno'], [[CHOSEN, 'bruno']]])
    expect(list()?.getAttribute('aria-activedescendant')).toBe(options()[2].id)
    press(options()[0])
    expect([reads(), marked(), [...kept.items]]).toEqual(['Alba', [BROWSER_DEFAULT], []])
    expect(aloud.asked).toEqual([])
  })

  it('the list is one stop of the Tab key, and Down, Up, End and Home move the choice in it, also among the rows that a search left', () => {
    openOnAgent()
    openRows()
    expect(options().map((row) => row.tabIndex)).toEqual([-1, -1, -1, -1])
    key('ArrowDown')
    expect(marked()).toEqual(['Alba'])
    key('End')
    expect([marked(), kept.getItem(CHOSEN)]).toEqual([['Chiara'], 'chiara'])
    key('ArrowDown')
    expect(marked()).toEqual(['Chiara'])
    key('ArrowUp')
    expect(marked()).toEqual(['Bruno'])
    key('Home')
    expect([marked(), kept.getItem(CHOSEN)]).toEqual([[BROWSER_DEFAULT], null])
    type('i')
    expect(said().map(([name]) => name)).toEqual(['Chiara'])
    key('ArrowDown')
    expect([marked(), reads()]).toEqual([['Chiara'], 'Chiara'])
  })

  it('"Hear it" says one sentence of the app in the voice that is chosen, with the switch off, and anew from its beginning at a second press; the button keeps its word, and the microphone’s sign is told nothing', () => {
    openOnAgent()
    openRows()
    press(options()[3])
    press(button(HEAR_IT))
    expect(aloud.asked).toEqual([{ text: HEARD_SENTENCE, voice: CHIARA }])
    expect(HEARD_SENTENCE).toBe('This voice reads the agent’s answers.')
    act(() => aloud.begin())
    expect([button(HEAR_IT).textContent, button(HEAR_IT).getAttribute('aria-disabled'), toggle().checked]).toEqual([HEAR_IT, null, false])
    expect(voice.store.getState().reading).toBeNull()
    press(button(HEAR_IT))
    expect([aloud.asked.map((one) => one.voice?.name), aloud.cancelled]).toEqual([['Chiara', 'Chiara'], 1])
    act(() => aloud.end())
    expect(sayings()).toEqual([])
  })

  it('says "This voice could not be heard." beside the button where the browser refuses the sentence and where the voice fails, until the next press or pick; nothing else changes', () => {
    openOnAgent()
    openRows()
    press(button(HEAR_IT))
    act(() => aloud.refuse())
    expect(sayings()).toEqual([NOT_HEARD])
    expect([button(HEAR_IT).textContent, reads(), marked()]).toEqual([HEAR_IT, 'Alba', [BROWSER_DEFAULT]])
    press(button(HEAR_IT))
    expect(sayings()).toEqual([])
    act(() => aloud.fail())
    expect(sayings()).toEqual([NOT_HEARD])
    press(options()[1])
    expect(sayings()).toEqual([])
  })

  it('says the line too where the browser refuses the sentence within the asking itself, and then has nothing to silence', () => {
    openOnAgent()
    openRows()
    const page = globalThis as unknown as { speechSynthesis: { speak(line: { onerror(event: { error: string }): void }): void } }
    page.speechSynthesis.speak = (line) => line.onerror({ error: 'not-allowed' })
    press(button(HEAR_IT))
    expect(sayings()).toEqual([NOT_HEARD])
    openRows()
    press(button(DONE))
    expect(aloud.cancelled).toBe(0)
  })

  describe('is silent at once, and says no line of a fault,', () => {
    /** The sentence is with the voice and has begun. */
    function hearing(): void {
      openOnAgent()
      openRows()
      press(button(HEAR_IT))
      act(() => aloud.begin())
      expect([aloud.asked.length, aloud.cancelled]).toEqual([1, 0])
    }

    it('when another voice is chosen', () => {
      hearing()
      press(options()[2])
      expect([aloud.cancelled, sayings()]).toEqual([1, []])
    })

    it('when the rows of the part are closed', () => {
      hearing()
      openRows()
      expect([rows().hidden, aloud.cancelled, sayings()]).toEqual([true, 1, []])
    })

    it('when another tab of Settings is shown', () => {
      hearing()
      press(tab('Look'))
      look()
      expect([aloud.cancelled, sayings()]).toEqual([1, []])
    })

    it('when Settings is closed, by "Done" and by any other way out of the dialog', () => {
      hearing()
      press(button(DONE))
      expect([document.querySelector('.settings'), aloud.cancelled]).toEqual([null, 1])
      openOnAgent()
      openRows()
      press(button(HEAR_IT))
      act(() => useUI.getState().openDialog(null))
      expect(aloud.cancelled).toBe(2)
    })

    it('when the page is hidden', () => {
      hearing()
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
      act(() => void document.dispatchEvent(new Event('visibilitychange')))
      expect([aloud.cancelled, sayings()]).toEqual([1, []])
    })

    it('and silences nothing while its sentence is not said: rows closed, a tab changed and Settings closed leave the voice alone', () => {
      openOnAgent()
      openRows()
      press(options()[1])
      openRows()
      press(tab('Look'))
      look()
      press(button(DONE))
      expect(aloud.cancelled).toBe(0)
    })
  })

  describe('asks the browser anew', () => {
    it.each([
      ['has no voice at all', [], NO_VOICE_HERE],
      ['lists remote voices alone', [REMOTE_DEFAULT, REMOTE], NO_VOICE_HERE],
      ['lists, beside remote voices, only voices that share their name and their language with one of them', [remoteLike(ALBA), ALBA, BRUNO, remoteLike(BRUNO)], EVERY_VOICE_SHARES_ITS_NAME],
      ['lists only voices of this computer whose name a remote voice bears in another language', [ALBA, { ...remoteLike(ALBA), lang: 'cy-GB' }], EVERY_VOICE_SHARES_ITS_NAME],
      ['lists, beside voices of this computer, a remote voice whose name throws as it is read', [ALBA, unnamed(REMOTE), BRUNO], NO_VOICE_HERE],
    ])('where it %s: the switch is greyed and keeps what was kept, no name stands beside the heading, the rows say so once, with no field, no list and no button, and the row of the list of commands is greyed for the same reason', (_which, voices, why) => {
      lay(voices)
      chooseVoice('bruno')
      act(() => setAloud(true))
      registerCommands(splitDefs(voiceCommands()))
      expect([getCommand('voice.aloud')?.enabled?.(), commandUnavailable('voice.aloud')]).toEqual([false, why])
      openOnAgent()
      expect([toggle().disabled, toggle().checked, toggle().title, reads(), instead()]).toEqual([true, true, why, '', null])
      openRows()
      expect(rows().textContent).toBe(why)
      expect(sayings()).toEqual([why])
      expect([field(), list(), button(HEAR_IT)]).toEqual([null, null, undefined])
    })

    it.each([
      [
        'throws as it is asked for its voices',
        () => {
          throw new Error('no voices')
        },
      ],
      ['lists only things that are no voice', () => [null, undefined, 7, 'Alba']],
    ])('where it %s: the tab "Agent" stands all the same, the switch is greyed, and the rows say once that there is no voice', (_which, getVoices) => {
      Object.assign((globalThis as unknown as { speechSynthesis: object }).speechSynthesis, { getVoices })
      openOnAgent()
      expect([tab('Agent').getAttribute('aria-selected'), toggle().disabled, reads()]).toEqual(['true', true, ''])
      openRows()
      expect(sayings()).toEqual([NO_VOICE_HERE])
      expect([field(), list(), button(HEAR_IT)]).toEqual([null, null, undefined])
    })

    it.each([
      ['speechSynthesis', new Error('refused')],
      ['speechSynthesis', 'refused'],
      ['SpeechSynthesisUtterance', new Error('refused')],
    ])('where the page’s %s throws as it is read: the tab "Agent" stands all the same, the switch is greyed, and the rows say once that there is no voice', (name, thrown) => {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get: () => {
          throw thrown
        },
      })
      openOnAgent()
      expect([tab('Agent').getAttribute('aria-selected'), toggle().disabled, reads()]).toEqual(['true', true, ''])
      openRows()
      expect(sayings()).toEqual([NO_VOICE_HERE])
      expect([field(), list(), button(HEAR_IT)]).toEqual([null, null, undefined])
    })

    it('a thing of the browser’s list that is no voice is passed over: the voices beside it have their rows, and the chosen one is heard', () => {
      lay([null, ALBA, 7, BRUNO, undefined] as unknown as ListedVoice[])
      openOnAgent()
      openRows()
      expect(said().map(([name]) => name)).toEqual([BROWSER_DEFAULT, 'Alba', 'Bruno'])
      press(options()[2])
      press(button(HEAR_IT))
      expect(aloud.asked).toEqual([{ text: HEARD_SENTENCE, voice: BRUNO }])
    })

    it('where there is no voice the greyed switch says why as its title, with the heading closed: the reason of the row of the list of commands; with a voice it has no title', () => {
      registerCommands(splitDefs(voiceCommands()))
      lay([])
      openOnAgent()
      expect([rows().hidden, toggle().disabled, toggle().getAttribute('title')]).toEqual([true, true, commandUnavailable('voice.aloud')])
      expect(toggle().title).toBe(NO_VOICE_HERE)
      aloud.voices = [ALBA]
      openRows()
      expect([toggle().disabled, toggle().getAttribute('title')]).toEqual([false, null])
    })

    it('as the rows open: a list that was empty as Settings opened is full then, with the name and the switch on the heading’s line', () => {
      lay([])
      openOnAgent()
      expect([toggle().disabled, reads()]).toEqual([true, ''])
      aloud.voices = [OF_THIS_MACHINE, BRUNO]
      openRows()
      expect([toggle().disabled, reads()]).toEqual([false, 'Machine'])
      expect(said().map(([name]) => name)).toEqual([BROWSER_DEFAULT, 'Machine', 'Bruno'])
    })

    it('as the rows open: a chosen voice that is gone from the list is passed over for the browser’s default, which is marked', () => {
      chooseVoice('bruno')
      openOnAgent()
      expect(reads()).toBe('Bruno')
      aloud.voices = [ALBA, { ...BRUNO, localService: false }, CHIARA]
      openRows()
      expect([reads(), marked(), said().map(([name]) => name)]).toEqual(['Alba', [BROWSER_DEFAULT], [BROWSER_DEFAULT, 'Alba', 'Chiara']])
    })

    it('as the rows open: a chosen voice that shares its name and its language with a remote voice by now is in no row and does not read; the browser’s default is marked and reads, and what was kept stays', () => {
      chooseVoice('bruno')
      openOnAgent()
      expect(reads()).toBe('Bruno')
      aloud.voices = [remoteLike(BRUNO), ALBA, BRUNO, CHIARA]
      openRows()
      expect([reads(), marked(), said().map(([name]) => name), kept.getItem(CHOSEN)]).toEqual(['Alba', [BROWSER_DEFAULT], [BROWSER_DEFAULT, 'Alba', 'Chiara'], 'bruno'])
      expect(instead()).toBe(readsInstead('Bruno', 'Alba').join(''))
      press(button(HEAR_IT))
      expect(aloud.asked).toEqual([{ text: HEARD_SENTENCE, voice: ALBA }])
    })

    it('as Settings opens: a chosen voice that is not offered for its name is named in one line under the heading’s line, with the voice that reads, the heading closed and the switch without a title; the line is gone when the choice reads again', () => {
      chooseVoice('bruno')
      aloud.voices = [ALBA, BRUNO, remoteLike(BRUNO)]
      openOnAgent()
      expect([rows().hidden, reads(), instead(), toggle().disabled, toggle().getAttribute('title')]).toEqual([true, 'Alba', 'Bruno shares its name with an online voice, so Alba reads instead.', false, null])
      expect(part().innerHTML).not.toContain('bruno')
      aloud.voices = [ALBA, BRUNO]
      openRows()
      expect([reads(), instead(), marked()]).toEqual(['Bruno', null, ['Bruno']])
    })

    it('answers the rows, the voice that reads and the voice that is not offered from one reading of the browser’s list: where the browser names its voices anew at each reading, the line under the heading and the name beside it are of one reading', () => {
      let readings = 0
      Object.defineProperty(aloud, 'voices', {
        get: () => {
          const bruno = { ...BRUNO, name: `Bruno ${++readings}` }
          return [{ ...ALBA, name: `Alba ${readings}` }, bruno, remoteLike(bruno)]
        },
      })
      chooseVoice('bruno')
      openOnAgent()
      for (const asking of [() => {}, openRows, () => press(button(HEAR_IT))]) {
        asking()
        const reading = reads()!.replace('Alba ', '')
        expect([reads(), instead()]).toEqual([`Alba ${reading}`, readsInstead(`Bruno ${reading}`, `Alba ${reading}`).join('')])
      }
    })

    it('the line of a chosen voice that is not offered is gone at once when another voice is picked, and what is kept is that voice', () => {
      chooseVoice('bruno')
      aloud.voices = [ALBA, BRUNO, remoteLike(BRUNO), CHIARA]
      openOnAgent()
      openRows()
      expect(instead()).toBe(readsInstead('Bruno', 'Alba').join(''))
      press(options()[2])
      expect([reads(), instead(), kept.getItem(CHOSEN)]).toEqual(['Chiara', null, 'chiara'])
    })

    it('a kept choice that names no voice made on this computer says nothing: a remote voice under that key, and a text that names no voice', () => {
      chooseVoice('bruno')
      aloud.voices = [ALBA, { ...BRUNO, localService: false }, CHIARA]
      openOnAgent()
      expect([reads(), instead()]).toEqual(['Alba', null])
      chooseVoice('a voice that was never listed')
      aloud.voices = [ALBA, BRUNO, remoteLike(BRUNO)]
      openRows()
      expect([reads(), instead()]).toEqual(['Alba', null])
    })

    it('at each press of "Hear it": a voice that left since the rows opened does not speak, and the default does', () => {
      chooseVoice('bruno')
      openOnAgent()
      openRows()
      aloud.voices = [ALBA]
      press(button(HEAR_IT))
      expect(aloud.asked).toEqual([{ text: HEARD_SENTENCE, voice: ALBA }])
      expect([reads(), marked()]).toEqual(['Alba', [BROWSER_DEFAULT]])
    })
  })
})

describe('the list of voices of the part "Read the agent’s answers aloud" of Settings', () => {
  /** `count` voices of this computer, the first of them the browser's default. */
  const many = (count: number): ListedVoice[] => Array.from({ length: count }, (_, at) => ({ name: `Voice ${at + 1}`, lang: at % 2 === 0 ? 'en-GB' : 'pt-BR', localService: true, default: at === 0, voiceURI: `voice ${at + 1}` }))
  /** The names of the rows of voices, without the browser's default. */
  const names = () => said().flatMap(([name]) => (name === BROWSER_DEFAULT ? [] : [name]))

  function openWith(voices: ListedVoice[]): void {
    lay(voices)
    openOnAgent()
    openRows()
  }

  it('says how many more voices there are in one sentence, with the figure as the app writes a number, for one voice too', () => {
    expect([moreVoices(4800), moreVoices(1)]).toEqual(['4,800 more voices. Type in Search voices to find one.', '1 more voice. Type in Search voices to find one.'])
    expect(moreVoices(4800)).toContain(SEARCH_VOICES)
  })

  it.each([
    [180, 180, []],
    [VOICE_ROWS_MOST, VOICE_ROWS_MOST, []],
    [VOICE_ROWS_MOST + 1, VOICE_ROWS_MOST, [moreVoices(1)]],
    [500, VOICE_ROWS_MOST, [moreVoices(500 - VOICE_ROWS_MOST)]],
    [5000, VOICE_ROWS_MOST, [moreVoices(5000 - VOICE_ROWS_MOST)]],
  ])('of %i voices draws %i rows after the browser’s default, in their order, and says under the list how many more there are only where voices have no row', (count, drawn, line) => {
    openWith(many(count))
    expect(said()[0]).toEqual([BROWSER_DEFAULT, 'Voice 1'])
    expect(names()).toEqual(many(drawn).map((voice) => voice.name))
    expect(sayings()).toEqual(line)
  })

  it('the field looks through every voice: letters that leave fewer voices than the bound draw them all and say no line, letters that leave more say how many of those have no row', () => {
    const voices = many(5000)
    openWith(voices)
    type('voice 4321')
    expect([said(), sayings()]).toEqual([[['Voice 4321', 'en-GB']], []])
    type('Voice 49')
    expect([names().length, names().at(-1), sayings()]).toEqual([111, 'Voice 4999', []])
    type('pt-br')
    expect([options().length, names()[0], sayings()]).toEqual([VOICE_ROWS_MOST, 'Voice 2', [moreVoices(2500 - VOICE_ROWS_MOST)]])
    type('')
    expect([options().length, sayings()]).toEqual([VOICE_ROWS_MOST + 1, [moreVoices(5000 - VOICE_ROWS_MOST)]])
  })

  it('a chosen voice far down the list has its row, marked, and the rows of voices are still as many as the bound', () => {
    chooseVoice('voice 4321')
    openWith(many(5000))
    expect([names().length, names().at(-2), names().at(-1), marked(), reads()]).toEqual([VOICE_ROWS_MOST, `Voice ${VOICE_ROWS_MOST - 1}`, 'Voice 4321', ['Voice 4321'], 'Voice 4321'])
    expect(list()?.getAttribute('aria-activedescendant')).toBe(options().at(-1)!.id)
    expect(sayings()).toEqual([moreVoices(5000 - VOICE_ROWS_MOST)])
  })

  it('Down, Up, Home and End move the choice among the rows that are drawn: End takes the last voice with a row, Down stays there, and Up from a voice far down takes the row before it', () => {
    chooseVoice('voice 450')
    openWith(many(500))
    key('ArrowUp')
    expect([marked(), names().at(-1)]).toEqual([[`Voice ${VOICE_ROWS_MOST - 1}`], `Voice ${VOICE_ROWS_MOST}`])
    key('End')
    expect([marked(), kept.getItem(CHOSEN)]).toEqual([[`Voice ${VOICE_ROWS_MOST}`], `voice ${VOICE_ROWS_MOST}`])
    key('ArrowDown')
    expect([marked(), options().length]).toEqual([[`Voice ${VOICE_ROWS_MOST}`], VOICE_ROWS_MOST + 1])
    key('Home')
    expect([marked(), kept.getItem(CHOSEN)]).toEqual([[BROWSER_DEFAULT], null])
  })

  describe('with a name of a voice that is markup, that holds marks of direction or that is 300 letters long', () => {
    /** Made from code points: markup with a quote that would end an attribute; marks of direction; 300 letters. */
    const MARKUP = String.fromCodePoint(34, 62, 60, 105, 109, 103, 32, 115, 114, 99, 61, 120, 32, 111, 110, 101, 114, 114, 111, 114, 61, 34, 120, 34, 62)
    const TURNED = String.fromCodePoint(0x202e, 65, 98, 108, 97, 0x2066, 0x200f)
    const LONG = String.fromCodePoint(86).concat(String.fromCodePoint(111).repeat(299))
    const named = (voiceNames: string[]): ListedVoice[] => voiceNames.map((name, at) => ({ name, lang: 'en-GB', localService: true, default: at === 0, voiceURI: `voice ${at}` }))
    const bubbles = () => [...document.querySelectorAll('[role="tooltip"]')]
    /** Every element of the part and of the bubbles: its kind with the names of its attributes, and what its attributes say. */
    const elements = () => [part(), ...bubbles()].flatMap((root) => [root, ...root.querySelectorAll('*')])
    const kinds = () => elements().map((one) => [one.tagName, ...one.getAttributeNames()].join(' '))
    const attributesSay = () => elements().flatMap((one) => one.getAttributeNames().map((name) => one.getAttribute(name)!))

    /** The pointer rests on a name that is cut, until its bubble is up. */
    function rest(name: Element): void {
      const enter = new MouseEvent('pointerover', { bubbles: true })
      Object.defineProperty(enter, 'pointerType', { value: 'mouse' })
      act(() => void name.dispatchEvent(enter))
      act(() => void vi.advanceTimersByTime(500))
    }

    afterEach(() => void vi.useRealTimers())

    it('the name is the text of its element and of its bubble to the letter, stands in no attribute, and makes the same elements with the same attributes as a plain name: beside the heading, after "Browser default", in a row and in the line of a voice that is not offered', () => {
      const plain = named(['Alba', 'Bruno', 'Chiara', 'Dora'])
      const hostile = named([MARKUP, TURNED, LONG, TURNED.concat(MARKUP)])
      const twins = (voices: ListedVoice[]): ListedVoice[] => [...voices, remoteLike(voices[3])]
      chooseVoice('voice 3')
      openWith(twins(plain))
      vi.useFakeTimers()
      vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(1)
      const cut = () => [...part().querySelectorAll('.settings__voice-reads, .settings__voice-name')]
      cut().forEach(rest)
      const wholeOf = (voices: ListedVoice[]) => [voices[0], voices[3], voices[0], voices[0], voices[0], voices[1], voices[2]].map((voice) => voice.name)
      expect(bubbles().map((one) => one.textContent)).toEqual(wholeOf(plain))
      const [plainKinds, plainSay] = [kinds(), attributesSay().length]

      // The browser names its voices anew, and the part asks again: the same places, their bubbles still up.
      aloud.voices = twins(hostile)
      press(button(HEAR_IT))
      expect(bubbles().map((one) => one.textContent)).toEqual(wholeOf(hostile))
      expect(said()).toEqual([[BROWSER_DEFAULT, MARKUP], [MARKUP, 'en-GB'], [TURNED, 'en-GB'], [LONG, 'en-GB']])
      expect([reads(), instead()]).toEqual([MARKUP, readsInstead(hostile[3].name, MARKUP).join('')])
      expect(options().map((row) => row.children.length)).toEqual([2, 2, 2, 2])
      expect([kinds(), attributesSay().length]).toEqual([plainKinds, plainSay])
      for (const name of [MARKUP, TURNED, LONG]) expect(attributesSay().filter((value) => value.includes(name.slice(0, 4)))).toEqual([])
      expect(document.querySelector('img')).toBeNull()
    })
  })
})
