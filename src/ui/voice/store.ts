import { createStore } from 'zustand/vanilla'
import type { StoreApi } from 'zustand/vanilla'
import { fold, typedWords } from '../../commands/fuzzy'
import type { HearingAbout } from '../../voice/about'
import { lineThatGoes } from '../../voice/aloud/lineThatGoes'
import type { Player, Speaker } from '../../voice/aloud/player'
import { whatIsRead } from '../../voice/aloud/whatIsRead'
import type { AnswerBlock } from '../../voice/aloud/whatIsRead'
import { SECRET_NOT_READ } from '../../voice/aloud/withoutSecrets'
import { HOLD_MS } from '../../voice/pause'
import type { HearingFault, NoPause, Recogniser, StretchNews } from '../../voice/recogniser'
import { spokenWord } from '../../voice/spoken'
import type { SpokenAct, SpokenWord } from '../../voice/spoken'
import { withSuggestion } from '../agent/suggestions'
import { parseRichText } from '../agent/textBlocks'
import { AGENT_STOPPED, AGENT_WORKING, ANSWER_NOT_SENT, CANNOT, chosenVoiceGone, DIALOG_OPEN, DRAWING_CHANGED, DROPPED, FAULT, GOES_ON_AFTER_LIST, heardSays, madeNotShown, NO_SERVICE, NOT_HEARD_ALOUD, NOT_READ, NOT_SENT_AFTER, notHanded, NOTHING_READ, NOTHING_TO_SCRATCH, NOTHING_TO_SEND, nowOn, oneLine, PAUSED, PAUSED_BY_DIALOG, READING_STOPPED, SAY_SEND_IT, SCRATCHED, SPEECH_SERVICES } from './words'
import type { SpeechService, SpeechServiceId } from './words'

/**
 * Talking to the agent (a person talks, and the agent answers in text): what is heard is judged here,
 * on a recogniser that is handed in, so every rule runs on a scripted one with a clock moved by hand.
 *
 * A stretch that is one of the app's seven words, whole, is the app's (src/voice/spoken.ts). Everything else is
 * laid after what the message box holds and HELD for a breath (`HOLD_MS`), then sent by the Composer's own
 * `send`: the same turn as a typed one, refused where Enter is. The hold stands still from the moment a person
 * begins to speak until those words are judged and while the agent works; after a turn that failed, was stopped
 * or ended with a question nothing goes by itself. WHILE THE PAGE IS HIDDEN THE MICROPHONE PAUSES:
 * every track is closed, nothing is handed over, written or sent, and what the box held stays;
 * shown again it listens without a press where the browser allowed the microphone before, else the sign says so.
 * A DIALOG THAT COMES TO STAND PAUSES IT THE SAME WAY, and no road turns it on while one stands: the sign says why
 * once, and after that pause nothing goes on by itself; a press on the microphone does. THE LIST OF COMMANDS ALONE
 * holds the listening instead: when it has closed and what its row did stands on the page the app listens again with
 * no press, unless that row asked for a dialog (drawn by then or not), the page was hidden or the microphone was
 * turned meanwhile, and only where the browser still allows the microphone: its own question comes up at a press alone.
 *
 * WHERE THE PERSON ASKED FOR IT, THE ANSWER OF A TURN THAT ENDS IS READ ALOUD by a voice of their own machine, one
 * line at a time, with the microphone on or off: the chat is followed for as long, and a turn is read only where
 * it was seen working and then ended. While a line is with the voice the hold stands still, and of what is heard
 * only "quiet", "stop" and "stop listening" are taken, ALSO OF A STRETCH THAT BEGAN BEFORE THE LINE AND GOES ON
 * UNDER IT: the loudspeaker would come back as a message. The voice never
 * speaks where its sign cannot be pressed: a dialog, a hidden page, another drawing on the stage, the microphone
 * turned off or paused and the row turned off silence it at once. ONE DRAWING LEAVES THE LINE: the diagram that a
 * spoken turn made, which this store brings onto the stage itself while that turn's answer is with the voice. The
 * sign stands there too: a made diagram is brought only while the microphone is on.
 */

/** The agent's last turn in the chat on the stage, as far as talking needs it. */
export interface TurnSeen {
  key: string
  working: boolean
  /** How it ended; null while it works. */
  ended: 'done' | 'failed' | 'stopped' | null
  /** What the agent said, or a failed turn's own sentence. */
  text: string
  /** A diagram this turn made in the workspace: the chat's line of it, and its id where the server named it; or null. */
  made: { line: string; diagram?: string } | null
}

/** The chat as talking reaches it: the box's draft, the chat of the drawing on the stage, its last turn. */
export interface ChatDoor {
  /** What the chat on the stage is about, or null where there is no box to talk into. */
  diagram(): string | null
  /** Why there is no message box here; null where there is one. Asked again after `ready()`. */
  noBox(): string | null
  /** Has the chat look for its server (its tab does so only when it is shown), and resolves once it knows. */
  ready(): Promise<void>
  /** Brings the drawing's chat back, as the tab does when it is shown. */
  open(diagram: string): Promise<void>
  /** Brings a diagram of the workspace onto the stage. Resolves to its name, or to null where it did not come. */
  show(diagram: string): Promise<string | null>
  draft(): string
  setDraft(text: string): void
  lastTurn(): TurnSeen | undefined
  /** The last turn's answer as the chat shows it, in the blocks of the chat's own reader; of a failed turn, the sentence under it. Asked when it is read aloud. */
  answer(): readonly AnswerBlock[]
  /** The last turn's answer as it was written, or the sentence under a failed turn, and whether the person asked for it on this page. Asked for a press that has it read by a speech service. */
  written(): { text: string; asked: boolean }
  /** Tells when the chat, or the drawing on the stage, changes. */
  subscribe(listener: () => void): () => void
}

/** The Composer's own way to send, handed over by the Composer while it is on the page. */
export interface ComposerHands {
  send(): void
  canSend: boolean
  /** Why Enter would send nothing now, in the Composer's own sentence; null when it has none. */
  whyNot: string | null
}

/** One of the app's commands, as a spoken word runs it. */
interface CommandHand {
  title: string
  /** False when the command is greyed. */
  run(): boolean
  /** Its own reason for being greyed, if it gives one. */
  whyNot(): string | undefined
}

interface VoiceDeps {
  recogniser: Recogniser
  /** What the server says of hearing, for the sentence of where the sound goes; null when it says nothing. */
  about(): Promise<HearingAbout | null>
  /** Whether the browser says the microphone was allowed before: then no sentence stands before its question. */
  allowedBefore(): Promise<boolean>
  chat: ChatDoor
  command(id: 'agent.stop' | 'edit.undo' | 'edit.redo'): CommandHand
  /** Whether a dialog stands on the page, whichever store opened it. */
  dialogOpen(): boolean
  /** Whether the list of commands stands and is the only dialog on the page. */
  listAlone(): boolean
  /** Whether the app was asked for a dialog: true from the row that asks, before that dialog is drawn. */
  dialogAsked(): boolean
  /** Tells each time a dialog has come to stand or has left the page, for as long as the page lives. */
  onDialogs(listener: () => void): void
  /** The row "Send": true where a heard message goes after a breath, false where only "send it" sends. */
  sendsByItself(): boolean
  /** The row "Read the agent's answers aloud": true where the answer of a turn that ends is read. */
  readsAloud(): boolean
  /** Says a line by a voice made on this machine, one line at a time. */
  player: Player
  pageHidden(): boolean
  /** Tells when the page is hidden or shown again, for as long as the page lives. */
  onPageShown(listener: () => void): void
  now(): number
  /** How long a line of the agent's stays in the sign, in milliseconds. */
  life(line: string): number
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
  toast(message: string): void
  /** The speech services of the person's own server: asked only inside a press, and each press its own service alone. */
  service: {
    /** Whether the page was told that its server was handed this service. */
    told(provider: SpeechServiceId): boolean
    /** Has the sound of the page ready and resolves to the voice of this service; `none` where the server has no such service, `failed` where it named no voice. */
    speaker(provider: SpeechServiceId): Promise<Speaker | 'none' | 'failed'>
    /** The service whose line bore the voice that a person chose and was answered that the service has no such voice, since the last press; null else. A door that reads no choice has none. */
    voiceGone?(): SpeechService | null
  }
  /** Why nothing is sent to a speech service for a show, in a sentence: a talk is presented, a take is recorded. Null where neither is. */
  showSays(): string | null
  /** Tells whenever a talk may have begun to be presented or a take to be recorded, for as long as the page lives. */
  onShow(listener: () => void): void
}

export interface VoiceState {
  /**
   * off; `checking` whether anything can hear (no track, no leave asked); `asking`: the sentence before the
   * browser's question stands; `opening`: the browser was asked for a track; `on`: a track is open; `paused`:
   * the page was hidden or a dialog came to stand, and every track closed, until the microphone may go on.
   */
  mic: 'off' | 'checking' | 'asking' | 'opening' | 'on' | 'paused'
  /** Why the microphone is off, until the next press. */
  fault: HearingFault | null
  /** True when the sign says the fault: it ended a listening that was on, or nothing could hear at the press. */
  faultInSign: boolean
  about: HearingAbout | null
  /** How loud the microphone is, 0 to 1 in steps of a twentieth. */
  level: number
  stretch: 'quiet' | 'speaking' | 'writing'
  /** Since when the person has been speaking, by the store's clock. */
  speakingSince: number | null
  /** Words that may still change. */
  soFar: string
  /** The words last heard; struck when they were not taken. */
  heard: { words: string; struck: boolean } | null
  /** What became of them, or why words wait; while paused, why a dialog's pause stands, or that the listening goes on when the list of commands closes. */
  says: string | null
  /** A stretch was cut and no pause has come since: said on a line of its own, whatever became of the words. */
  noPause: NoPause | null
  /** A heard message is held and will go by itself. */
  holding: boolean
  /** The words last heard have gone to the agent: until other words are heard. */
  sent: boolean
  /** An agent works in the chat on the stage: the sign offers to stop it. */
  agentWorking: boolean
  /** The last spoken turn, for the sign where the chat is off the page: that it works (said while someone presents), then the agent's one line. */
  spokenTurn: { working: boolean; line: string } | null
  /** An answer's line is with the voice: `asked` of it, then `aloud` once the browser says that it speaks: the sign says so then. */
  reading: 'asked' | 'aloud' | null
}

interface Voice {
  store: StoreApi<VoiceState>
  /** The press: turns the microphone on (asking first whether anything can hear), or off. */
  toggle(): Promise<void>
  /** "Go on" under the sentence before the browser's question. */
  goOn(): Promise<void>
  /** Turns the microphone off and takes a fault's sign away. */
  off(): void
  /** The Composer on the page hands over its `send`; null as it leaves. */
  composer(hands: ComposerHands | null): void
  /** The row "Send" was turned: what waits goes after a breath, or waits for "send it". */
  sendWayChanged(): void
  /** The way from a fault's sentence to what puts it right was taken: the sentence leaves the sign and the box. */
  faultRead(): void
  /** The row "Read the agent's answers aloud" was turned. */
  aloudChanged(): void
  /** The press on the sign's one button: "Quiet" while an answer is read aloud, else what turns the microphone off or closes the sign. */
  signPressed(): void
  /** Why the last answer of the chat is not sent to this speech service now (the first, where none is named), in a sentence; null where a press sends it. */
  whyNotSpoken(service?: SpeechService): string | null
  /** A press of the person: the first lines of the last answer are read once by this speech service (the first, where none is named). While a line of any service is on its way or read, the press silences it and sends nothing. */
  speakAnswer(service?: SpeechService): Promise<void>
}

const QUIET = { level: 0, stretch: 'quiet', speakingSince: null, soFar: '', heard: null, says: null, noPause: null, holding: false, sent: false } as const

/** What the sign says under its head while each kind of pause stands. */
const WHY_PAUSED = { page: null, dialog: PAUSED_BY_DIALOG, list: GOES_ON_AFTER_LIST } as const

/**
 * How long after the list of commands has closed the microphone is asked for again: a row chosen by a click runs
 * a turn of the timers after the list has closed, and a dialog that a row opens says so only once it is drawn.
 * A quarter of a second outlasts both and is shorter than the breath before a person's next sentence. A dialog
 * whose part is still being fetched then is not drawn yet: `dialogAsked` knows of it from its row.
 */
export const AFTER_LIST_MS = 250

/**
 * How long after a line has ended a press on the sign's button does nothing: the button said "Quiet" as the
 * pointer came, so that press never turns the microphone off. Longer than a hand needs to stop, shorter than a second look.
 */
export const AIMED_MS = 600

/** The app's own words that are taken while an answer is read aloud: each silences it. */
const TAKEN_OVER_THE_VOICE: readonly SpokenAct[] = ['quiet', 'stop-agent', 'stop-listening']

/** Whether the microphone's button is lit: a track is open or asked for, from the press until it is off, but not while it is paused. */
export const micIsLit = (state: Pick<VoiceState, 'mic'>): boolean => state.mic !== 'off' && state.mic !== 'paused'

/** The list of commands holds a listening that goes on when the list has closed: the sign says so. */
export const heldForList = (state: Pick<VoiceState, 'mic' | 'says'>): boolean => state.mic === 'paused' && state.says === GOES_ON_AFTER_LIST

/** Whether a turn of the microphone would turn it off, which the tick of its command says: asked by the tick and by the turn. */
export const turnsOff = (state: Pick<VoiceState, 'mic' | 'says'>): boolean => micIsLit(state) || heldForList(state)

/** The app's own word that heard words are, where they are one. */
export const ownWord = (heard: string): SpokenWord | null => spokenWord(typedWords(fold(heard)))

export function createVoice(deps: VoiceDeps): Voice {
  const { recogniser, chat } = deps
  const store = createStore<VoiceState>()(() => ({ mic: 'off', fault: null, faultInSign: false, about: null, agentWorking: false, spokenTurn: null, reading: null, ...QUIET }))
  const set = (part: Partial<VoiceState>): void => store.setState(part)
  const listening = (): boolean => store.getState().mic === 'on'

  let hands: ComposerHands | null = null
  /**
   * Stretches that began and are neither settled nor dropped, oldest first: the hold stands still while there is
   * one. Each with the sentence of why its words are not taken (it began on a drawing that has left the stage, or
   * an answer's line was with the voice while it was open), or null.
   */
  let open: (string | null)[] = []
  /** The stretches laid into the box since the last message went, oldest first: what "scratch that" takes out. */
  let laid: string[] = []
  /** Nothing goes by itself until the person says "send it" or "scratch that". */
  let locked = false
  let holdTimer: unknown = null
  let lineTimer: unknown = null
  /** The drawing listening was last on, and the last turn seen there. */
  let on: string | null = null
  let seen: TurnSeen | undefined
  /** The next turn that begins was spoken; then its key. */
  let spoken: true | string | null = null
  let unfollow: (() => void) | null = null
  /** The recogniser was started for the listening that stands. */
  let started = false
  /** When a line last stopped being read aloud, by the store's clock. */
  let readUntil = Number.NEGATIVE_INFINITY
  /** The press that waits for the voice of the speech service; null while none does. */
  let pressed: object | null = null
  /** True while the line that is with the voice is one of the speech service. */
  let ofService = false
  /** The diagram this store asked the stage for while the line of the turn that made it is with the voice: its coming alone leaves that line. */
  let awaited: string | null = null
  /** The listening that is ending pauses: by the hidden `page`, and goes on when it is shown; by a `dialog`, and goes on at a press alone; or by the `list` of commands alone, and goes on when the list has closed. */
  let pausing: keyof typeof WHY_PAUSED | null = null
  /** A track was opened in this visit of the page: the sentence before the browser's question was read once. */
  let openedHere = false
  let leaveTimer: unknown = null
  let goOnTimer: unknown = null

  const stopLeaving = (): void => {
    if (leaveTimer !== null) deps.clearTimeout(leaveTimer)
    leaveTimer = null
  }

  const stopGoingOn = (): void => {
    if (goOnTimer !== null) deps.clearTimeout(goOnTimer)
    goOnTimer = null
  }

  /**
   * The sign of a pause that nothing ends by itself (the page is back and the browser would ask again; the last
   * dialog has gone) leaves after the time a message of its sentence stays, and the microphone is off. THE SIGN OF A FAULT STAYS
   * until it is closed, by its button, by Esc or by the next press on the microphone
   * (with the side panel hidden nothing else says why the microphone did not come on).
   */
  const leaveLater = (): void => {
    stopLeaving()
    leaveTimer = deps.setTimeout(() => {
      leaveTimer = null
      if (store.getState().mic === 'paused') set({ mic: 'off', says: null })
    }, deps.life(PAUSED))
  }

  /** The pause that stands is a dialog's: the sign says so. */
  const byDialog = (): boolean => store.getState().says === PAUSED_BY_DIALOG

  const byList = (): boolean => heldForList(store.getState())

  /** The listening does not go on after the list: from here it is the pause of a dialog, whose sign leaves by itself once no dialog stands. */
  const noGoingOn = (): void => {
    stopGoingOn()
    set({ says: PAUSED_BY_DIALOG })
    if (!deps.dialogOpen()) leaveLater()
  }

  /**
   * The list of commands has closed: the microphone is asked for again once what its row did stands on the page
   * (`AFTER_LIST_MS`), and only where the browser says that it still allows it, as for a page that is shown again.
   * The wait stands as `goOnTimer` until the browser has answered: whatever ends the wait meanwhile drops the answer.
   */
  const goOnLater = (): void => {
    if (deps.pageHidden()) return noGoingOn()
    stopGoingOn()
    const wait = deps.setTimeout(() => {
      if (chat.noBox() !== null) return off()
      // The row asked for a dialog that is not drawn yet: it is that dialog's pause from here.
      if (deps.dialogAsked()) return noGoingOn()
      void deps.allowedBefore().then((allowed) => {
        if (goOnTimer !== wait) return
        // Where the browser would ask again, nothing asks it by itself: a press does.
        if (!allowed || deps.dialogAsked()) return noGoingOn()
        goOnTimer = null
        void listen()
      })
    }, AFTER_LIST_MS)
    goOnTimer = wait
  }

  /** No road turns the microphone on under a dialog: where one stands, the sign of a pause stands and says why. */
  const heldByDialog = (): boolean => {
    if (!deps.dialogOpen()) return false
    stopLeaving()
    set({ mic: 'paused', fault: null, faultInSign: false, says: PAUSED_BY_DIALOG })
    return true
  }

  const stopHold = (): void => {
    if (holdTimer !== null) deps.clearTimeout(holdTimer)
    holdTimer = null
    if (store.getState().holding) set({ holding: false })
  }

  /** Sends what the box holds through the Composer's own `send`, or says in the Composer's words why not. */
  const send = (): void => {
    stopHold()
    if (hands?.canSend) {
      // Said before the send: the chat tells of the new turn while it is being sent.
      spoken = true
      hands.send()
      laid = []
      locked = false
      set({ says: null, sent: true })
    } else set({ says: hands?.whyNot ?? NOTHING_TO_SEND })
  }

  /** Says why heard words wait, or that they no longer do; what one of the app's own words just did, or why a stretch was dropped, is not written over. */
  const waits = (why: string | null): void => {
    const { says } = store.getState()
    if (says !== why && (says === null || says === AGENT_WORKING || says === SAY_SEND_IT)) set({ says: why })
  }

  /** Starts the hold anew, whole, where heard words wait and nothing stands in its way. */
  const hold = (): void => {
    stopHold()
    if (!listening() || laid.length === 0 || open.length > 0 || locked || store.getState().reading !== null) return
    if (chat.lastTurn()?.working) return waits(AGENT_WORKING)
    if (!deps.sendsByItself()) return waits(SAY_SEND_IT)
    waits(null)
    set({ holding: true })
    holdTimer = deps.setTimeout(() => {
      holdTimer = null
      if (!deps.dialogOpen()) return send()
      locked = true
      set({ holding: false, says: DIALOG_OPEN })
    }, HOLD_MS)
  }

  /** Takes out of the box what was heard since the last message went, as far as it still stands at the box's end. */
  const scratch = (): boolean => {
    let draft = chat.draft()
    let took = false
    for (let last = laid.pop(); last !== undefined; last = laid.pop()) {
      const rest = draft.trimEnd()
      if (!rest.endsWith(last)) break
      draft = rest.slice(0, rest.length - last.length).trimEnd()
      took = true
    }
    laid = []
    locked = false
    if (took) chat.setDraft(draft)
    return took
  }

  const turnOff = (): void => {
    stopHold()
    recogniser.cancel()
  }

  /** A line is no longer with the voice: what waited for it goes on. */
  const lineOver = (): void => {
    if (store.getState().reading === 'aloud') readUntil = deps.now()
    awaited = null
    set({ reading: null })
    hold()
  }

  /** Silence at once: the player tells the line as ended. True when a line was with the voice. */
  const quiet = (): boolean => {
    if (store.getState().reading === null) return false
    deps.player.stop()
    return true
  }

  /**
   * Reads the answer of a turn that has just ended, in place of a line that is still read, where the person
   * asked for it and the sign can be pressed. Where the browser refuses or the voice fails, a message says so once.
   * True where the line of this turn is with the voice.
   */
  const readAloud = (turn: TurnSeen): boolean => {
    if (turn.ended === null || !deps.readsAloud() || !deps.player.canSpeak() || deps.pageHidden() || deps.dialogOpen()) return false
    const line = whatIsRead(turn.ended, chat.answer())
    return line !== null && handed(line)
  }

  /**
   * Hands a line to the player in place of the line that is read, through `by` where a speech service reads it,
   * and follows it: the sign, what waited for the line, a message where it was not read. True while the line is
   * with the voice.
   */
  const handed = (line: string, by?: Speaker): boolean => {
    deps.player.stop()
    stopHold()
    set({ reading: 'asked' })
    ofService = by !== undefined
    const said = deps.player.say(
      line,
      (news) => {
        if (news === 'began') return set({ reading: 'aloud' })
        ofService = false
        lineOver()
        const gone = by !== undefined && news === 'failed' ? (deps.service.voiceGone?.() ?? null) : null
        if (news !== 'ended') deps.toast(gone === null ? NOT_READ[news] : chosenVoiceGone(gone))
      },
      by,
    )
    if (!said) lineOver()
    if (store.getState().reading === null) return false
    // A stretch that is open goes on under the line: the loudspeaker would be in its words, so it is dropped whole.
    open = open.map((why) => why ?? NOT_HEARD_ALOUD)
    return true
  }

  /**
   * Why the last answer of the chat is not sent to this speech service (the first, where none is named); null
   * where a press may send it. The row says it, and the press asks it again before it sends: no caller sends
   * past it.
   */
  const whyNotSpoken = (service: SpeechService = SPEECH_SERVICES[0]): string | null => {
    // What does not change by itself is said first: the server was not handed the service of the row.
    if (!deps.service.told(service.id)) return notHanded(service)
    const show = deps.showSays()
    if (show !== null) return show
    const turn = chat.lastTurn()
    if (turn === undefined) return ANSWER_NOT_SENT.none
    if (turn.ended === null) return ANSWER_NOT_SENT.working
    if (turn.ended === 'stopped') return ANSWER_NOT_SENT.stopped
    const { text, asked } = chat.written()
    if (!/\S/.test(text)) return ANSWER_NOT_SENT.noWords
    return asked ? null : ANSWER_NOT_SENT.notAsked
  }

  /** True where nothing may go to a speech service now: the row's reasons, a page that is hidden, a dialog that stands. */
  const sendsNothing = (service: SpeechService): boolean => whyNotSpoken(service) !== null || deps.pageHidden() || deps.dialogOpen()

  /** Ends a press that waits for the voice of the service, and silences a line of the service. True where there was either. */
  const serviceQuiet = (): boolean => {
    const was = pressed !== null || ofService
    pressed = null
    if (ofService) quiet()
    return was
  }

  /**
   * A press of the person: the line that goes of the last answer (../../voice/aloud/lineThatGoes.ts) is read
   * once by this speech service (the first, where none is named) and by no other. NOTHING IS SENT BUT HERE. The server is asked for its voice only once the
   * answer has a line to say, and the line is sent only where nothing changed while the server was asked.
   */
  const speakAnswer = async (service: SpeechService = SPEECH_SERVICES[0]): Promise<void> => {
    if (serviceQuiet() || sendsNothing(service)) return
    const turn = chat.lastTurn()
    if (turn === undefined || turn.ended === null) return
    const goes = lineThatGoes(turn.ended, chat.written().text, parseRichText)
    if (goes === null) return deps.toast(ANSWER_NOT_SENT.noWords)
    const mine = {}
    pressed = mine
    const speaker = await deps.service.speaker(service.id)
    if (pressed !== mine) return
    pressed = null
    if (sendsNothing(service) || chat.lastTurn()?.key !== turn.key) return
    if (speaker === 'none') return deps.toast(NO_SERVICE)
    if (speaker === 'failed') return deps.toast(NOT_READ.failed)
    if (handed(goes.line, speaker) && goes.leftOut) deps.toast(SECRET_NOT_READ)
  }

  /** One of the app's own words: does it, and has the sign say what became of it. */
  const act = (word: SpokenWord, heard: string): void => {
    const says = (became: string): void => set({ heard: { words: heard, struck: false }, says: heardSays(word.phrase, became), sent: false })
    const run = (id: 'agent.stop' | 'edit.undo' | 'edit.redo', silenced = false): void => {
      const command = deps.command(id)
      says(command.run() ? command.title : silenced ? READING_STOPPED : (command.whyNot() ?? CANNOT[word.act] ?? command.title))
    }
    if (word.act === 'stop-listening') return turnOff()
    if (word.act === 'quiet') return says(quiet() ? READING_STOPPED : NOTHING_READ)
    if (word.act === 'stop-agent') return run('agent.stop', quiet())
    if (word.act === 'undo') return run('edit.undo')
    if (word.act === 'redo') return run('edit.redo')
    if (word.act === 'scratch') return says(scratch() ? SCRATCHED : NOTHING_TO_SCRATCH)
    set({ heard: { words: heard, struck: false } })
    send()
  }

  /** The words of one stretch: the app's own word, or the next part of the message. */
  const judge = (words: string): void => {
    const heard = words.trim()
    if (heard === '') return
    const word = ownWord(heard)
    if (deps.dialogOpen() && !word?.underDialog) return set({ heard: { words: heard, struck: true }, says: DIALOG_OPEN, sent: false })
    if (word) return act(word, heard)
    laid.push(heard)
    chat.setDraft(withSuggestion(chat.draft(), heard))
    set({ heard: { words: heard, struck: false }, says: null, sent: false })
  }

  /** A stretch is over, written down or dropped: the sentence of why its words are not taken, or null where they are. */
  const closed = (): string | null => {
    const why = open.shift() ?? null
    if (open.length === 0) set({ stretch: 'quiet', speakingSince: null, soFar: '' })
    return why
  }

  /** The words of a stretch that was open while an answer's line was with the voice are one of the words that silence it. */
  const silences = (words: string): boolean => {
    const word = ownWord(words.trim())
    return word !== null && TAKEN_OVER_THE_VOICE.includes(word.act)
  }

  const stretchNews = (news: StretchNews): void => {
    if (news === 'began') {
      // From the moment a line is handed to the voice: a voice may speak before it says so.
      open.push(store.getState().reading !== null ? NOT_HEARD_ALOUD : null)
      stopHold()
      if (lineTimer !== null) deps.clearTimeout(lineTimer)
      lineTimer = null
      // A line of the agent's that stayed (a question) leaves as the person answers it.
      const turn = store.getState().spokenTurn
      set({ stretch: 'speaking', speakingSince: deps.now(), ...(turn && !turn.working ? { spokenTurn: null } : {}) })
    } else if (news === 'writing') set({ stretch: 'writing' })
    else if (news === 'cut' || news === 'too-loud') set({ noPause: news })
    else if (news === 'paused') set({ noPause: null })
    else {
      const sentence = closed() === null ? DROPPED[news] : null
      if (sentence) set({ says: sentence })
      hold()
    }
  }

  /**
   * A diagram that a spoken turn made comes onto the stage (new diagrams are made by voice alone, with no
   * touch of the keyboard or the mouse): listening survives the change as it does any other, and the sign says where
   * the person is now. Where the server named no diagram, or it does not come, the sign says where it is.
   * `read`: the answer of the turn that made it is with the voice, and is left there as its own diagram comes.
   */
  const follow = async (made: NonNullable<TurnSeen['made']>, read: boolean): Promise<void> => {
    if (read && made.diagram !== undefined) awaited = made.diagram
    const name = made.diagram === undefined ? null : await chat.show(made.diagram).catch(() => null)
    // It came, or it did not: either way no later drawing is this one.
    if (awaited === made.diagram) awaited = null
    if (listening()) set({ says: name === null ? madeNotShown(made.line) : nowOn(name) })
  }

  /** The agent's turn in the chat on the stage changed: the sign's line for a spoken one, and what waits for it. */
  const turnChanged = (): void => {
    const turn = chat.lastTurn()
    const before = seen
    seen = turn
    // Asked here alone, for the reading and for the sign's line: this turn was seen working, and has ended.
    const justEnded = turn !== undefined && !turn.working && before?.key === turn.key && before.working
    const read = justEnded && readAloud(turn)
    if (!listening()) return
    set({ agentWorking: turn?.working === true })
    if (turn === undefined) return
    if (spoken === true && turn.working && turn.key !== before?.key) spoken = turn.key
    if (turn.key === spoken) {
      const line = turn.working ? '' : turn.ended === 'stopped' ? AGENT_STOPPED : oneLine(turn.text)
      if (turn.working || justEnded) set({ spokenTurn: { working: turn.working, line } })
      if (justEnded && turn.made !== null) void follow(turn.made, read)
      // A failure stays as a question does, until the person speaks again or stops listening: a message's time
      // is too short to read it from the back of a room.
      if (justEnded && turn.ended !== 'failed' && !line.endsWith('?')) {
        lineTimer = deps.setTimeout(() => {
          lineTimer = null
          set({ spokenTurn: null })
        }, deps.life(line))
      }
    }
    if (turn.working) return hold()
    if (!justEnded || laid.length === 0) return
    // Words heard while it worked were said before its answer was read: they go by themselves only after an answer that asks nothing.
    const why = turn.ended === 'done' ? (oneLine(turn.text).endsWith('?') ? NOT_SENT_AFTER.asked : null) : NOT_SENT_AFTER[turn.ended === 'stopped' ? 'stopped' : 'failed']
    if (why === null) return hold()
    locked = true
    set({ says: why })
  }

  /** Another drawing came onto the stage: listening survives, what was said for the first stays unsent in its box. */
  const drawingChanged = (now: string | null): void => {
    on = now
    stopHold()
    laid = []
    locked = false
    open = open.map(() => DRAWING_CHANGED)
    seen = undefined
    spoken = null
    set({ heard: null, says: open.length > 0 ? DRAWING_CHANGED : null, sent: false, spokenTurn: null })
    const why = chat.noBox()
    if (now === null || why !== null) {
      turnOff()
      if (why !== null) deps.toast(why)
    } else void chat.open(now).catch(() => {})
  }

  const chatChanged = (): void => {
    const now = chat.diagram()
    const { mic } = store.getState()
    if (now === on) {
      // While the browser is asked for the microphone the listening looks at no turn; one that ends is still read.
      if (mic !== 'opening' || deps.readsAloud()) turnChanged()
      return
    }
    // The diagram that this store asked for itself leaves its turn's line with the voice, once; any other drawing silences.
    if (now === null || now !== awaited) quiet()
    awaited = null
    if (mic === 'on') return drawingChanged(now)
    // The browser is still asked for the microphone: the change is met once the track is open.
    if (mic === 'opening') return
    on = now
    seen = chat.lastTurn()
  }

  /** The chat is followed while the microphone listens or answers are read aloud. */
  const followChat = (): void => {
    const wanted = started || deps.readsAloud()
    if (wanted && unfollow === null) unfollow = chat.subscribe(chatChanged)
    else if (!wanted && unfollow !== null) {
      unfollow()
      unfollow = null
    }
  }

  /** The row was turned: off, it silences; on, the chat is followed from its last turn as it stands now. */
  const aloudChanged = (): void => {
    if (!deps.readsAloud()) quiet()
    else if (unfollow === null) {
      on = chat.diagram()
      seen = chat.lastTurn()
    }
    followChat()
  }

  const ended = (): void => {
    started = false
    quiet()
    followChat()
    stopHold()
    if (lineTimer !== null) deps.clearTimeout(lineTimer)
    lineTimer = null
    open = []
    laid = []
    locked = false
    spoken = null
    const was = store.getState()
    const inSign = was.mic === 'on' ? was.fault : null
    set({ mic: pausing === null ? 'off' : 'paused', faultInSign: inSign !== null, agentWorking: false, spokenTurn: null, ...QUIET, says: pausing === null ? null : WHY_PAUSED[pausing] })
    pausing = null
  }

  const listen = async (): Promise<void> => {
    if (heldByDialog()) return
    stopLeaving()
    set({ mic: 'opening', says: null })
    on = chat.diagram()
    if (on !== null) await chat.open(on).catch(() => {})
    if (store.getState().mic !== 'opening') return
    seen = chat.lastTurn()
    started = true
    followChat()
    recogniser.start({
      onSoFar: (words) => set({ soFar: words }),
      onSettled(words) {
        const dropped = closed()
        if (dropped === null || (dropped === NOT_HEARD_ALOUD && silences(words))) judge(words)
        // The sentence stands alone: under the words heard before, it would say that those were not heard.
        else set({ heard: null, says: dropped })
        hold()
      },
      onLevel(level) {
        const step = Math.round(level * 20) / 20
        const now = store.getState()
        if (now.mic === 'opening') {
          openedHere = true
          set({ mic: 'on', level: step, agentWorking: seen?.working === true })
        }
        else if (now.level !== step) set({ level: step })
      },
      onStretch: stretchNews,
      onFault(fault) {
        // A fault that ends a listening that was on is said by the sign; one before a track opened by a message.
        if (!listening()) deps.toast(FAULT[fault])
        set({ fault })
      },
      onEnd: ended,
    })
  }

  const off = (): void => {
    stopLeaving()
    stopGoingOn()
    set({ fault: null, faultInSign: false })
    const { mic } = store.getState()
    if (mic === 'opening' || mic === 'on') turnOff()
    else set({ mic: 'off', says: null })
  }

  deps.onPageShown(() => {
    const { mic } = store.getState()
    if (deps.pageHidden()) {
      quiet()
      if (byList()) return noGoingOn()
      if (mic !== 'opening' && mic !== 'on') return
      pausing = 'page'
      return turnOff()
    }
    if (mic !== 'paused' || byDialog()) return
    void deps.allowedBefore().then((allowed) => {
      if (store.getState().mic !== 'paused') return
      if (allowed) void listen()
      else leaveLater()
    })
  })

  deps.onDialogs(() => {
    const { mic } = store.getState()
    if (deps.dialogOpen()) quiet()
    if (!deps.dialogOpen()) {
      // The last one has gone: after the list alone the listening goes on; after any other the sign is in plain
      // sight again, for as long as a message of its sentence stays.
      if (byList()) goOnLater()
      else if (byDialog()) leaveLater()
      return
    }
    // Before anything listened a dialog does what "Not now" does: no sign is left.
    if (mic === 'checking' || mic === 'asking') return off()
    // The list again keeps its hold; any other dialog, over the list or in the wait after it, makes it a dialog's pause.
    if (byList()) return deps.listAlone() ? stopGoingOn() : noGoingOn()
    if (byDialog()) return stopLeaving()
    if (mic !== 'opening' && mic !== 'on') return
    // The press was made and the recogniser not yet started: it never is.
    if (!started) return void heldByDialog()
    // Only a track that is open is held for the list: one that the browser is still asked for ends as under any dialog.
    pausing = mic === 'on' && deps.listAlone() ? 'list' : 'dialog'
    turnOff()
  })

  // A talk that begins to be presented, or a take to be recorded, ends what is with the speech service.
  deps.onShow(() => {
    if (deps.showSays() !== null) serviceQuiet()
  })

  aloudChanged()

  return {
    store,
    off,
    aloudChanged,
    whyNotSpoken,
    speakAnswer,
    signPressed() {
      if (store.getState().reading === 'aloud') return void quiet()
      // A press that was aimed at "Quiet" and lands as the line ends does not turn the microphone off.
      if (deps.now() - readUntil >= AIMED_MS) off()
    },
    composer(now) {
      hands = now
    },
    sendWayChanged() {
      if (listening()) hold()
    },
    faultRead() {
      if (store.getState().mic !== 'off') return
      stopLeaving()
      set({ fault: null, faultInSign: false })
    },
    async toggle() {
      const was = store.getState()
      if (turnsOff(was)) return off()
      if (heldByDialog()) return
      stopLeaving()
      set({ mic: 'checking', fault: null, faultInSign: false, says: null })
      await chat.ready()
      if (chat.noBox() !== null) return set({ mic: 'off' })
      const [about, can] = await Promise.all([deps.about(), recogniser.available()])
      if (store.getState().mic !== 'checking') return
      const fault = can !== true ? can : about === null ? 'nothing-answers' : null
      if (fault !== null) {
        // The sign says it on the stage, with the way to "How the app hears": a message could hold no button.
        return set({ mic: 'off', fault, faultInSign: true })
      }
      set({ about })
      const allowed = await deps.allowedBefore()
      if (store.getState().mic !== 'checking') return
      if (allowed || openedHere) return listen()
      set({ mic: 'asking' })
    },
    async goOn() {
      if (store.getState().mic === 'asking') await listen()
    },
  }
}
