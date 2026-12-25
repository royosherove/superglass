// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import type { ReactNode } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FIND_A_COMMAND, helpCommands } from '../../commands/defs/help'
import { commandUnavailable, splitDefs } from '../../commands/meta'
import { allCommands, getCommand, registerCommands, runCommand } from '../../commands/registry'
import { useRemote } from '../../remote/status'
import { room } from '../../scene/stageRoom/room'
import type { Placed } from '../../stageRoom'
import { useUI } from '../../store/uiStore'
import { OF_THIS_MACHINE, REMOTE_DEFAULT, standInVoice } from '../../voice/aloud/testing/standInVoice'
import { agent } from '../agent/agent'
import { beginTurn, emptyChat } from '../agent/chat'
import { Composer } from '../agent/Composer'
import { Dialog } from '../kit/Dialog'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { HEARS_PART_ID } from '../settings/hearsWords'
import { askedPart } from '../settings/openAt'
import { setAloud } from './aloudWay'
import { LISTEN, voiceCommands } from './commands'
import { trial } from './hearing/here'
import { sendWay, setSendWay } from './sendWay'
import { VoiceOnStage } from './VoiceOnStage'
import { voice } from './voice'
import { chooseVoice } from './voiceChoice'
import { FAULT, GOES_ON_AFTER_LIST, HEARING_TITLE, LISTENING, LISTENING_HINT, listenHint, NO_BOX, NO_PAUSE, PAUSED, PAUSED_BY_DIALOG, SAY_SEND_IT, SEND_ONLY_ON_SAY, STOP_LISTENING } from './words'

let host: HTMLDivElement
let root: Root

const OFF = voice.store.getState()
const draw = (what: React.ReactNode): void => act(() => root.render(what))
const set = (part: Partial<typeof OFF>): void => act(() => voice.store.setState(part))
const sign = (): HTMLElement | null => host.querySelector('[data-voice-sign]')

beforeEach(() => {
  useRemote.setState({ documentId: 'checkout' })
  useUI.setState({ appMode: 'factory', sidePanel: 'agent', showUI: true, presenting: false, exporting: false, dialog: null })
  agent.store.setState({ drafts: {}, chats: {}, service: 'ready' })
  ;({ host, root } = placeInPage())
})

afterEach(() => {
  takeOutOfPage({ host, root })
  act(() => voice.store.setState(OFF, true))
  act(() => setSendWay('pause'))
  useRemote.setState({ documentId: null })
})

describe('the short form of the sign', () => {
  const brief = (): string | null | undefined => sign()?.querySelector('.voice-sign__brief')?.textContent

  it.each<[string, Partial<typeof OFF>, string]>([
    ['it listens', { mic: 'on' }, 'Listening'],
    ['a person speaks', { mic: 'on', stretch: 'speaking', speakingSince: 0, soFar: 'add a gate after the builder' }, 'Listening'],
    ['the words are written down', { mic: 'on', stretch: 'writing', heard: { words: 'add a gate after the builder', struck: false }, holding: true }, 'Listening'],
    ['the agent works', { mic: 'on', agentWorking: true, spokenTurn: { working: true, line: '' } }, 'Listening'],
    ['the agent has answered', { mic: 'on', spokenTurn: { working: false, line: 'Added Gate after Builder.' } }, 'Listening'],
    ['it was too loud for a pause', { mic: 'on', noPause: 'too-loud' }, 'Listening'],
    ['the browser is asked', { mic: 'opening' }, 'Waiting'],
    ['the page was hidden', { mic: 'paused' }, 'Paused'],
    ['a fault ended it', { mic: 'off', fault: 'nothing-answers', faultInSign: true }, 'Mic off'],
  ])('takes its size from the same two words while %s, says the microphone in a word and has one button that stops', (_when, state, word) => {
    draw(<VoiceOnStage />)
    set(state)
    expect(sign()?.dataset.voiceShortSize).toBe(LISTENING)
    const stops = [...sign()!.querySelectorAll<HTMLElement>('[data-voice-stop]')]
    expect(stops.map((stop) => stop.querySelector<HTMLElement>('.voice-sign__stop')?.dataset.voiceShortSize)).toEqual([STOP_LISTENING])
    expect(brief()).toBe(word)
    expect(sign()?.querySelector('.voice-sign__brief')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('carries one line that is there before a word is said, then the last words heard and what becomes of them; a screen reader has them from the sign’s status', () => {
    const line = (): Element | null | undefined => sign()?.querySelector('[data-voice-line]')
    draw(<VoiceOnStage />)
    set({ mic: 'on' })
    expect(line()?.textContent).toBe('')
    expect(line()?.getAttribute('aria-hidden')).toBe('true')
    set({ heard: { words: 'add a gate after the builder', struck: false }, holding: true })
    expect([...line()!.children].map((part) => [part.className, part.textContent])).toEqual([
      ['voice-sign__line-words', '“add a gate after the builder”'],
      ['voice-sign__line-then', 'Sends in a moment.'],
    ])
    set({ heard: { words: 'add a gate after the builder', struck: true }, holding: false, says: 'A dialog is open: not sent.' })
    expect(line()?.querySelector('.voice-sign__line-words')?.hasAttribute('data-voice-struck')).toBe(true)
  })
})

describe('the sign of the microphone', () => {
  it('is on the page for as long as a track is open or being asked for, and at no other time', () => {
    draw(<VoiceOnStage />)
    expect(sign()).toBeNull()
    set({ mic: 'checking' })
    expect(sign()).toBeNull()
    set({ mic: 'opening' })
    expect(sign()?.textContent).toContain('Waiting for your browser to allow the microphone')
    set({ mic: 'on' })
    expect(sign()?.querySelector('.voice-sign__state')?.textContent).toBe('Listening')
    expect([...sign()!.querySelectorAll('button')].map((button) => button.textContent)).toEqual(['Stop listening'])
    set({ mic: 'off' })
    expect(sign()).toBeNull()
  })

  it('stays while presenting and with the interface hidden, and is in no picture and no clip', () => {
    draw(<VoiceOnStage />)
    set({ mic: 'on' })
    act(() => useUI.setState({ presenting: true, showUI: false }))
    expect(sign()).not.toBeNull()
    act(() => useUI.setState({ exporting: true }))
    expect(sign()).toBeNull()
  })

  it('says that it is paused, with no lit dot and the button unlit, after a hidden page it could not come back from by itself', () => {
    draw(
      <>
        <VoiceOnStage />
        <Composer diagram="checkout" working={false} blocked={null} />
      </>,
    )
    set({ mic: 'paused' })
    expect(sign()?.querySelector('.voice-sign__state')?.textContent).toBe('Paused: press the microphone to go on')
    expect(sign()?.querySelector('.voice-sign__dot')).toBeNull()
    expect(host.querySelector('[data-voice-mic]')?.getAttribute('aria-pressed')).toBe('false')
  })

  it('takes no keyboard: its buttons are for a pointer', () => {
    draw(<VoiceOnStage />)
    set({ mic: 'on', agentWorking: true })
    const buttons = [...sign()!.querySelectorAll('button')]
    expect(buttons.map((button) => button.textContent)).toEqual(['Stop listening', 'Stop the agent'])
    expect(buttons.every((button) => button.tabIndex === -1)).toBe(true)
  })

  it('shows the words heard, struck when they were not taken, and what became of them', () => {
    draw(<VoiceOnStage />)
    set({ mic: 'on', heard: { words: 'add a gate', struck: true }, says: 'A dialog is open: not sent.' })
    expect(sign()?.querySelector('[data-voice-struck]')?.textContent).toBe('“add a gate”')
    expect(sign()?.textContent).toContain('A dialog is open: not sent.')
    set({ heard: { words: 'add a gate', struck: false }, says: null, holding: true, stretch: 'writing' })
    expect(sign()?.querySelector('[data-voice-struck]')).toBeNull()
    expect(sign()?.querySelector('.voice-sign__state')?.textContent).toBe('Writing it down…')
    expect(sign()?.textContent).toContain('Sends in a moment.')
  })

  it('says that no pause comes on a line of its own, beside the words heard', () => {
    draw(<VoiceOnStage />)
    set({ mic: 'on', heard: { words: 'the second part', struck: false }, noPause: 'too-loud' })
    expect(sign()?.querySelector('[data-voice-no-pause]')?.textContent).toBe(NO_PAUSE['too-loud'])
    expect(sign()?.querySelector('.voice-sign__words')?.textContent).toBe('“the second part”')
  })

  it('speaks for the chat only where the chat is off the page', () => {
    draw(<VoiceOnStage />)
    set({ mic: 'on', spokenTurn: { working: false, line: 'Added Gate after Builder.' } })
    expect(sign()?.querySelector('[data-voice-agent]')).toBeNull()
    act(() => useUI.setState({ sidePanel: 'design' }))
    expect(sign()?.querySelector('[data-voice-agent]')?.textContent).toBe('Added Gate after Builder.')
    set({ spokenTurn: { working: true, line: '' } })
    expect(sign()?.querySelector('[data-voice-agent]')).toBeNull()
  })

  it('says that the agent works only while someone presents, where the sign of an agent at work is not on the stage: at a desk it says what the microphone does', () => {
    const says = () => [sign()?.querySelector('.voice-sign__brief')?.textContent, sign()?.querySelector('[data-voice-agent]')?.textContent ?? null]
    draw(<VoiceOnStage />)
    act(() => useUI.setState({ sidePanel: 'design' }))
    set({ mic: 'on', agentWorking: true, spokenTurn: { working: true, line: '' } })
    expect(says()).toEqual(['Listening', null])
    act(() => useUI.setState({ presenting: true }))
    expect(says()).toEqual(['Working', 'Working'])
    act(() => useUI.setState({ presenting: false }))
    expect(says()).toEqual(['Listening', null])
  })

  it('stays after a fault, with its sentence, the way to "How the app hears" (by the pointer and by the list’s key) and a way to close it', () => {
    registerCommands(splitDefs(helpCommands().filter((command) => command.id === FIND_A_COMMAND)))
    draw(<VoiceOnStage />)
    set({ mic: 'off', fault: 'nothing-answers', faultInSign: true })
    expect(sign()?.textContent).toContain(FAULT['nothing-answers'])
    expect([...sign()!.querySelectorAll('button')].map((button) => button.textContent)).toEqual([HEARING_TITLE, 'Close'])
    expect(sign()?.querySelector('.voice-sign__hint')?.textContent).toMatch(/^or press .+ and type “how the app hears”$/)
    act(() => [...sign()!.querySelectorAll('button')].at(-1)!.click())
    expect(sign()).toBeNull()
    // The way to "How the app hears" answers the sentence: Settings opens at that part and the sentence leaves the sign and the box.
    set({ mic: 'off', fault: 'nothing-answers', faultInSign: true })
    act(() => sign()!.querySelector<HTMLElement>('[data-voice-hearing]')!.click())
    expect([useUI.getState().dialog, askedPart()]).toEqual(['settings', HEARS_PART_ID])
    expect(sign()).toBeNull()
    expect(voice.store.getState().fault).toBeNull()
  })

  it('after a fault is closed by Esc from wherever the keyboard is; Esc turns no listening microphone off', () => {
    const esc = (): void => act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    draw(<VoiceOnStage />)
    set({ mic: 'on' })
    esc()
    expect(sign()?.dataset.voiceSign).toBe('on')
    set({ mic: 'off', fault: 'nothing-answers', faultInSign: true })
    esc()
    expect(sign()).toBeNull()
    expect(voice.store.getState()).toMatchObject({ fault: null, faultInSign: false })
  })

  it('wears the mark of a room while presenting, by which its words take the plate’s size, and at a desk does not', () => {
    draw(<VoiceOnStage />)
    set({ mic: 'on' })
    expect(sign()?.hasAttribute('data-voice-room')).toBe(false)
    act(() => useUI.setState({ presenting: true, showUI: false }))
    expect(sign()?.hasAttribute('data-voice-room')).toBe(true)
    // The sentence before the browser's question is the sign's too.
    set({ mic: 'asking', about: { way: 'whisper', where: 'this machine', answers: true } })
    expect(host.querySelector('[data-voice-asking]')?.hasAttribute('data-voice-room')).toBe(true)
  })

  it('at a desk stands in one place, whatever it says, which it says to the stage’s room as the sign of what the app hears; while presenting it stands by itself', () => {
    registerCommands(splitDefs(helpCommands().filter((command) => command.id === FIND_A_COMMAND)))
    draw(<VoiceOnStage />)
    const place = (): HTMLElement | null => host.querySelector('.voice-place')
    expect(place()).toBeNull()
    const states: Partial<typeof OFF>[] = [
      { mic: 'asking', about: { way: 'whisper', where: 'this machine', answers: true } },
      { mic: 'on' },
      { mic: 'paused' },
      { mic: 'off', fault: 'nothing-answers', faultInSign: true },
    ]
    for (const state of states) {
      set(state)
      expect(place()?.querySelector('.voice-sign')).not.toBeNull()
      expect(place()?.dataset.room).toBe('voice-sign')
    }
    set({ mic: 'on' })
    act(() => useUI.setState({ presenting: true }))
    expect(sign()).not.toBeNull()
    expect(place()).toBeNull()
  })

  it('says to the stage’s room that it stands at the top of the left edge, and is tried along the top edge where the left has no clear place', () => {
    const declare = vi.spyOn(room, 'declare')
    draw(<VoiceOnStage />)
    set({ mic: 'on' })
    expect(declare.mock.calls.at(-1)?.[0]).toMatchObject({ id: 'voice-sign', anchor: { at: 'edge', edge: 'left', along: 'start' }, sides: ['left', 'above'] })
    declare.mockRestore()
  })

  /**
   * jsdom lays nothing out: the sizes of the sign's place as ./voice.css gives them at the usual text size, by
   * the form shown and by what stands in it (the sentence before the browser's question is never cut: short or
   * folded, it is that sentence on one line).
   */
  function sizedAsTheSheetDoes(): () => void {
    const sizeOf = (place: HTMLElement): { width: number; height: number } => {
      if (!('voiceShort' in place.dataset)) return { width: 460, height: 171 }
      if (place.querySelector('[data-voice-asking]')) return { width: 1355, height: 86 }
      return place.dataset.folded ? { width: 124, height: 73 } : { width: 235, height: 66 }
    }
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return sizeOf(this).width
    })
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return sizeOf(this).height
    })
    return () => {
      width.mockRestore()
      height.mockRestore()
    }
  }

  it.each([
    ['mounted once', (sign: ReactNode) => sign],
    ['under StrictMode', (sign: ReactNode) => <StrictMode>{sign}</StrictMode>],
  ])('says the short sign’s own size last once the sign stands where the sentence before the browser’s question stood: the room is never left with a size no stage holds (%s)', (_, mounted) => {
    const asLaidOut = sizedAsTheSheetDoes()
    const declare = vi.spyOn(room, 'declare')
    const saidLast = (): unknown => declare.mock.calls.at(-1)?.[0].sizes
    draw(mounted(<VoiceOnStage />))
    set({ mic: 'asking', about: { way: 'whisper', where: 'this machine', answers: true } })
    expect(saidLast()).toEqual([{ width: 460, height: 171 }, { width: 1355, height: 86 }])
    set({ mic: 'on' })
    expect(saidLast()).toEqual([{ width: 460, height: 171 }, { width: 235, height: 66 }])
    const said = declare.mock.calls.length
    set({ heard: { words: 'add a queue', struck: false }, stretch: 'speaking' })
    expect(declare.mock.calls.length).toBe(said)
    declare.mockRestore()
    asLaidOut()
  })

  it('says a folded form to the stage’s room, which gives it in the answer that would hide the sign, and wears the form the room chose: whole, short or folded', () => {
    const asLaidOut = sizedAsTheSheetDoes()
    const declare = vi.spyOn(room, 'declare')
    draw(<VoiceOnStage />)
    set({ mic: 'on' })
    const [thing, placed, folded] = declare.mock.calls.at(-1)!
    expect(folded).toEqual({ width: 124, height: 73 })
    const place = host.querySelector<HTMLElement>('.voice-place')!
    const wornAt = (size: number): (string | undefined)[] => {
      const stands: Placed = { box: { x: 12, y: 12, ...(thing.sizes[size] ?? folded!) }, side: 'left', size, gave: '', hidden: false, said: null, stood: null }
      placed(stands, { x: 0, y: 0 })
      return [place.dataset.voiceShort, place.dataset.folded]
    }
    expect(wornAt(thing.sizes.length)).toEqual(['', 'true'])
    expect(wornAt(1)).toEqual(['', undefined])
    expect(wornAt(thing.sizes.length)).toEqual(['', 'true'])
    expect(wornAt(0)).toEqual([undefined, undefined])
    declare.mockRestore()
    asLaidOut()
  })

  it('where a room is too loud to hear a pause offers to send only on "send it", and the press turns the row "Send"', () => {
    draw(<VoiceOnStage />)
    set({ mic: 'on', noPause: 'cut' })
    expect(sign()?.querySelector('[data-voice-send-on-say]')).toBeNull()
    set({ noPause: 'too-loud' })
    const button = sign()?.querySelector<HTMLElement>('[data-voice-send-on-say]')
    expect(button?.textContent).toBe(SEND_ONLY_ON_SAY)
    act(() => button!.click())
    expect(sendWay.getState().way).toBe('say')
    expect(sign()?.querySelector('[data-voice-send-on-say]')).toBeNull()
    // The room is still too loud, and the sign now says what sends.
    expect(sign()?.querySelector('[data-voice-no-pause]')?.textContent).toBe(`${NO_PAUSE['too-loud']} ${SAY_SEND_IT}`)
  })

  it('the command’s hint follows the row "Send"', () => {
    const hint = (): string | undefined => {
      const said = voiceCommands().find((command) => command.id === LISTEN)?.meta?.hint
      return typeof said === 'function' ? said() : said
    }
    expect(hint()).toBe(listenHint('pause'))
    act(() => setSendWay('say'))
    expect(hint()).toBe(listenHint('say'))
    expect(listenHint('say')).toContain('when you say “send it”')
  })

  it('before the browser’s question says where the sound goes for this server, with the keyboard on "Go on"', () => {
    draw(<VoiceOnStage />)
    set({ mic: 'asking', about: { way: 'whisper', where: 'another machine', host: 'whisper.example.com', answers: true } })
    const card = host.querySelector('[data-voice-asking]')
    expect(card?.querySelector('p')?.textContent).toBe(
      "Your browser will ask to use the microphone. Superglass listens only while its sign is on the page. The sound is passed by this app's server to whisper.example.com; Superglass keeps none of it.",
    )
    expect(document.activeElement?.textContent).toContain('Go on')
    act(() => card!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(voice.store.getState().mic).toBe('off')
  })
})

describe('the microphone in the chat’s box', () => {
  const box = (tutorial = false) => <Composer diagram="checkout" tutorial={tutorial} working={false} blocked={null} />

  it.each(['factory', 'basic'] as const)('stands beside Send where the app is %s, lit while the microphone is on, and the hint says so', (appMode) => {
    act(() => useUI.setState({ appMode }))
    draw(box())
    const mic = host.querySelector('[data-voice-mic]')
    expect(mic?.getAttribute('aria-label')).toBe('Talk to the agent')
    expect(mic?.getAttribute('aria-pressed')).toBe('false')
    expect(host.querySelector('#agent-composer-hint')?.textContent).toBe('Enter sends. Shift+Enter makes a new line.')
    set({ mic: 'on' })
    expect(host.querySelector('[data-voice-mic]')?.getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('#agent-composer-hint')?.textContent).toBe(LISTENING_HINT.pause)
    // Where only "send it" sends, the hint names it first.
    act(() => setSendWay('say'))
    expect(host.querySelector('#agent-composer-hint')?.textContent).toBe('Listening. Say “send it”, “scratch that” or “stop listening”.')
    // Why it is off stands under the box at its whole width, with the way to what puts it right: beside the buttons the Composer's own hint is back.
    set({ mic: 'off', fault: 'no-leave' })
    expect(host.querySelector('[data-voice-fault]')?.textContent).toBe(FAULT['no-leave'])
    act(() => host.querySelector<HTMLElement>('.voice-fault [data-voice-hearing]')!.click())
    expect([useUI.getState().dialog, askedPart()]).toEqual(['settings', HEARS_PART_ID])
    expect(host.querySelector('.voice-fault')).toBeNull()
    expect(host.querySelector('#agent-composer-hint')?.textContent).toBe('Enter sends. Shift+Enter makes a new line.')
  })

  it('is not in a tutorial’s box, which is what it was', () => {
    draw(box(true))
    set({ mic: 'on' })
    expect(host.querySelector('[data-voice-mic]')).toBeNull()
    expect(host.querySelector('#agent-composer-hint')?.textContent).toBe('Enter sends. Esc goes back to the drawing.')
    expect(host.querySelector('[data-voice-heard]')).toBeNull()
  })
})

describe('the command "Talk to the agent"', () => {
  it('is registered on a plain diagram as in AI factory, and a microphone that is on stays on from one to the other', () => {
    registerCommands(splitDefs(voiceCommands()))
    set({ mic: 'asking' })
    for (const appMode of ['basic', 'factory'] as const) {
      act(() => useUI.setState({ appMode }))
      expect(voiceCommands().map((command) => command.id)).toEqual([LISTEN, 'voice.hearing', 'voice.aloud', 'voice.choose', 'voice.answerOnce', 'voice.answerOnce.cartesia'])
      expect(allCommands().filter((command) => command.id.startsWith('voice.'))).toHaveLength(6)
      expect(getCommand(LISTEN)?.title).toBe('Talk to the agent')
      expect(getCommand(LISTEN)?.checked?.()).toBe(true)
      expect(voice.store.getState().mic).toBe('asking')
    }
  })

  it('is greyed with the Agent tab’s own reason where there is no box to talk into', () => {
    registerCommands(splitDefs(voiceCommands()))
    expect(getCommand(LISTEN)?.enabled?.()).toBe(true)
    useRemote.setState({ documentId: null })
    expect(getCommand(LISTEN)?.enabled?.()).toBe(false)
    const why = voiceCommands()[0].meta?.unavailable
    expect(typeof why === 'function' ? why() : why).toBe(NO_BOX.localOnly)
  })
})

describe('the sign of a pause that a dialog began', () => {
  it('says why once under the head of a pause, to a screen reader too, with no lit dot, the button unlit and "Close" as its one button', () => {
    draw(
      <>
        <VoiceOnStage />
        <Composer diagram="checkout" working={false} blocked={null} />
      </>,
    )
    set({ mic: 'paused', says: PAUSED_BY_DIALOG })
    expect(sign()?.querySelector('.voice-sign__state')?.textContent).toBe(PAUSED)
    expect(sign()?.querySelector('.voice-sign__dot')).toBeNull()
    expect([...sign()!.querySelectorAll('[role="status"] p')].map((line) => line.textContent)).toEqual(['It paused: a dialog opened.'])
    // The short sign's one line holds it whole, and is not read a second time.
    expect(sign()?.querySelector('[data-voice-line]')?.textContent).toBe('It paused: a dialog opened.')
    expect(sign()?.querySelector('[data-voice-line]')?.getAttribute('aria-hidden')).toBe('true')
    expect([...sign()!.querySelectorAll('button')].map((button) => button.textContent)).toEqual(['Close'])
    expect(host.querySelector('[data-voice-mic]')?.getAttribute('aria-pressed')).toBe('false')
  })

  it('comes under a dialog that no field of the app names: a listening on its way is ended, a press opens nothing, and once the dialog has gone the sign stays, then leaves by itself', async () => {
    const question = (
      <Dialog open onClose={() => {}} title="A question of its own">
        <button>Yes</button>
      </Dialog>
    )
    draw(<VoiceOnStage />)
    set({ mic: 'opening' })
    draw(
      <>
        <VoiceOnStage />
        {question}
      </>,
    )
    expect(useUI.getState().dialog).toBeNull()
    expect(voice.store.getState()).toMatchObject({ mic: 'paused', says: PAUSED_BY_DIALOG })
    await act(() => voice.toggle())
    expect(voice.store.getState()).toMatchObject({ mic: 'paused', says: PAUSED_BY_DIALOG })

    vi.useFakeTimers()
    try {
      draw(<VoiceOnStage />)
      expect(sign()?.textContent).toContain(PAUSED_BY_DIALOG)
      act(() => void vi.advanceTimersByTime(60_000))
      expect(voice.store.getState()).toMatchObject({ mic: 'off', says: null })
      expect(sign()).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('while the list of commands holds a listening', () => {
  it('the sign says "Paused" and once that it goes on, with no lit dot; the microphone before Send is unlit and the command is ticked, as a turn would turn it off', () => {
    registerCommands(splitDefs(voiceCommands()))
    draw(
      <>
        <VoiceOnStage />
        <Composer diagram="checkout" working={false} blocked={null} />
      </>,
    )
    set({ mic: 'paused', says: GOES_ON_AFTER_LIST })
    expect(sign()?.querySelector('.voice-sign__state')?.textContent).toBe('Paused')
    expect(sign()?.querySelector('.voice-sign__brief')?.textContent).toBe('Paused')
    expect(sign()?.querySelector('.voice-sign__dot')).toBeNull()
    expect([...sign()!.querySelectorAll('[role="status"] p')].map((line) => line.textContent)).toEqual(['It goes on when the list closes.'])
    expect(sign()?.querySelector('[data-voice-line]')?.textContent).toBe('It goes on when the list closes.')
    expect(sign()?.querySelector('[data-voice-line]')?.getAttribute('aria-hidden')).toBe('true')
    expect(host.querySelector('[data-voice-mic]')?.getAttribute('aria-pressed')).toBe('false')
    expect(getCommand(LISTEN)?.checked?.()).toBe(true)

    // After the pause of any other dialog the command is not ticked: a turn turns the microphone on.
    set({ says: PAUSED_BY_DIALOG })
    expect(getCommand(LISTEN)?.checked?.()).toBe(false)
  })

  it('a turn by the command turns the microphone off and no sign is left', async () => {
    registerCommands(splitDefs(voiceCommands()))
    draw(<VoiceOnStage />)
    set({ mic: 'paused', says: GOES_ON_AFTER_LIST })
    await act(() => voice.toggle())
    expect(voice.store.getState()).toMatchObject({ mic: 'off', says: null })
    expect(sign()).toBeNull()
  })
})

describe('the sign behind the dialog while "Try it" holds a track', () => {
  const IDLE = trial.store.getState()
  const head = (): string | null | undefined => sign()?.querySelector('.voice-sign__state')?.textContent
  const under = (): (string | null)[] => [...sign()!.querySelectorAll('[role="status"] p')].map((line) => line.textContent)
  const line = (): string | null | undefined => sign()?.querySelector('[data-voice-line]')?.textContent
  afterEach(() => act(() => trial.store.setState(IDLE, true)))

  it('says in its head that "Try it" is listening and nothing under it, then again what it said when the trial has ended; talking itself is not touched', () => {
    draw(<VoiceOnStage />)
    set({ mic: 'paused', says: PAUSED_BY_DIALOG })
    const talking = voice.store.getState()
    expect([head(), under(), line()]).toEqual([PAUSED, [PAUSED_BY_DIALOG], PAUSED_BY_DIALOG])

    for (const phase of ['listening', 'writing'] as const) {
      act(() => trial.store.setState({ phase }))
      expect([head(), under(), line()]).toEqual(['“Try it” is listening', [], ''])
      expect(sign()?.querySelector('.voice-sign__brief')?.textContent).toBe(LISTENING)
      expect(sign()?.querySelector('.voice-sign__dot')).toBeNull()
    }
    act(() => trial.store.setState({ phase: 'done', words: 'Add a gate.' }))
    expect([head(), under(), line()]).toEqual([PAUSED, [PAUSED_BY_DIALOG], PAUSED_BY_DIALOG])
    expect(voice.store.getState()).toBe(talking)
  })

  it('says so in the sign of a fault too, and brings no sign where none stood', () => {
    draw(<VoiceOnStage />)
    act(() => trial.store.setState({ phase: 'listening' }))
    expect(sign()).toBeNull()
    set({ mic: 'off', fault: 'nothing-answers', faultInSign: true })
    expect([head(), under(), line()]).toEqual(['“Try it” is listening', [], ''])
    act(() => trial.store.setState(IDLE, true))
    expect(head()).toBe('The microphone is off')
    expect(under()).toEqual([FAULT['nothing-answers']])
  })
})

describe('an answer read aloud', () => {
  const head = (): string | null | undefined => sign()?.querySelector('.voice-sign__state')?.textContent

  afterEach(() => {
    act(() => setAloud(false))
    chooseVoice(null)
    Reflect.deleteProperty(globalThis, 'speechSynthesis')
    Reflect.deleteProperty(globalThis, 'SpeechSynthesisUtterance')
  })

  it('says “Reading aloud” in the sign’s head and “Reading” in the short sign’s one word, and the sign’s one button says “Quiet” at the size it has', () => {
    draw(<VoiceOnStage />)
    set({ mic: 'on', reading: 'aloud' })
    expect(head()).toBe('Reading aloud')
    expect(sign()?.querySelector('.voice-sign__brief')?.textContent).toBe('Reading')
    expect(sign()?.dataset.voiceShortSize).toBe(LISTENING)
    const stops = [...sign()!.querySelectorAll<HTMLElement>('[data-voice-stop]')]
    expect(stops.map((stop) => [stop.textContent, stop.querySelector<HTMLElement>('.voice-sign__stop')?.dataset.voiceShortSize])).toEqual([['Quiet', STOP_LISTENING]])
    expect(sign()?.querySelector('.voice-sign__hint')?.textContent).toBe('or say “quiet”')
    set({ reading: null })
    expect(head()).toBe(LISTENING)
    expect(stops[0].textContent).toBe(STOP_LISTENING)
    expect(sign()?.querySelector('.voice-sign__hint')?.textContent).toBe('or say “stop listening”')
  })

  it('keeps the microphone’s dot still while the head says “Reading aloud”: no mark of speaking, no level, no seconds; all three are back when the line has ended', () => {
    const dots = (): HTMLElement[] => [...sign()!.querySelectorAll<HTMLElement>('.voice-sign__dot')]
    const drawn = (): unknown[] => [dots().map((dot) => 'voiceSpeaking' in dot.dataset), sign()!.style.getPropertyValue('--voice-level'), sign()!.querySelector('.voice-sign__seconds') !== null]
    draw(<VoiceOnStage />)
    set({ mic: 'on', reading: 'aloud', stretch: 'speaking', speakingSince: 0, level: 0.2 })
    expect(head()).toBe('Reading aloud')
    expect(drawn()).toEqual([[false], '0', false])
    set({ reading: null })
    expect(drawn()).toEqual([[true], '0.8', true])
    set({ mic: 'off', reading: 'aloud' })
    expect(head()).toBe('Reading aloud')
    expect(dots()).toEqual([])
  })

  it('reads the answer of a turn that ends in the chat, with the row on and the microphone off: the sign comes with the line and says “Reading aloud”; “Quiet” silences it and the sign leaves', () => {
    const { page, voice: aloud } = standInVoice()
    Object.assign(globalThis, page)
    draw(<VoiceOnStage />)
    act(() => setAloud(true))
    const chat = beginTurn(emptyChat('c1', 'checkout'), 'add a gate after the builder', 0)
    act(() => agent.store.setState({ chats: { checkout: chat } }))
    expect(sign()).toBeNull()
    act(() => agent.store.setState({ chats: { checkout: { ...chat, turns: [{ ...chat.turns[0], status: 'done', items: [{ type: 'text', text: '**Added** Gate after `Builder`.' }] }] } } }))
    expect(aloud.asked).toEqual([{ text: 'Added Gate after Builder.', voice: OF_THIS_MACHINE }])
    expect(sign()).toBeNull()
    act(() => aloud.begin())
    expect(head()).toBe('Reading aloud')
    expect(sign()?.querySelector('.voice-sign__hint')).toBeNull()
    act(() => sign()!.querySelector<HTMLElement>('[data-voice-quiet]')!.click())
    expect(aloud.cancelled).toBe(1)
    expect(sign()).toBeNull()
    expect(aloud.asked).toHaveLength(1)
  })

  it('reads an answer with the voice that a person chose, from the next answer on', () => {
    const second = { ...OF_THIS_MACHINE, name: 'Second', voiceURI: 'second' }
    const { page, voice: aloud } = standInVoice([{ ...OF_THIS_MACHINE, default: true }, second])
    Object.assign(globalThis, page)
    draw(<VoiceOnStage />)
    act(() => setAloud(true))
    chooseVoice('second')
    const chat = beginTurn(emptyChat('c1', 'checkout'), 'add a gate after the builder', 0)
    act(() => agent.store.setState({ chats: { checkout: chat } }))
    act(() => agent.store.setState({ chats: { checkout: { ...chat, turns: [{ ...chat.turns[0], status: 'done', items: [{ type: 'text', text: 'Added Gate.' }] }] } } }))
    expect(aloud.asked).toEqual([{ text: 'Added Gate.', voice: second }])
  })

  it('is a switch in the list of commands: greyed with its reason where the browser has no voice made on this computer, ticked while it is on and kept in this browser', () => {
    registerCommands(splitDefs(voiceCommands()))
    const row = getCommand('voice.aloud')
    expect(row?.title).toBe('Read the agent’s answers aloud')
    expect(row?.enabled?.()).toBe(false)
    expect(commandUnavailable('voice.aloud')).toBe('This browser has no voice on this computer to read aloud with')
    const { page, voice: aloud } = standInVoice([REMOTE_DEFAULT])
    Object.assign(globalThis, page)
    expect(row?.enabled?.()).toBe(false)
    aloud.voices = [REMOTE_DEFAULT, OF_THIS_MACHINE]
    expect(row?.enabled?.()).toBe(true)
    expect(commandUnavailable('voice.aloud')).toBeUndefined()
    expect(row?.checked?.()).toBe(false)
    act(() => void runCommand('voice.aloud'))
    expect(row?.checked?.()).toBe(true)
    expect(localStorage.getItem('superglass.voice.aloud')).toBe('on')
  })
})
