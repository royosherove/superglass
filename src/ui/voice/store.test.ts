import { describe, expect, it } from 'vitest'
import type { HearingAbout } from '../../voice/about'
import { browsersOwnVoice } from '../../voice/aloud/browsersOwn'
import { BEGINS_WITHIN_MS, createPlayer, longestMs } from '../../voice/aloud/player'
import type { LineNews } from '../../voice/aloud/player'
import { madeUp } from '../../voice/aloud/testing/kindsByWays'
import { REMOTE_DEFAULT, standInVoice } from '../../voice/aloud/testing/standInVoice'
import { THE_REST } from '../../voice/aloud/whatIsRead'
import { LEFT_OUT, SECRET_NOT_READ } from '../../voice/aloud/withoutSecrets'
import { HOLD_MS } from '../../voice/pause'
import { scriptedRecogniser } from '../../voice/testing/scriptedRecogniser'
import { clock } from '../agent/testing/fakeAgent'
import { AFTER_LIST_MS, AIMED_MS, createVoice, turnsOff } from './store'
import type { TurnSeen } from './store'
import { AGENT_WORKING, ANSWER_NOT_SENT, DIALOG_OPEN, DRAWING_CHANGED, DROPPED, FAULT, GOES_ON_AFTER_LIST, heardSays, NO_SERVICE, NOT_HEARD_ALOUD, NOT_READ, NOT_SENT_AFTER, notHanded, NOTHING_READ, nowOn, PAUSED_BY_DIALOG, READING_STOPPED, SAY_SEND_IT, SPEECH_SERVICES } from './words'

const ABOUT: HearingAbout = { way: 'whisper', where: 'this machine', answers: true }

/** Lets what was promised come about: the store asks the browser and the chat before it listens again. */
async function settled(): Promise<void> {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

/** The store on a scripted recogniser, a chat and a Composer of the test's own, and a clock moved by hand. */
function setup() {
  const time = clock()
  const { recogniser, hear } = scriptedRecogniser()
  /** The browser's voice: it makes no sound, and a row begins, ends, refuses or fails the line it was asked for. */
  const { page, voice: aloud } = standInVoice()
  const world = {
    /** The row "Read the agent's answers aloud". */
    readsAloud: false,
    diagram: 'd1' as string | null,
    noBox: null as string | null,
    drafts: { d1: '' } as Record<string, string>,
    turn: undefined as TurnSeen | undefined,
    about: ABOUT as HearingAbout | null,
    /** What the browser says of its leave for the microphone; a promise where a row holds the answer back. */
    allowedBefore: true as boolean | Promise<boolean>,
    dialog: false,
    /** The dialog that stands is the list of commands, and no other stands with it. */
    listAlone: false,
    /** The app was asked for a dialog: it may not be drawn yet. */
    dialogAsked: false,
    sendsByItself: true,
    hidden: false,
    blocked: null as string | null,
    undoable: true,
    sent: [] as string[],
    ran: [] as string[],
    opened: [] as string[],
    /** The diagrams of the workspace by their ids, with their names: what `show` can bring onto the stage. */
    workspace: { d2: 'Review team' } as Record<string, string>,
    shown: [] as string[],
    /** A row holds a diagram back: `show` brings it only once this has resolved. */
    held: null as Promise<void> | null,
    toasts: [] as string[],
    /** What the server says of its speech service at a press: a voice, none that is ready, or nothing that the page can read. */
    service: 'ready' as 'ready' | 'none' | 'failed',
    /** A row holds the server's answer back: the voice comes only once this has resolved. */
    serviceHeld: null as Promise<void> | null,
    /** How often the server was asked for its voice. */
    serviceAsked: 0,
    /** The services that the page was told its server was handed, and the service that each press asked for. */
    told: ['elevenlabs', 'cartesia'],
    askedFor: [] as (string | undefined)[],
    /** Why nothing is sent to a speech service for a show; null where no talk is presented and no take is recorded. */
    show: null as string | null,
    /** Whether the person asked for the last answer on this page. */
    askedHere: true,
  }
  /** The voice of the speech service: it sends nothing, and a row ends the line that it was handed. */
  const fetched = {
    lines: [] as string[],
    silenced: 0,
    tell: null as ((news: LineNews) => void) | null,
    hasVoice: () => true,
    speak(line: string, tell: (news: LineNews) => void) {
      fetched.lines.push(line)
      fetched.tell = tell
      tell('began')
      return true
    },
    silence: () => void fetched.silenced++,
  }
  const showListeners = new Set<() => void>()
  const chatListeners = new Set<() => void>()
  const pageListeners = new Set<() => void>()
  const dialogListeners = new Set<() => void>()
  const changed = (): void => chatListeners.forEach((listener) => listener())
  const draft = (): string => world.drafts[world.diagram ?? ''] ?? ''
  const voice = createVoice({
    recogniser,
    about: async () => world.about,
    allowedBefore: async () => world.allowedBefore,
    chat: {
      diagram: () => world.diagram,
      noBox: () => world.noBox,
      ready: async () => {},
      open: async (diagram) => void world.opened.push(diagram),
      async show(diagram) {
        world.shown.push(diagram)
        if (world.held !== null) await world.held
        const name = world.workspace[diagram]
        if (name === undefined) return null
        world.diagram = diagram
        world.turn = undefined
        changed()
        return name
      },
      draft,
      setDraft(text) {
        world.drafts[world.diagram ?? ''] = text
        changed()
      },
      lastTurn: () => world.turn,
      answer: () => (world.turn?.text ?? '').split('\n').filter(Boolean).map((line) => ({ type: 'paragraph', spans: [{ text: line }] })),
      written: () => ({ text: world.turn?.text ?? '', asked: world.askedHere }),
      subscribe(listener) {
        chatListeners.add(listener)
        return () => void chatListeners.delete(listener)
      },
    },
    command: (id) => ({
      title: id === 'agent.stop' ? 'Stop the agent' : id === 'edit.undo' ? 'Undo' : 'Redo',
      run() {
        const can = id === 'agent.stop' ? world.turn?.working === true : world.undoable
        if (can) world.ran.push(id)
        return can
      },
      whyNot: () => (id === 'agent.stop' ? 'No agent is working on this diagram' : undefined),
    }),
    dialogOpen: () => world.dialog,
    listAlone: () => world.listAlone,
    dialogAsked: () => world.dialogAsked,
    onDialogs: (listener) => void dialogListeners.add(listener),
    sendsByItself: () => world.sendsByItself,
    readsAloud: () => world.readsAloud,
    player: createPlayer({ speaker: browsersOwnVoice(page), setTimeout: time.setTimeout, clearTimeout: time.clearTimeout }),
    pageHidden: () => world.hidden,
    onPageShown: (listener) => void pageListeners.add(listener),
    now: time.now,
    life: () => 4000,
    setTimeout: time.setTimeout,
    clearTimeout: time.clearTimeout,
    toast: (message) => void world.toasts.push(message),
    service: {
      told: (provider) => world.told.includes(provider),
      async speaker(provider) {
        world.askedFor.push(provider)
        world.serviceAsked++
        if (world.serviceHeld !== null) await world.serviceHeld
        return world.service === 'ready' ? fetched : world.service
      },
    },
    showSays: () => world.show,
    onShow: (listener) => void showListeners.add(listener),
  })
  /** The Composer as it stands on the page: Enter's own rule, read at the moment of the send. */
  const hands = () => {
    const working = world.turn?.working === true
    const whyNot = working ? 'The agent is working; the diagram stays yours to edit. Esc stops it.' : world.blocked
    return { canSend: !working && world.blocked === null && draft().trim().length > 0, whyNot }
  }
  const mount = (): void => {
    voice.composer({
      get canSend() {
        return hands().canSend
      },
      get whyNot() {
        return hands().whyNot
      },
      send() {
        world.sent.push(draft())
        world.drafts[world.diagram ?? ''] = ''
        world.turn = { key: `t${world.sent.length}`, working: true, ended: null, text: '', made: null }
        changed()
      },
    })
  }
  mount()
  /** The agent's turn ends so. */
  const ends = (ended: 'done' | 'failed' | 'stopped', text = 'Done.', made: TurnSeen['made'] = null): void => {
    world.turn = { key: world.turn?.key ?? 't0', working: false, ended, text, made }
    changed()
  }
  /** The agent works on a turn that nobody spoke. */
  const works = (key: string): void => {
    world.turn = { key, working: true, ended: null, text: '', made: null }
    changed()
  }
  /** The row "Read the agent's answers aloud" is turned. */
  const readAloud = (on: boolean): void => {
    world.readsAloud = on
    voice.aloudChanged()
  }
  /** A turn works and ends with this answer, and the voice begins its line. */
  const answered = (key: string, text = 'Added Gate after Builder.'): void => {
    works(key)
    ends('done', text)
    aloud.begin()
  }
  /** Turns the microphone on: the press, and the first sound the microphone hands over. */
  const listen = async (): Promise<void> => {
    await voice.toggle()
    hear.level(0)
  }
  const state = () => voice.store.getState()
  /** A dialog comes to stand, or the last one has gone, and says so. */
  const dialog = (stands: boolean): void => {
    world.dialog = stands
    world.listAlone = false
    dialogListeners.forEach((listener) => listener())
  }
  /** The list of commands comes to stand with no other dialog on the page, or has gone, and says so. */
  const list = (stands: boolean): void => {
    world.dialog = world.listAlone = stands
    dialogListeners.forEach((listener) => listener())
  }
  /** A talk begins to be presented or a take to be recorded, with the sentence of why nothing is sent then; or it has ended. */
  const show = (why: string | null): void => {
    world.show = why
    showListeners.forEach((listener) => listener())
  }
  return { voice, hear, aloud, fetched, world, time, state, draft, listen, ends, works, readAloud, answered, changed, dialog, list, show, showPage: () => pageListeners.forEach((listener) => listener()) }
}

describe('before a track opens', () => {
  it('asks whether anything can hear first: where nothing does, no leave is asked and the sign says the sentence, in no message beside it', async () => {
    const { voice, hear, state, world } = setup()
    hear.answers = 'nothing-answers'
    await voice.toggle()
    expect(hear.started).toBe(0)
    expect(state()).toMatchObject({ mic: 'off', fault: 'nothing-answers', faultInSign: true })
    expect(world.toasts).toEqual([])
    // The next press asks again and takes the sentence away.
    hear.answers = true
    await voice.toggle()
    expect(state()).toMatchObject({ mic: 'opening', fault: null })
  })

  it('shows the sentence before the browser’s question until "Go on", unless the browser allowed the microphone before', async () => {
    const { voice, hear, state, world } = setup()
    world.allowedBefore = false
    await voice.toggle()
    expect(state()).toMatchObject({ mic: 'asking', about: ABOUT })
    expect(hear.started).toBe(0)
    await voice.goOn()
    expect(hear.started).toBe(1)
    expect(state().mic).toBe('opening')
    hear.level(0)
    expect(state().mic).toBe('on')
    // The tab brings a chat back only while it is shown: before the first spoken turn the store does.
    expect(world.opened).toEqual(['d1'])
  })

  it('shows that sentence once in a visit of the page: after a track has opened, the next press goes on without it', async () => {
    const { voice, hear, state, world } = setup()
    world.allowedBefore = false
    await voice.toggle()
    await voice.goOn()
    hear.level(0)
    await voice.toggle()
    expect(state().mic).toBe('off')
    await voice.toggle()
    expect(state().mic).toBe('opening')
    expect(hear.started).toBe(2)
  })

  it('does not turn on where there is no box to talk into', async () => {
    const { voice, hear, state, world } = setup()
    world.noBox = 'This diagram lives only in this browser'
    await voice.toggle()
    expect(state().mic).toBe('off')
    expect(hear.started).toBe(0)
  })

  it('says the sentence of a leave that was refused, with no sign', async () => {
    const { voice, hear, state, world } = setup()
    await voice.toggle()
    hear.fault('no-leave')
    expect(state()).toMatchObject({ mic: 'off', fault: 'no-leave', faultInSign: false })
    expect(world.toasts).toEqual([FAULT['no-leave']])
  })
})

describe('what is heard becomes the message', () => {
  it('lays a stretch in the box, holds it for a breath and sends it by the Composer’s own send', async () => {
    const { hear, world, time, state, draft, listen } = setup()
    await listen()
    hear.say('add a gate after the builder')
    expect(draft()).toBe('add a gate after the builder')
    expect(state()).toMatchObject({ heard: { words: 'add a gate after the builder', struck: false }, holding: true })
    await time.advance(HOLD_MS - 1)
    expect(world.sent).toEqual([])
    await time.advance(1)
    expect(world.sent).toEqual(['add a gate after the builder'])
    expect(state().holding).toBe(false)
  })

  it('keeps a typed draft and lays the heard words after it: one message, the typed words first', async () => {
    const { hear, world, time, listen } = setup()
    world.drafts.d1 = 'For the review team:'
    await listen()
    hear.say('add a gate')
    await time.advance(HOLD_MS)
    expect(world.sent).toEqual(['For the review team: add a gate'])
  })

  it('never sends a typed draft by itself, and lays nothing for an empty answer', async () => {
    const { hear, world, time, draft, listen } = setup()
    world.drafts.d1 = 'typed and not sent'
    await listen()
    hear.say('  ')
    await time.advance(10 * HOLD_MS)
    expect(world.sent).toEqual([])
    expect(draft()).toBe('typed and not sent')
  })

  it('shows words that may still change in the sign and never in the box', async () => {
    const { hear, state, draft, listen } = setup()
    await listen()
    hear.news('began')
    hear.soFar('add a ga')
    expect(state().soFar).toBe('add a ga')
    expect(draft()).toBe('')
    hear.settled('add a gate')
    expect(state().soFar).toBe('')
    expect(draft()).toBe('add a gate')
  })

  it('with "only when I say send it" a stretch waits past any hold, the sign says how it goes, and "send it" sends', async () => {
    const { hear, world, time, state, draft, listen } = setup()
    world.sendsByItself = false
    await listen()
    hear.say('add a gate after the builder')
    expect(state()).toMatchObject({ holding: false, says: SAY_SEND_IT })
    await time.advance(20 * HOLD_MS)
    expect(world.sent).toEqual([])
    expect(draft()).toBe('add a gate after the builder')
    hear.say('Send it.')
    expect(world.sent).toEqual(['add a gate after the builder'])
  })

  it('the row "Send" turned while words wait: they go one whole hold later, or wait for "send it" from then on', async () => {
    const { voice, hear, world, time, state, listen } = setup()
    world.sendsByItself = false
    await listen()
    hear.say('add a gate')
    world.sendsByItself = true
    voice.sendWayChanged()
    expect(state()).toMatchObject({ holding: true, says: null })
    world.sendsByItself = false
    voice.sendWayChanged()
    expect(state()).toMatchObject({ holding: false, says: SAY_SEND_IT })
    await time.advance(2 * HOLD_MS)
    expect(world.sent).toEqual([])
    world.sendsByItself = true
    voice.sendWayChanged()
    await time.advance(HOLD_MS)
    expect(world.sent).toEqual(['add a gate'])
  })

  it('"scratch that" takes out what was heard and leaves the typed words and a stretch mended by hand', async () => {
    const { hear, world, time, state, draft, listen } = setup()
    world.drafts.d1 = 'Typed first.'
    await listen()
    hear.say('add a gate')
    hear.say('after the builder')
    hear.say('Scratch that.')
    expect(draft()).toBe('Typed first.')
    expect(state().says).toBe('Heard “scratch that”: taken out of the message.')
    await time.advance(10 * HOLD_MS)
    expect(world.sent).toEqual([])

    hear.say('add a gate')
    world.drafts.d1 = 'Typed first. add a gateway'
    hear.say('after the builder')
    hear.say('scratch that')
    expect(draft()).toBe('Typed first. add a gateway')
  })

  it('"send it" sends at once; with nothing to send, or where Enter is refused, the sign says why and nothing goes', async () => {
    const { hear, world, state, listen } = setup()
    await listen()
    hear.say('send it')
    expect(state().says).toBe('Nothing to send.')
    hear.say('add a gate')
    world.blocked = 'Claude Code is not installed, so nothing can be sent to it.'
    hear.say('Send it.')
    expect(state().says).toBe(world.blocked)
    world.blocked = null
    hear.say('send it')
    expect(world.sent).toEqual(['add a gate'])
  })

  it('"undo" and "redo" run the app’s commands and say their titles, or that there is nothing to undo', async () => {
    const { hear, world, state, draft, listen } = setup()
    await listen()
    hear.say('Undo.')
    expect(state().says).toBe('Heard “undo”: Undo')
    hear.say('redo that')
    expect(state().says).toBe('Heard “redo”: Redo')
    expect(world.ran).toEqual(['edit.undo', 'edit.redo'])
    world.undoable = false
    hear.say('undo')
    expect(state().says).toBe('Heard “undo”: Nothing to undo.')
    // "undo the reviewer" is a message for the agent and runs no Undo.
    hear.say('undo the reviewer')
    expect(draft()).toBe('undo the reviewer')
    expect(world.ran.length).toBe(2)
  })
})

describe('the hold', () => {
  it('stands still while a person speaks and while a slow recogniser writes: "scratch that" a second after the words appear sends nothing', async () => {
    const { hear, world, time, draft, listen } = setup()
    await listen()
    hear.say('delete every shape')
    await time.advance(1000)
    // The person begins "scratch that"; the recogniser answers two seconds later, long after the hold would have run out.
    hear.news('began')
    await time.advance(600)
    hear.news('writing')
    await time.advance(2000)
    expect(world.sent).toEqual([])
    hear.settled('scratch that')
    expect(draft()).toBe('')
    await time.advance(10 * HOLD_MS)
    expect(world.sent).toEqual([])
  })

  it('joins a second sentence begun in the hold to the first: one message goes, a whole hold after the last words', async () => {
    const { hear, world, time, listen } = setup()
    await listen()
    hear.say('add a gate')
    await time.advance(HOLD_MS - 100)
    hear.news('began')
    await time.advance(3000)
    hear.settled('after the builder')
    await time.advance(HOLD_MS - 1)
    expect(world.sent).toEqual([])
    await time.advance(1)
    expect(world.sent).toEqual(['add a gate after the builder'])
  })

  it('starts anew after a stretch that was dropped, and says why it was', async () => {
    const { hear, world, time, state, listen } = setup()
    await listen()
    hear.say('add a gate')
    hear.news('began')
    hear.news('refused')
    expect(state().says).toBe(DROPPED.refused)
    hear.news('began')
    hear.news('too-short')
    hear.news('began')
    hear.news('too-many')
    expect(state().says).toBe('Too much at once: say it again.')
    await time.advance(HOLD_MS)
    expect(world.sent).toEqual(['add a gate'])
  })

  it('says of a stretch with no pause that its first part is being written down, then that the room is too loud, until a pause comes', async () => {
    const { hear, state, listen } = setup()
    await listen()
    hear.news('began')
    hear.news('cut')
    hear.news('began')
    expect(state().noPause).toBe('cut')
    // The first part's words come back while the person talks on: what the sign says of the cut stands.
    hear.settled('the first part')
    expect(state()).toMatchObject({ noPause: 'cut', heard: { words: 'the first part' } })
    hear.news('too-loud')
    hear.news('began')
    hear.settled('the second part')
    expect(state().noPause).toBe('too-loud')
    hear.news('paused')
    expect(state().noPause).toBeNull()
  })
})

describe('while the agent works', () => {
  it('keeps heard words in the box, says that they wait, and sends them one whole hold after the turn ends', async () => {
    const { hear, world, time, state, draft, listen, ends } = setup()
    await listen()
    hear.say('add a gate')
    await time.advance(HOLD_MS)
    hear.say('and a queue before it')
    expect(state().says).toBe(AGENT_WORKING)
    await time.advance(10 * HOLD_MS)
    expect(world.sent.length).toBe(1)
    expect(draft()).toBe('and a queue before it')
    ends('done', 'Added Gate after Builder.')
    await time.advance(HOLD_MS - 1)
    expect(world.sent.length).toBe(1)
    await time.advance(1)
    expect(world.sent).toEqual(['add a gate', 'and a queue before it'])
  })

  it('"stop" stops the agent the moment its stretch is answered, also while an earlier stretch waits, and the microphone stays on', async () => {
    const { hear, world, time, state, listen } = setup()
    await listen()
    hear.say('add a gate')
    await time.advance(HOLD_MS)
    hear.say('and a queue')
    hear.news('began')
    hear.news('writing')
    hear.settled('Stop.')
    expect(world.ran).toEqual(['agent.stop'])
    expect(state()).toMatchObject({ mic: 'on', says: 'Heard “stop”: Stop the agent' })
  })

  it('says the command’s own reason for a "stop" with no agent at work', async () => {
    const { hear, state, listen } = setup()
    await listen()
    hear.say('stop')
    expect(state().says).toBe('Heard “stop”: No agent is working on this diagram')
  })

  it('refuses "send it" with the Composer’s own sentence', async () => {
    const { hear, world, time, state, listen } = setup()
    await listen()
    hear.say('add a gate')
    await time.advance(HOLD_MS)
    hear.say('and a queue')
    hear.say('send it')
    expect(state().says).toBe('The agent is working; the diagram stays yours to edit. Esc stops it.')
    expect(world.sent.length).toBe(1)
  })

  it.each([
    ['done', 'Which builder do you mean?', NOT_SENT_AFTER.asked],
    ['failed', 'The agent ran into a problem.', NOT_SENT_AFTER.failed],
    ['stopped', '', NOT_SENT_AFTER.stopped],
  ] as const)('never sends waiting words by themselves after a turn that ended %s: "send it" sends them', async (ended, text, why) => {
    const { hear, world, time, state, listen, ends } = setup()
    await listen()
    hear.say('add a gate')
    await time.advance(HOLD_MS)
    hear.say('and a queue')
    ends(ended, text)
    expect(state().says).toBe(why)
    await time.advance(10 * HOLD_MS)
    // More words do not unlock it either.
    hear.say('before the tests')
    await time.advance(10 * HOLD_MS)
    expect(world.sent.length).toBe(1)
    hear.say('send it')
    expect(world.sent[1]).toBe('and a queue before the tests')
  })
})

describe('the sign speaks for the chat', () => {
  it('carries that a spoken turn works and then its one line, which leaves after a message’s time', async () => {
    const { hear, time, state, listen, ends } = setup()
    await listen()
    hear.say('add a gate')
    await time.advance(HOLD_MS)
    expect(state()).toMatchObject({ agentWorking: true, spokenTurn: { working: true } })
    ends('done', 'Added Gate after Builder.\n\nIt stands on the first layer.')
    expect(state()).toMatchObject({ agentWorking: false, spokenTurn: { working: false, line: 'Added Gate after Builder. …' } })
    await time.advance(4000)
    expect(state().spokenTurn).toBeNull()
  })

  it('keeps a question, and a failed turn’s own sentence, until the person speaks again', async () => {
    const { hear, time, state, listen, ends } = setup()
    await listen()
    hear.say('add a gate')
    await time.advance(HOLD_MS)
    ends('done', 'Which builder do you mean?')
    await time.advance(60_000)
    expect(state().spokenTurn?.line).toBe('Which builder do you mean?')
    hear.news('began')
    expect(state().spokenTurn).toBeNull()
    hear.settled('the first one')
    await time.advance(HOLD_MS)
    ends('failed', 'The agent could not be reached.')
    await time.advance(60_000)
    expect(state().spokenTurn?.line).toBe('The agent could not be reached.')
    hear.news('began')
    expect(state().spokenTurn).toBeNull()
  })

  it('brings a diagram that a spoken turn made onto the stage and says where the person is now; listening goes on, in the new one’s chat', async () => {
    const { hear, world, time, state, listen, ends } = setup()
    await listen()
    hear.say('make a new diagram for the review team')
    await time.advance(HOLD_MS)
    ends('done', 'Made it.', { line: 'Created the diagram "Review team"', diagram: 'd2' })
    await settled()
    expect(world.shown).toEqual(['d2'])
    expect(world.opened.at(-1)).toBe('d2')
    expect(state()).toMatchObject({ mic: 'on', says: nowOn('Review team') })
    expect(hear.cancelled).toBe(0)
    // What is said next is for the new diagram's box.
    hear.say('add a reviewer')
    expect(world.drafts.d2).toBe('add a reviewer')
    await time.advance(HOLD_MS)
    expect(world.sent).toEqual(['make a new diagram for the review team', 'add a reviewer'])
  })

  it('reads the answer of a spoken turn to its end on the diagram that the turn made: the drawing it asked for itself does not silence it', async () => {
    const { hear, aloud, world, time, state, listen, ends, readAloud } = setup()
    world.workspace = { yard: 'Night shift' }
    readAloud(true)
    await listen()
    hear.say('draw the night shift')
    await time.advance(HOLD_MS)
    ends('done', 'Drew the night shift.', { line: 'Created the diagram "Night shift"', diagram: 'yard' })
    await settled()
    expect(aloud.asked.map((line) => line.text)).toEqual(['Drew the night shift.'])
    expect(world.shown).toEqual(['yard'])
    expect(aloud.cancelled).toBe(0)
    expect(state()).toMatchObject({ mic: 'on', reading: 'asked', says: nowOn('Night shift') })
    aloud.begin()
    expect(state().reading).toBe('aloud')
    aloud.end()
    expect(state().reading).toBeNull()
  })

  it('says where a made diagram is, in the chat’s own line, where the server named none to bring or it does not come', async () => {
    for (const made of [{ line: 'Created the diagram "Review team"' }, { line: 'Created the diagram "Review team"', diagram: 'not-in-the-workspace' }]) {
      const { hear, world, time, state, listen, ends } = setup()
      await listen()
      hear.say('make a new diagram for the review team')
      await time.advance(HOLD_MS)
      ends('done', 'Created Review team.', made)
      await settled()
      expect(state().says).toBe('Created the diagram "Review team". Open it from the list of diagrams.')
      expect(world.diagram).toBe('d1')
    }
  })

  it('leaves a diagram that a typed turn made where it is: the chat’s own line offers to open it', async () => {
    const { world, state, listen, changed } = setup()
    await listen()
    world.turn = { key: 'typed', working: true, ended: null, text: '', made: null }
    changed()
    world.turn = { key: 'typed', working: false, ended: 'done', text: 'Made it.', made: { line: 'Created the diagram "Review team"', diagram: 'd2' } }
    changed()
    await settled()
    expect(world.shown).toEqual([])
    expect(state().says).toBeNull()
  })

  it('says nothing of a turn that was typed', async () => {
    const { world, state, listen, changed } = setup()
    await listen()
    world.turn = { key: 'typed', working: true, ended: null, text: '', made: null }
    changed()
    expect(state()).toMatchObject({ agentWorking: true, spokenTurn: null })
  })
})

describe('a dialog, another drawing, a hidden page', () => {
  it('under an open dialog hears "stop" and "stop listening" alone; the rest is shown struck and not sent', async () => {
    const { hear, world, time, state, draft, listen } = setup()
    await listen()
    world.dialog = true
    hear.say('add a gate')
    expect(state()).toMatchObject({ heard: { words: 'add a gate', struck: true }, says: DIALOG_OPEN })
    hear.say('undo')
    expect(state().says).toBe(DIALOG_OPEN)
    expect(draft()).toBe('')
    expect(world.ran).toEqual([])
    await time.advance(10 * HOLD_MS)
    expect(world.sent).toEqual([])
    hear.say('stop listening')
    expect(state().mic).toBe('off')
    expect(hear.cancelled).toBe(1)
  })

  it('does not send a held message under a dialog that opened in the hold', async () => {
    const { hear, world, time, state, listen } = setup()
    await listen()
    hear.say('add a gate')
    world.dialog = true
    await time.advance(HOLD_MS)
    expect(world.sent).toEqual([])
    expect(state().says).toBe(DIALOG_OPEN)
  })

  it('survives another drawing: the first one’s words stay unsent in its box, a stretch on its way is dropped, the next turn goes to the new one', async () => {
    const { hear, world, time, state, listen, changed } = setup()
    await listen()
    hear.say('add a gate')
    hear.news('began')
    world.diagram = 'd2'
    changed()
    expect(state()).toMatchObject({ mic: 'on', says: DRAWING_CHANGED })
    expect(world.opened).toEqual(['d1', 'd2'])
    hear.settled('after the builder')
    await time.advance(10 * HOLD_MS)
    expect(world.sent).toEqual([])
    expect(world.drafts).toEqual({ d1: 'add a gate' })
    hear.say('add a queue')
    await time.advance(HOLD_MS)
    expect(world.sent).toEqual(['add a queue'])
  })

  it('goes off, with the reason in a message, where the new drawing has no box', async () => {
    const { world, state, listen, changed } = setup()
    await listen()
    world.diagram = null
    world.noBox = 'This is a tutorial’s practice drawing'
    changed()
    expect(state().mic).toBe('off')
    expect(world.toasts).toEqual(['This is a tutorial’s practice drawing'])
  })

  it('pauses while the page is hidden: every track closed, nothing handed over, written or sent, and the box keeps what it held', async () => {
    const { hear, world, time, state, draft, listen, showPage } = setup()
    await listen()
    hear.say('add a gate')
    hear.news('began')
    world.hidden = true
    showPage()
    expect(hear.cancelled).toBe(1)
    expect(state()).toMatchObject({ mic: 'paused', holding: false, heard: null })
    // What a recogniser would still answer, and the app's own words, come to nothing.
    hear.settled('after the builder')
    hear.say('undo')
    await time.advance(10 * HOLD_MS)
    expect(world.sent).toEqual([])
    expect(world.ran).toEqual([])
    expect(draft()).toBe('add a gate')
  })

  it('listens again without a press when the page is shown, where the browser allowed the microphone before', async () => {
    const { hear, world, time, state, listen, showPage } = setup()
    await listen()
    world.hidden = true
    showPage()
    world.hidden = false
    showPage()
    await settled()
    expect(hear.started).toBe(2)
    hear.level(0)
    expect(state().mic).toBe('on')
    hear.say('add a queue')
    await time.advance(HOLD_MS)
    expect(world.sent).toEqual(['add a queue'])
  })

  it('stays paused, and says so, where the browser would ask again: a press goes on, the sign’s button turns it off', async () => {
    const { voice, hear, world, state, listen, showPage } = setup()
    await listen()
    world.hidden = true
    showPage()
    world.allowedBefore = false
    world.hidden = false
    showPage()
    await settled()
    expect(state().mic).toBe('paused')
    expect(hear.started).toBe(1)
    await voice.toggle()
    expect(state().mic).toBe('opening')
    expect(hear.started).toBe(2)
    world.hidden = true
    showPage()
    expect(state().mic).toBe('paused')
    voice.off()
    expect(state().mic).toBe('off')
    world.hidden = false
    showPage()
    await settled()
    expect(hear.started).toBe(2)
  })
})

describe('turning it off', () => {
  it('by the press: every track is closed, the sign’s state is cleared, the box keeps what stood in it, nothing is sent', async () => {
    const { voice, hear, world, time, state, draft, listen } = setup()
    await listen()
    hear.say('add a gate')
    await voice.toggle()
    expect(hear.cancelled).toBe(1)
    expect(state()).toMatchObject({ mic: 'off', heard: null, says: null, holding: false, fault: null })
    await time.advance(10 * HOLD_MS)
    expect(world.sent).toEqual([])
    expect(draft()).toBe('add a gate')
  })

  it('by a fault that ends listening: the sign says the sentence, in no message beside it, and the next press listens again', async () => {
    const { voice, hear, world, state, listen } = setup()
    await listen()
    hear.fault('nothing-answers')
    expect(state()).toMatchObject({ mic: 'off', fault: 'nothing-answers', faultInSign: true })
    expect(world.toasts).toEqual([])
    await voice.toggle()
    expect(state()).toMatchObject({ mic: 'opening', fault: null, faultInSign: false })
    expect(hear.started).toBe(2)
  })

  it('the way from a fault’s sentence to what puts it right takes the sentence out of the sign and the box, and never turns a microphone off', async () => {
    const { voice, hear, state, listen } = setup()
    hear.answers = 'nothing-answers'
    await voice.toggle()
    voice.faultRead()
    expect(state()).toMatchObject({ mic: 'off', fault: null, faultInSign: false })
    hear.answers = true
    await listen()
    voice.faultRead()
    expect(state().mic).toBe('on')
    expect(hear.cancelled).toBe(0)
  })

  it('the sign of nothing that can hear at the press stays until it is closed: with the side panel hidden nothing else says why the microphone did not come on', async () => {
    const { voice, hear, time, state } = setup()
    hear.answers = 'nothing-answers'
    await voice.toggle()
    await time.advance(600_000)
    expect(state()).toMatchObject({ mic: 'off', fault: 'nothing-answers', faultInSign: true })
    voice.off()
    expect(state()).toMatchObject({ mic: 'off', fault: null, faultInSign: false })
  })

  it('the sign of a fault that ended listening stays until it is closed', async () => {
    const { voice, hear, time, state, listen } = setup()
    await listen()
    hear.fault('nothing-answers')
    await time.advance(600_000)
    expect(state()).toMatchObject({ mic: 'off', fault: 'nothing-answers', faultInSign: true })
    voice.off()
    expect(state()).toMatchObject({ mic: 'off', fault: null, faultInSign: false })
  })

  it('says that heard words were sent, until other words are heard', async () => {
    const { hear, time, state, listen } = setup()
    await listen()
    hear.say('add a gate')
    expect(state().sent).toBe(false)
    await time.advance(HOLD_MS)
    expect(state()).toMatchObject({ sent: true, heard: { words: 'add a gate', struck: false }, says: null })
    hear.say('and a queue')
    expect(state()).toMatchObject({ sent: false, heard: { words: 'and a queue', struck: false } })
  })

  it('the sign of a pause the browser did not end leaves by itself once the page is shown, and the microphone is off', async () => {
    const { world, time, state, listen, showPage } = setup()
    await listen()
    world.hidden = true
    showPage()
    world.allowedBefore = false
    await time.advance(60_000)
    expect(state().mic).toBe('paused')
    world.hidden = false
    showPage()
    await settled()
    await time.advance(4000)
    expect(state().mic).toBe('off')
  })
})

describe('a dialog that comes to stand ends the listening', () => {
  const PAUSED_FOR_IT = { mic: 'paused', says: PAUSED_BY_DIALOG, holding: false, heard: null, soFar: '', stretch: 'quiet' }

  it('closes every track the moment it stands while the app listens; whatever is said under it, nothing is started, handed over, written or sent', async () => {
    const { hear, world, time, state, draft, listen, dialog } = setup()
    await listen()
    dialog(true)
    expect(hear.cancelled).toBe(1)
    expect(state()).toMatchObject(PAUSED_FOR_IT)
    hear.say('add a gate')
    hear.say('undo')
    await time.advance(10 * HOLD_MS)
    expect(hear.started).toBe(1)
    expect(draft()).toBe('')
    expect(world.sent).toEqual([])
    expect(world.ran).toEqual([])
  })

  it('sends nothing where it opens in the hold of a heard message: the box keeps the words, unsent', async () => {
    const { hear, world, time, state, draft, listen, dialog } = setup()
    await listen()
    hear.say('add a gate')
    expect(state().holding).toBe(true)
    dialog(true)
    await time.advance(10 * HOLD_MS)
    expect(state()).toMatchObject(PAUSED_FOR_IT)
    expect(world.sent).toEqual([])
    expect(draft()).toBe('add a gate')
  })

  it('drops a sentence that is being said: its words are never laid in the box', async () => {
    const { hear, world, time, state, draft, listen, dialog } = setup()
    await listen()
    hear.news('began')
    hear.soFar('add a')
    dialog(true)
    expect(state()).toMatchObject(PAUSED_FOR_IT)
    hear.settled('add a gate')
    await time.advance(10 * HOLD_MS)
    expect(draft()).toBe('')
    expect(world.sent).toEqual([])
  })

  it('leaves the agent’s turn at work: only "Stop the agent" stops an agent', async () => {
    const { hear, world, time, listen, dialog } = setup()
    await listen()
    hear.say('add a gate')
    await time.advance(HOLD_MS)
    expect(world.turn?.working).toBe(true)
    dialog(true)
    expect(world.turn?.working).toBe(true)
    expect(world.ran).toEqual([])
    expect(world.sent).toEqual(['add a gate'])
  })

  it('does not go on by itself: not when the dialog closes, not when a second one closes over the first, not when the page is hidden and shown', async () => {
    const { hear, world, state, listen, dialog, showPage } = setup()
    await listen()
    dialog(true)
    dialog(true)
    dialog(false)
    await settled()
    world.hidden = true
    showPage()
    world.hidden = false
    showPage()
    await settled()
    expect(hear.started).toBe(1)
    expect(state()).toMatchObject(PAUSED_FOR_IT)
  })

  it('goes on at a press once the dialog has gone, with no sentence before the browser’s question, and the sign says why no longer', async () => {
    const { voice, hear, world, time, state, listen, dialog } = setup()
    await listen()
    world.allowedBefore = false
    dialog(true)
    dialog(false)
    await voice.toggle()
    expect(hear.started).toBe(2)
    hear.level(0)
    expect(state()).toMatchObject({ mic: 'on', says: null })
    hear.say('add a queue')
    await time.advance(HOLD_MS)
    expect(world.sent).toEqual(['add a queue'])
  })

  it('opens nothing at a press while the dialog stands: the pause stays, and from off the sign says why', async () => {
    const { voice, hear, state, listen, dialog } = setup()
    await listen()
    dialog(true)
    await voice.toggle()
    expect(hear.started).toBe(1)
    expect(state()).toMatchObject(PAUSED_FOR_IT)

    const fromOff = setup()
    fromOff.dialog(true)
    await fromOff.voice.toggle()
    await settled()
    expect(fromOff.hear.started).toBe(0)
    expect(fromOff.state()).toMatchObject(PAUSED_FOR_IT)
  })

  it('opens nothing when the page is shown again under a dialog that came while it was hidden', async () => {
    const { hear, world, state, listen, dialog, showPage } = setup()
    await listen()
    world.hidden = true
    showPage()
    dialog(true)
    world.hidden = false
    showPage()
    await settled()
    expect(hear.started).toBe(1)
    expect(state()).toMatchObject(PAUSED_FOR_IT)
  })

  it('keeps its sign for as long as the dialog stands and lets it leave by itself once the last one has gone; the microphone is off', async () => {
    const { time, state, listen, dialog } = setup()
    await listen()
    dialog(true)
    await time.advance(60_000)
    expect(state()).toMatchObject(PAUSED_FOR_IT)
    dialog(false)
    await time.advance(3999)
    expect(state().mic).toBe('paused')
    // A second dialog keeps the sign again, whole, until it has gone too.
    dialog(true)
    await time.advance(60_000)
    expect(state().mic).toBe('paused')
    dialog(false)
    await time.advance(4000)
    expect(state()).toMatchObject({ mic: 'off', says: null })
  })

  it('takes its sign away at "Close", and the next listening says nothing of it', async () => {
    const { voice, hear, state, listen, dialog } = setup()
    await listen()
    dialog(true)
    dialog(false)
    voice.off()
    expect(state()).toMatchObject({ mic: 'off', says: null })
    await listen()
    expect(hear.started).toBe(2)
    expect(state()).toMatchObject({ mic: 'on', says: null })
  })

  it('takes the sentence before the browser’s question away as "Not now" does, and ends a press that still asks whether anything can hear: no sign, no track', async () => {
    const { voice, hear, world, state, dialog } = setup()
    world.allowedBefore = false
    await voice.toggle()
    expect(state().mic).toBe('asking')
    dialog(true)
    expect(state()).toMatchObject({ mic: 'off', says: null })
    await voice.goOn()
    expect(hear.started).toBe(0)

    const asks = setup()
    const press = asks.voice.toggle()
    expect(asks.state().mic).toBe('checking')
    asks.dialog(true)
    await press
    await settled()
    expect(asks.hear.started).toBe(0)
    expect(asks.state()).toMatchObject({ mic: 'off', says: null })
  })

  it('opens nothing where it comes after the press and before the recogniser was started', async () => {
    const { voice, hear, state, dialog } = setup()
    const press = voice.toggle()
    while (state().mic !== 'opening') await Promise.resolve()
    expect(hear.started).toBe(0)
    dialog(true)
    await press
    await settled()
    expect(hear.started).toBe(0)
    expect(state()).toMatchObject(PAUSED_FOR_IT)
  })

  it('ends the listening while the browser is still asked for a track: a track given afterwards is never taken', async () => {
    const { voice, hear, state, dialog } = setup()
    await voice.toggle()
    expect(state().mic).toBe('opening')
    expect(hear.started).toBe(1)
    dialog(true)
    expect(hear.cancelled).toBe(1)
    hear.level(0)
    expect(state()).toMatchObject(PAUSED_FOR_IT)
  })
})

describe('the list of commands alone holds the listening, and it goes on by itself when the list has closed', () => {
  const HELD = { mic: 'paused', says: GOES_ON_AFTER_LIST, holding: false, heard: null, soFar: '', stretch: 'quiet' }
  const PAUSED_BY_A_DIALOG = { mic: 'paused', says: PAUSED_BY_DIALOG }
  /** The wait after the list has closed runs out, and what was promised comes about. */
  const waited = async (time: { advance(ms: number): Promise<void> | void }, ms = AFTER_LIST_MS): Promise<void> => {
    await time.advance(ms)
    await settled()
  }

  it('closes every track while the list stands and, where the browser still allows the microphone, starts the recogniser once when the wait after the list ends, with no sentence before the browser’s question and nothing under the head', async () => {
    const { hear, world, time, state, draft, listen, list } = setup()
    await listen()
    list(true)
    expect(hear.cancelled).toBe(1)
    expect(state()).toMatchObject(HELD)
    expect(GOES_ON_AFTER_LIST).toBe('It goes on when the list closes.')
    hear.say('add a gate')
    await time.advance(10 * HOLD_MS)
    expect([hear.started, draft(), world.sent]).toEqual([1, '', []])

    list(false)
    await waited(time, AFTER_LIST_MS - 1)
    expect(hear.started).toBe(1)
    expect(state()).toMatchObject(HELD)
    await waited(time, 1)
    expect(hear.started).toBe(2)
    expect(state()).toMatchObject({ mic: 'opening', says: null })
    hear.level(0)
    expect(state()).toMatchObject({ mic: 'on', says: null, heard: null })
    hear.say('add a queue')
    await time.advance(HOLD_MS)
    expect(world.sent).toEqual(['add a queue'])
  })

  it('leaves the words that the box held before the list where they are, unsent, however long the app listens after it', async () => {
    const { hear, world, time, state, draft, listen, list } = setup()
    await listen()
    hear.say('add a gate')
    expect(state().holding).toBe(true)
    list(true)
    list(false)
    await waited(time)
    hear.level(0)
    await time.advance(10 * HOLD_MS)
    expect(state().mic).toBe('on')
    expect(draft()).toBe('add a gate')
    expect(world.sent).toEqual([])
  })

  it('goes on after each use of the list: twice in a row the recogniser is started three times and ended twice', async () => {
    const { hear, time, state, listen, list } = setup()
    await listen()
    for (const started of [2, 3]) {
      list(true)
      list(false)
      await waited(time)
      hear.level(0)
      expect([hear.started, hear.cancelled, state().mic]).toEqual([started, started - 1, 'on'])
    }
  })

  it('keeps its hold where the list comes again inside the wait, and goes on after that', async () => {
    const { hear, time, state, listen, list } = setup()
    await listen()
    list(true)
    list(false)
    await waited(time, AFTER_LIST_MS - 1)
    list(true)
    await waited(time, 10 * AFTER_LIST_MS)
    expect(hear.started).toBe(1)
    expect(state()).toMatchObject(HELD)
    list(false)
    await waited(time)
    expect(hear.started).toBe(2)
  })

  it('does not go on where a dialog comes inside the wait: it is the pause of a dialog, also after that dialog has gone, and a press goes on', async () => {
    const { voice, hear, time, state, listen, list, dialog } = setup()
    await listen()
    list(true)
    list(false)
    await waited(time, AFTER_LIST_MS - 1)
    dialog(true)
    expect(state()).toMatchObject(PAUSED_BY_A_DIALOG)
    await waited(time, 10 * AFTER_LIST_MS)
    expect(hear.started).toBe(1)
    dialog(false)
    await waited(time, 10 * AFTER_LIST_MS)
    expect(hear.started).toBe(1)
    expect(state()).toMatchObject(PAUSED_BY_A_DIALOG)
    await voice.toggle()
    expect(hear.started).toBe(2)
  })

  it('does not go on where a dialog stands under the list as it comes, or comes while the list stands: the sign of a dialog’s pause leaves by itself once the last has gone', async () => {
    const under = setup()
    await under.listen()
    under.dialog(true)
    expect(under.state()).toMatchObject(PAUSED_BY_A_DIALOG)
    under.dialog(false)
    await waited(under.time, 10 * AFTER_LIST_MS)
    expect(under.hear.started).toBe(1)

    const { hear, time, state, listen, list, dialog } = setup()
    await listen()
    list(true)
    expect(state()).toMatchObject(HELD)
    dialog(true)
    expect(state()).toMatchObject(PAUSED_BY_A_DIALOG)
    dialog(false)
    await waited(time, 3999)
    expect(hear.started).toBe(1)
    expect(state()).toMatchObject(PAUSED_BY_A_DIALOG)
    await waited(time, 1)
    expect(state()).toMatchObject({ mic: 'off', says: null })
    expect(hear.started).toBe(1)
  })

  it('does not go on where the list comes over a pause that another dialog began', async () => {
    const { hear, time, state, listen, list, dialog } = setup()
    await listen()
    dialog(true)
    dialog(false)
    list(true)
    expect(state()).toMatchObject(PAUSED_BY_A_DIALOG)
    list(false)
    await waited(time, 10 * AFTER_LIST_MS)
    expect(hear.started).toBe(1)
    expect(state()).toMatchObject(PAUSED_BY_A_DIALOG)
  })

  it('does not go on where the page is hidden as the list closes, or was hidden and shown again while the list stood', async () => {
    const closes = setup()
    await closes.listen()
    closes.list(true)
    closes.world.hidden = true
    closes.list(false)
    await waited(closes.time, 10 * AFTER_LIST_MS)
    closes.world.hidden = false
    closes.showPage()
    await waited(closes.time, 10 * AFTER_LIST_MS)
    expect(closes.hear.started).toBe(1)

    const { hear, world, time, state, listen, list, showPage } = setup()
    await listen()
    list(true)
    world.hidden = true
    showPage()
    expect(state()).toMatchObject(PAUSED_BY_A_DIALOG)
    world.hidden = false
    showPage()
    await settled()
    expect(hear.started).toBe(1)
    list(false)
    await waited(time, 10 * AFTER_LIST_MS)
    expect(hear.started).toBe(1)

    const inTheWait = setup()
    await inTheWait.listen()
    inTheWait.list(true)
    inTheWait.list(false)
    inTheWait.world.hidden = true
    inTheWait.showPage()
    await waited(inTheWait.time, 10 * AFTER_LIST_MS)
    expect(inTheWait.hear.started).toBe(1)
  })

  it('does not go on where the list comes while the browser is still asked for a track', async () => {
    const { voice, hear, time, state, list } = setup()
    await voice.toggle()
    expect(state().mic).toBe('opening')
    list(true)
    expect(state()).toMatchObject(PAUSED_BY_A_DIALOG)
    list(false)
    await waited(time, 10 * AFTER_LIST_MS)
    expect(hear.started).toBe(1)
  })

  it('is turned off by a turn of the microphone while the list stands and inside the wait: no sign, nothing started', async () => {
    const stands = setup()
    await stands.listen()
    stands.list(true)
    await stands.voice.toggle()
    expect(stands.state()).toMatchObject({ mic: 'off', says: null, fault: null })
    stands.list(false)
    await waited(stands.time, 10 * AFTER_LIST_MS)
    expect(stands.hear.started).toBe(1)
    expect(stands.state().mic).toBe('off')

    const { voice, hear, time, state, listen, list } = setup()
    await listen()
    list(true)
    list(false)
    await waited(time, AFTER_LIST_MS - 1)
    await voice.toggle()
    expect(state()).toMatchObject({ mic: 'off', says: null })
    await waited(time, 10 * AFTER_LIST_MS)
    expect(hear.started).toBe(1)
    expect(state().mic).toBe('off')
  })

  it('asks for no microphone where the drawing has no message box as the wait ends, or a dialog stands then that told nobody', async () => {
    const noBox = setup()
    await noBox.listen()
    noBox.list(true)
    noBox.list(false)
    noBox.world.noBox = 'This diagram is not in the workspace.'
    await waited(noBox.time, 10 * AFTER_LIST_MS)
    expect(noBox.hear.started).toBe(1)
    expect(noBox.state()).toMatchObject({ mic: 'off', says: null })

    const { hear, world, time, state, listen, list } = setup()
    await listen()
    list(true)
    list(false)
    world.dialog = true
    await waited(time, 10 * AFTER_LIST_MS)
    expect(hear.started).toBe(1)
    expect(state()).toMatchObject(PAUSED_BY_A_DIALOG)
  })

  it('does not go on where the browser no longer allows the microphone as the wait ends: its question does not come up by itself, it is the pause of a dialog whose sign leaves by itself, and a press asks', async () => {
    const { voice, hear, world, time, state, listen, list } = setup()
    await listen()
    list(true)
    expect(state()).toMatchObject(HELD)
    // The leave was taken back, or the browser keeps none and would ask again.
    world.allowedBefore = false
    list(false)
    await waited(time)
    expect(hear.started).toBe(1)
    expect(state()).toMatchObject(PAUSED_BY_A_DIALOG)
    await waited(time, 3999)
    expect(hear.started).toBe(1)
    expect(state()).toMatchObject(PAUSED_BY_A_DIALOG)
    await voice.toggle()
    expect(hear.started).toBe(2)
    expect(state()).toMatchObject({ mic: 'opening', says: null })

    const left = setup()
    await left.listen()
    left.list(true)
    left.world.allowedBefore = false
    left.list(false)
    await waited(left.time)
    await waited(left.time, 4000)
    expect(left.state()).toMatchObject({ mic: 'off', says: null })
    expect(left.hear.started).toBe(1)
  })

  it('drops the browser’s answer where the list came again, a dialog came or the microphone was turned off before it: the list keeps its hold and the recogniser is started once after it', async () => {
    /** The wait after the list has ended and the browser has not said yet whether it allows the microphone. */
    const asked = async () => {
      const all = setup()
      let answer = (_allowed: boolean): void => {}
      await all.listen()
      all.list(true)
      all.world.allowedBefore = new Promise<boolean>((done) => (answer = done))
      all.list(false)
      await waited(all.time)
      expect(all.hear.started).toBe(1)
      expect(all.state()).toMatchObject(HELD)
      return { ...all, answer }
    }

    const again = await asked()
    again.list(true)
    again.answer(true)
    await waited(again.time, 10 * AFTER_LIST_MS)
    expect(again.hear.started).toBe(1)
    expect(again.state()).toMatchObject(HELD)
    again.world.allowedBefore = true
    again.list(false)
    await waited(again.time)
    again.hear.level(0)
    await waited(again.time, 10 * AFTER_LIST_MS)
    expect([again.hear.started, again.state().mic]).toEqual([2, 'on'])

    // The list came and went again before the first answer: the second wait alone goes on.
    const twice = await asked()
    twice.list(true)
    twice.list(false)
    twice.answer(true)
    await settled()
    expect(twice.hear.started).toBe(1)
    twice.world.allowedBefore = true
    await waited(twice.time)
    twice.hear.level(0)
    await waited(twice.time, 10 * AFTER_LIST_MS)
    expect([twice.hear.started, twice.state().mic]).toEqual([2, 'on'])

    const other = await asked()
    other.dialog(true)
    other.answer(true)
    await waited(other.time, 10 * AFTER_LIST_MS)
    expect(other.hear.started).toBe(1)
    expect(other.state()).toMatchObject(PAUSED_BY_A_DIALOG)

    const off = await asked()
    await off.voice.toggle()
    off.answer(true)
    await waited(off.time, 10 * AFTER_LIST_MS)
    expect(off.hear.started).toBe(1)
    expect(off.state()).toMatchObject({ mic: 'off', says: null })

    // A row's dialog that the app was asked for before the answer came is not drawn yet either.
    const late = await asked()
    late.world.dialogAsked = true
    late.answer(true)
    await waited(late.time, 10 * AFTER_LIST_MS)
    expect(late.hear.started).toBe(1)
    expect(late.state()).toMatchObject(PAUSED_BY_A_DIALOG)
  })

  it('does not go on where the row of the list asked for a dialog that is not drawn yet as the wait ends: no microphone is asked for, it is the pause of a dialog while that dialog loads, stands and has gone, and a press goes on', async () => {
    const { voice, hear, world, time, state, listen, list, dialog } = setup()
    await listen()
    list(true)
    // The row runs: the list has gone, and the dialog it asked for is still being loaded.
    world.dialogAsked = true
    list(false)
    await waited(time, AFTER_LIST_MS - 1)
    expect(state()).toMatchObject(HELD)
    await waited(time, 1)
    expect(hear.started).toBe(1)
    expect(state()).toMatchObject(PAUSED_BY_A_DIALOG)
    // A second later it is drawn; then it is closed.
    await waited(time, 1000)
    dialog(true)
    await waited(time, 10 * AFTER_LIST_MS)
    expect(hear.started).toBe(1)
    expect(state()).toMatchObject(PAUSED_BY_A_DIALOG)
    world.dialogAsked = false
    dialog(false)
    await waited(time, 10 * AFTER_LIST_MS)
    expect(hear.started).toBe(1)
    expect(state()).toMatchObject(PAUSED_BY_A_DIALOG)
    await voice.toggle()
    expect(hear.started).toBe(2)
    expect(state()).toMatchObject({ mic: 'opening', says: null })

    // Where that dialog never comes, the sign leaves by itself as after any dialog, and nothing was started.
    const never = setup()
    await never.listen()
    never.list(true)
    never.world.dialogAsked = true
    never.list(false)
    await waited(never.time)
    expect(never.state()).toMatchObject(PAUSED_BY_A_DIALOG)
    await waited(never.time, 3999)
    expect(never.state()).toMatchObject(PAUSED_BY_A_DIALOG)
    await waited(never.time, 1)
    expect(never.state()).toMatchObject({ mic: 'off', says: null })
    expect(never.hear.started).toBe(1)
  })

  it('says that a turn of the microphone would turn it off while it listens and while the list holds the listening, and not after the pause of another dialog or with the microphone off', async () => {
    const { voice, state, listen, list, dialog } = setup()
    expect(turnsOff(state())).toBe(false)
    await listen()
    expect(turnsOff(state())).toBe(true)
    list(true)
    expect(turnsOff(state())).toBe(true)
    dialog(true)
    expect(turnsOff(state())).toBe(false)

    const off = setup()
    off.list(true)
    expect(turnsOff(off.state())).toBe(false)
    await off.voice.toggle()
    expect(off.state()).toMatchObject(PAUSED_BY_A_DIALOG)
    voice.off()
  })
})

describe('an answer read aloud', () => {
  const lines = (aloud: ReturnType<typeof setup>['aloud']): string[] => aloud.asked.map((line) => line.text)

  it('reads the answer of a turn that ends, once, with the microphone off and with it on: a short one whole, a long one as its beginning', async () => {
    const { aloud, state, works, ends, readAloud, listen } = setup()
    readAloud(true)
    works('t1')
    expect(state().reading).toBeNull()
    ends('done', 'Added Gate after Builder.')
    expect(state()).toMatchObject({ mic: 'off', reading: 'asked' })
    aloud.begin()
    expect(state().reading).toBe('aloud')
    ends('done', 'Added Gate after Builder.')
    aloud.end()
    expect(state().reading).toBeNull()
    await listen()
    works('t2')
    ends('done', 'One. Two. Three.')
    aloud.begin()
    expect(state()).toMatchObject({ mic: 'on', reading: 'aloud' })
    aloud.end()
    expect(lines(aloud)).toEqual(['Added Gate after Builder.', `One. Two. ${THE_REST}`])
    expect(aloud.asked.every((line) => line.voice?.localService === true)).toBe(true)
  })

  it('reads nothing while the row is off, and with it off follows no chat', () => {
    const { aloud, state, works, ends } = setup()
    works('t1')
    ends('done')
    expect(lines(aloud)).toEqual([])
    expect(state().reading).toBeNull()
  })

  it('never reads a turn that had ended before the row was turned on, a chat that was brought back, a stopped turn or an answer with no words', () => {
    const { aloud, world, works, ends, readAloud, changed } = setup()
    works('t1')
    ends('done', 'Ended before the row was on.')
    readAloud(true)
    changed()
    // A chat that is brought back shows turns that this page never saw working.
    world.turn = { key: 'old', working: false, ended: 'done', text: 'Said yesterday.', made: null }
    changed()
    works('t2')
    ends('stopped', 'Half an answer.')
    works('t3')
    ends('done', '')
    expect(lines(aloud)).toEqual([])
  })

  it('reads a failed turn by the sentence under it', () => {
    const { aloud, works, ends, readAloud } = setup()
    readAloud(true)
    works('t1')
    ends('failed', 'The agent could not finish.')
    expect(lines(aloud)).toEqual(['The agent could not finish.'])
  })

  it('never reads an answer that ends under a dialog or on a hidden page', () => {
    const { aloud, world, works, ends, readAloud, dialog } = setup()
    readAloud(true)
    dialog(true)
    works('t1')
    ends('done')
    dialog(false)
    world.hidden = true
    works('t2')
    ends('done')
    expect(lines(aloud)).toEqual([])
  })

  it('reads one line at a time: a newer answer takes the place of a line that is still read', () => {
    const { aloud, state, answered, readAloud } = setup()
    readAloud(true)
    answered('t1', 'First answer.')
    answered('t2', 'Second answer.')
    expect(aloud.cancelled).toBe(1)
    expect(lines(aloud)).toEqual(['First answer.', 'Second answer.'])
    expect(state().reading).toBe('aloud')
    aloud.end()
    expect(state().reading).toBeNull()
  })

  type At = ReturnType<typeof setup>
  const ROADS: [string, (at: At) => void][] = [
    ['“Quiet” is pressed', ({ voice }) => voice.signPressed()],
    ['the row is turned off', ({ readAloud }) => readAloud(false)],
    ['a dialog comes to stand', ({ dialog }) => dialog(true)],
    ['the list of commands opens', ({ list }) => list(true)],
    ['the page is hidden', ({ world, showPage }) => ((world.hidden = true), showPage())],
    ['another drawing comes onto the stage', ({ world, changed }) => ((world.diagram = 'd2'), changed())],
  ]
  const WITH_THE_MICROPHONE: [string, (at: At) => void][] = [
    ['“quiet” is said', ({ hear }) => hear.say('Quiet.')],
    ['“stop” is said', ({ hear }) => hear.say('stop')],
    ['“stop listening” is said', ({ hear }) => hear.say('stop listening')],
    ['the microphone is turned off', ({ voice }) => voice.off()],
  ]

  it.each(ROADS)('is silent at once when %s, with the microphone off', (_road, take) => {
    const at = setup()
    at.readAloud(true)
    at.answered('t1')
    expect(at.state().reading).toBe('aloud')
    take(at)
    expect(at.aloud.cancelled).toBe(1)
    expect(at.state().reading).toBeNull()
  })

  it.each([...ROADS, ...WITH_THE_MICROPHONE])('is silent at once when %s, with the microphone on', async (_road, take) => {
    const at = setup()
    at.readAloud(true)
    await at.listen()
    at.answered('t1')
    expect(at.state()).toMatchObject({ mic: 'on', reading: 'aloud' })
    take(at)
    expect(at.aloud.cancelled).toBe(1)
    expect(at.state().reading).toBeNull()
  })

  it('says what became of “quiet” and of “stop” that silenced a line, and goes on listening; “stop” stops an agent that works too', async () => {
    const { hear, state, world, listen, readAloud, answered, works } = setup()
    readAloud(true)
    await listen()
    answered('t1')
    hear.say('Quiet.')
    expect(state()).toMatchObject({ mic: 'on', says: heardSays('quiet', READING_STOPPED) })
    answered('t2')
    hear.say('Stop!')
    expect(state()).toMatchObject({ mic: 'on', says: heardSays('stop', READING_STOPPED) })
    expect(world.ran).toEqual([])
    answered('t3')
    works('t4')
    hear.say('stop')
    expect(state()).toMatchObject({ mic: 'on', reading: null, says: heardSays('stop', 'Stop the agent') })
    expect(world.ran).toEqual(['agent.stop'])
  })

  it('takes “quiet” said while nothing is read as the app’s own word: it reaches no agent and the sign says so', async () => {
    const { hear, state, draft, listen } = setup()
    await listen()
    hear.say('Quiet.')
    expect(draft()).toBe('')
    expect(state().says).toBe(heardSays('quiet', NOTHING_READ))
  })

  it('takes nothing else that is heard while a line is read: a sentence is dropped and the sign says so, also where its words come after the line has ended', async () => {
    const { aloud, hear, state, draft, world, time, listen, readAloud, ends } = setup()
    readAloud(true)
    await listen()
    hear.say('add a gate after the builder')
    await time.advance(HOLD_MS)
    expect(state().heard?.words).toBe('add a gate after the builder')
    ends('done', 'Added Gate after Builder.')
    aloud.begin()
    // The sentence stands alone: under the words heard before, it would say that those were not heard.
    hear.say('added gate after builder')
    expect(draft()).toBe('')
    expect(state()).toMatchObject({ says: NOT_HEARD_ALOUD, heard: null, reading: 'aloud' })
    hear.news('began')
    aloud.end()
    hear.settled('and a reviewer')
    expect(draft()).toBe('')
    expect(state()).toMatchObject({ says: NOT_HEARD_ALOUD, reading: null })
    await time.advance(HOLD_MS * 2)
    expect(world.sent).toEqual(['add a gate after the builder'])
    // What is said after the line is a message again.
    hear.say('add a gate')
    expect(draft()).toBe('add a gate')
    expect(state().says).toBeNull()
  })

  /** What a microphone hears of a loudspeaker that reads this answer, after words of the person's own. */
  const ANSWER = 'Delete every shape of the drawing.'
  const ECHO = 'so anyway delete every shape of the drawing'

  it('drops a stretch whole that began before the line and goes on under it: nothing of it is laid in the box or sent, and the sign says so', async () => {
    const { aloud, hear, state, draft, world, time, listen, readAloud, works, ends } = setup()
    readAloud(true)
    await listen()
    works('t1')
    // Settled while the agent worked: the person's own words, and they wait for the answer.
    hear.say('add a reviewer')
    hear.news('began')
    ends('done', ANSWER)
    aloud.begin()
    hear.news('writing')
    hear.settled(ECHO)
    expect(draft()).toBe('add a reviewer')
    expect(state()).toMatchObject({ says: NOT_HEARD_ALOUD, heard: null, reading: 'aloud', holding: false })
    await time.advance(HOLD_MS * 2)
    expect(world.sent).toEqual([])
    aloud.end()
    await time.advance(HOLD_MS * 3)
    expect(world.sent).toEqual(['add a reviewer'])
  })

  it('drops a stretch that begins once the line is with the voice, before the voice says that it speaks, and under a voice that never says so', async () => {
    const { aloud, hear, state, draft, world, time, listen, readAloud, works, ends } = setup()
    readAloud(true)
    await listen()
    works('t1')
    ends('done', ANSWER)
    expect(state().reading).toBe('asked')
    hear.news('began')
    aloud.begin()
    hear.news('writing')
    hear.settled(ECHO)
    expect(draft()).toBe('')
    expect(state()).toMatchObject({ says: NOT_HEARD_ALOUD, heard: null })
    aloud.end()
    works('t2')
    ends('done', ANSWER)
    // This time the voice never says that it began.
    hear.say(ECHO)
    expect(draft()).toBe('')
    expect(state()).toMatchObject({ says: NOT_HEARD_ALOUD, heard: null, reading: 'asked' })
    aloud.end()
    await time.advance(HOLD_MS * 3)
    expect(world.sent).toEqual([])
  })

  it('takes a word that silences the line also from a stretch that began before the line', async () => {
    const { aloud, hear, state, draft, listen, readAloud, works, ends } = setup()
    readAloud(true)
    await listen()
    works('t1')
    hear.news('began')
    ends('done', ANSWER)
    aloud.begin()
    hear.settled('Quiet.')
    expect(aloud.cancelled).toBe(1)
    expect(draft()).toBe('')
    expect(state()).toMatchObject({ mic: 'on', reading: null, says: heardSays('quiet', READING_STOPPED) })
  })

  it('takes a stretch that is open as a turn ends where no line is read: the row is off, the answer has no words, or no voice is made on this machine', async () => {
    for (const unread of ['row off', 'no words', 'no voice'] as const) {
      const { aloud, hear, draft, world, time, listen, readAloud, works, ends } = setup()
      if (unread === 'no voice') aloud.voices = [REMOTE_DEFAULT]
      readAloud(unread !== 'row off')
      await listen()
      works('t1')
      hear.news('began')
      ends('done', unread === 'no words' ? '---' : ANSWER)
      hear.settled('add a reviewer')
      expect(draft()).toBe('add a reviewer')
      await time.advance(HOLD_MS)
      expect(world.sent).toEqual(['add a reviewer'])
      expect(aloud.asked).toEqual([])
    }
  })

  it('says once that the browser did not read an answer, or that the voice failed: the reading ends at once and the answer stays in the chat', () => {
    const { aloud, state, world, works, ends, readAloud } = setup()
    readAloud(true)
    works('t1')
    ends('done')
    aloud.refuse()
    expect(state().reading).toBeNull()
    works('t2')
    ends('done')
    aloud.begin()
    aloud.fail()
    expect(state().reading).toBeNull()
    expect(world.toasts).toEqual([NOT_READ.refused, NOT_READ.failed])
  })

  it('reads nothing and says nothing where the browser has no voice made on this machine', () => {
    const { aloud, state, world, works, ends, readAloud } = setup()
    aloud.voices = [REMOTE_DEFAULT]
    readAloud(true)
    works('t1')
    ends('done')
    expect(lines(aloud)).toEqual([])
    expect(state().reading).toBeNull()
    expect(world.toasts).toEqual([])
  })

  it('does not turn the microphone off by a press that lands as the line ends: a later press does', async () => {
    const { aloud, voice, state, time, listen, readAloud, answered } = setup()
    readAloud(true)
    await listen()
    answered('t1')
    aloud.end()
    voice.signPressed()
    expect(state().mic).toBe('on')
    await time.advance(AIMED_MS)
    voice.signPressed()
    expect(state().mic).toBe('off')
  })

  it('silences a line that neither ends nor fails at its bound: the sign never stays for a voice that has gone still, and no voice speaks on without its sign', async () => {
    const { aloud, hear, state, world, time, listen, readAloud, answered } = setup()
    readAloud(true)
    await listen()
    answered('t1', 'Added Gate after Builder.')
    await time.advance(longestMs('Added Gate after Builder.') - 1)
    expect(state().reading).toBe('aloud')
    expect(aloud.cancelled).toBe(0)
    await time.advance(1)
    expect(state().reading).toBeNull()
    expect(aloud.cancelled).toBe(1)
    expect(world.toasts).toEqual([])
    // The next answer is read at once, and can be silenced.
    answered('t2', 'Next.')
    expect(state().reading).toBe('aloud')
    hear.say('quiet')
    expect(aloud.cancelled).toBe(2)
    expect(state()).toMatchObject({ reading: null, says: heardSays('quiet', READING_STOPPED) })
  })

  it('counts the bound of a line from when the voice begins it: a voice that begins late is read under its sign for as long', async () => {
    const { aloud, state, time, works, ends, readAloud } = setup()
    readAloud(true)
    works('t1')
    ends('done', 'Done.')
    await time.advance(BEGINS_WITHIN_MS - 1)
    expect(state().reading).toBe('asked')
    aloud.begin()
    await time.advance(longestMs('Done.') - 1)
    expect(state().reading).toBe('aloud')
    expect(aloud.cancelled).toBe(0)
    await time.advance(1)
    expect(state().reading).toBeNull()
    expect(aloud.cancelled).toBe(1)
  })

  it('silences a voice that does not begin an answer in time and says once that the answer was not read: it never speaks later, with no sign', async () => {
    const { aloud, state, world, time, works, ends, readAloud } = setup()
    readAloud(true)
    works('t1')
    ends('done', 'Done.')
    await time.advance(BEGINS_WITHIN_MS - 1)
    expect(state().reading).toBe('asked')
    expect(aloud.cancelled).toBe(0)
    await time.advance(1)
    expect(state().reading).toBeNull()
    expect(aloud.cancelled).toBe(1)
    expect(world.toasts).toEqual([NOT_READ.failed])
    aloud.begin()
    await time.advance(longestMs('Done.') * 2)
    expect(state().reading).toBeNull()
    expect(aloud.cancelled).toBe(1)
    expect(world.toasts).toEqual([NOT_READ.failed])
  })

  describe('of a spoken turn that made a diagram', () => {
    const MADE = { line: 'Created the diagram "Night shift"', diagram: 'yard' }

    /** The row is on, the microphone listens, and a spoken turn ends having made `made`: its line is with the voice. */
    const spokenTurnMade = async (made: TurnSeen['made'] = MADE, held: Promise<void> | null = null) => {
      const the = setup()
      the.world.workspace = { yard: 'Night shift' }
      the.world.held = held
      the.readAloud(true)
      await the.listen()
      the.hear.say('draw the night shift')
      await the.time.advance(HOLD_MS)
      the.ends('done', 'Drew the night shift.', made)
      await settled()
      return the
    }

    it.each<[string, (the: ReturnType<typeof setup>) => void]>([
      ['Quiet pressed', ({ voice }) => voice.signPressed()],
      ['“quiet” said there', ({ hear }) => hear.say('quiet')],
      ['“stop” said there', ({ hear }) => hear.say('stop')],
      ['“stop listening” said there', ({ hear }) => hear.say('stop listening')],
      ['a dialog', ({ dialog }) => dialog(true)],
      ['the hidden page', ({ world, showPage }) => ((world.hidden = true), showPage())],
      ['the row turned off', ({ readAloud }) => readAloud(false)],
      ['another drawing', ({ world, changed }) => ((world.diagram = 'd1'), changed())],
    ])('still silences the line on the made diagram by %s', async (_by, silence) => {
      const the = await spokenTurnMade()
      the.aloud.begin()
      expect(the.state()).toMatchObject({ reading: 'aloud' })
      expect(the.world.diagram).toBe('yard')
      silence(the)
      expect(the.aloud.cancelled).toBe(1)
      expect(the.state().reading).toBeNull()
    })

    it('silences the line by a drawing that is not the made one and comes first, while the made one is waited for', async () => {
      let bring = (): void => {}
      const the = await spokenTurnMade(MADE, new Promise((done) => (bring = done)))
      expect(the.state().reading).toBe('asked')
      the.world.diagram = 'elsewhere'
      the.changed()
      expect(the.aloud.cancelled).toBe(1)
      expect(the.state().reading).toBeNull()
      bring()
      await settled()
      expect(the.aloud.cancelled).toBe(1)
    })

    it('reads the line to its end where the workspace is not asked or the server named none, and a drawing that comes later silences it', async () => {
      for (const made of [{ line: MADE.line }, { line: MADE.line, diagram: 'not-in-the-workspace' }]) {
        const the = await spokenTurnMade(made)
        expect(the.world.diagram).toBe('d1')
        expect(the.aloud.asked).toHaveLength(1)
        expect(the.aloud.cancelled).toBe(0)
        the.aloud.begin()
        the.aloud.end()
        expect(the.state().reading).toBeNull()
      }
      const the = await spokenTurnMade({ line: MADE.line, diagram: 'not-in-the-workspace' })
      the.world.diagram = 'not-in-the-workspace'
      the.changed()
      expect(the.aloud.cancelled).toBe(1)
    })

    it('lays nothing that is heard under the line into the box of either drawing and sends none of it, whenever its stretch began; what waited in the first box stays there', async () => {
      const { hear, aloud, world, time, listen, ends, readAloud } = setup()
      world.workspace = { yard: 'Night shift' }
      readAloud(true)
      await listen()
      hear.say('draw the night shift')
      await time.advance(HOLD_MS)
      hear.say('with a second gate')
      // One stretch is open as the line begins, one begins under the line before the new drawing, one after it.
      hear.news('began')
      let bring = (): void => {}
      world.held = new Promise((done) => (bring = done))
      ends('done', 'Drew the night shift.', MADE)
      hear.news('began')
      bring()
      await settled()
      expect(world.diagram).toBe('yard')
      hear.settled('drew the night')
      hear.settled('shift')
      hear.say('drew the night shift')
      aloud.begin()
      aloud.end()
      await time.advance(HOLD_MS * 3)
      expect(aloud.cancelled).toBe(0)
      expect(world.sent).toEqual(['draw the night shift'])
      expect(world.drafts).toMatchObject({ d1: 'with a second gate' })
      expect(world.drafts.yard ?? '').toBe('')
    })

    it('leaves a diagram that a typed turn made where it is and reads the answer to its end', async () => {
      const { aloud, world, state, listen, works, ends, readAloud } = setup()
      world.workspace = { yard: 'Night shift' }
      readAloud(true)
      await listen()
      works('typed')
      ends('done', 'Drew the night shift.', MADE)
      await settled()
      expect(world.shown).toEqual([])
      expect(aloud.asked).toHaveLength(1)
      aloud.begin()
      aloud.end()
      expect(aloud.cancelled).toBe(0)
      expect(state().reading).toBeNull()
    })
  })
})

describe('the last answer read once by the speech service of the server, at a press', () => {
  type Set = ReturnType<typeof setup>
  const GATE = 'Added Gate after Builder.'
  const answers = (set: Set, text = GATE): void => {
    set.works('t1')
    set.ends('done', text)
  }
  /** A press whose voice the server holds back until the row lets it come. */
  const pressHeld = (set: Set): { press: Promise<void>; comes(): void } => {
    let comes = (): void => {}
    set.world.serviceHeld = new Promise((done) => (comes = done))
    return { press: set.voice.speakAnswer(), comes }
  }

  it.each([true, false])('sends nothing over a whole turn without the press, with the row of reading aloud on (%s) and off', (on) => {
    const set = setup()
    set.readAloud(on)
    answers(set)
    expect([set.world.serviceAsked, set.fetched.lines]).toEqual([0, []])
  })

  it('reads the line that goes once: the sign stands from the sending on and leaves when the line is over', async () => {
    const set = setup()
    answers(set, 'One. Two. Three.')
    await set.voice.speakAnswer()
    expect([set.fetched.lines, set.state().reading, set.world.toasts]).toEqual([[`One. Two. ${THE_REST}`], 'aloud', []])
    set.fetched.tell?.('ended')
    expect([set.state().reading, set.fetched.lines.length, set.world.serviceAsked]).toEqual([null, 1, 1])
  })

  it('says once that the answer could not be read where the line of the service neither ends nor fails within its bound: it is silenced and the sign leaves', async () => {
    const set = setup()
    answers(set)
    await set.voice.speakAnswer()
    await set.time.advance(longestMs(GATE) - 1)
    expect([set.state().reading, set.fetched.silenced, set.world.toasts]).toEqual(['aloud', 0, []])
    await set.time.advance(1)
    expect([set.state().reading, set.fetched.silenced, set.world.toasts]).toEqual([null, 1, [NOT_READ.failed]])
  })

  it('takes a press while the line is read for Quiet: the line is silenced and nothing is sent', async () => {
    const set = setup()
    answers(set)
    await set.voice.speakAnswer()
    await set.voice.speakAnswer()
    expect([set.fetched.silenced, set.state().reading, set.fetched.lines.length, set.world.serviceAsked]).toEqual([1, null, 1, 1])
  })

  it('takes a press while the server is still asked for its voice for Quiet too', async () => {
    const set = setup()
    answers(set)
    const { press, comes } = pressHeld(set)
    await set.voice.speakAnswer()
    comes()
    await press
    expect([set.fetched.lines, set.state().reading, set.world.serviceAsked]).toEqual([[], null, 1])
  })

  it.each<[string, (set: Set) => void, string | null]>([
    ['the chat has no answer yet', () => {}, ANSWER_NOT_SENT.none],
    ['the agent works still', (set) => set.works('t1'), ANSWER_NOT_SENT.working],
    ['the answer was stopped', (set) => (set.works('t1'), set.ends('stopped', 'Half an answer.')), ANSWER_NOT_SENT.stopped],
    ['the answer is empty', (set) => answers(set, ' \n'), ANSWER_NOT_SENT.noWords],
    ['a talk is presented', (set) => (answers(set), set.show(ANSWER_NOT_SENT.presenting)), ANSWER_NOT_SENT.presenting],
    ['a take is recorded', (set) => (answers(set), set.show(ANSWER_NOT_SENT.recording)), ANSWER_NOT_SENT.recording],
    ['the person did not ask for the answer on this page', (set) => (answers(set), (set.world.askedHere = false)), ANSWER_NOT_SENT.notAsked],
    ['the page is hidden', (set) => (answers(set), (set.world.hidden = true)), null],
    ['a dialog stands', (set) => (answers(set), set.dialog(true)), null],
  ])('refuses in the function that sends, with no row asked, where %s', async (_name, arrange, why) => {
    const set = setup()
    arrange(set)
    expect(set.voice.whyNotSpoken()).toBe(why)
    await set.voice.speakAnswer()
    expect([set.world.serviceAsked, set.fetched.lines, set.world.toasts, set.state().reading]).toEqual([0, [], [], null])
  })

  it('silences the line and ends its request where a talk begins to be presented or a take to be recorded', async () => {
    const set = setup()
    answers(set)
    await set.voice.speakAnswer()
    set.show(ANSWER_NOT_SENT.recording)
    expect([set.fetched.silenced, set.state().reading]).toEqual([1, null])
  })

  it('leaves a line of the voice of the computer as it is where a show begins', () => {
    const set = setup()
    set.readAloud(true)
    set.answered('t1')
    set.show(ANSWER_NOT_SENT.presenting)
    expect([set.aloud.cancelled, set.state().reading]).toEqual([0, 'aloud'])
  })

  it.each<[string, (set: Set) => void]>([
    ['a talk begins to be presented', (set) => set.show(ANSWER_NOT_SENT.presenting)],
    ['the page is hidden', (set) => (set.world.hidden = true)],
    ['a dialog comes to stand', (set) => set.dialog(true)],
    ['the agent works on another turn', (set) => set.works('t2')],
  ])('sends nothing where %s while the server is asked for its voice', async (_name, happens) => {
    const set = setup()
    answers(set)
    const { press, comes } = pressHeld(set)
    happens(set)
    comes()
    await press
    expect([set.fetched.lines, set.state().reading]).toEqual([[], null])
  })

  it('is silenced by a dialog that comes to stand', async () => {
    const set = setup()
    answers(set)
    await set.voice.speakAnswer()
    set.dialog(true)
    expect([set.fetched.silenced, set.state().reading]).toEqual([1, null])
  })

  it('silences a line of the voice of the computer, and is silenced by the next one', async () => {
    const set = setup()
    set.readAloud(true)
    set.answered('t1')
    await set.voice.speakAnswer()
    expect([set.aloud.cancelled, set.fetched.lines, set.state().reading]).toEqual([1, [GATE], 'aloud'])
    set.answered('t2', 'Then the judge.')
    expect([set.fetched.silenced, set.state().reading]).toEqual([1, 'aloud'])
  })

  it('says once that part was left out where the sentence stands in the line that goes, and nothing where it does not', async () => {
    const find = `api_key: ${madeUp(20, 3)}`
    const set = setup()
    answers(set, ['First the builder.', find, 'Then the judge.'].join('\n'))
    await set.voice.speakAnswer()
    expect([set.fetched.lines, set.world.toasts]).toEqual([[`First the builder. ${LEFT_OUT} ${THE_REST}`], [SECRET_NOT_READ]])
    const behind = setup()
    answers(behind, ['One. Two.', '', find].join('\n'))
    await behind.voice.speakAnswer()
    expect([behind.fetched.lines, behind.world.toasts]).toEqual([[`One. Two. ${THE_REST}`], []])
  })

  it('says in one message that no speech service is ready, and reads nothing', async () => {
    const set = setup()
    set.world.service = 'none'
    answers(set)
    await set.voice.speakAnswer()
    expect([set.world.toasts, set.fetched.lines, set.state().reading]).toEqual([[NO_SERVICE], [], null])
  })

  it('says the standing message where the server names no voice, where the line fails and where the browser refuses its sound', async () => {
    const set = setup()
    set.world.service = 'failed'
    answers(set)
    await set.voice.speakAnswer()
    set.world.service = 'ready'
    for (const news of ['failed', 'refused'] as const) {
      await set.voice.speakAnswer()
      set.fetched.tell?.(news)
    }
    expect([set.world.toasts, set.state().reading]).toEqual([[NOT_READ.failed, NOT_READ.failed, NOT_READ.refused], null])
  })

  it('asks no server and says that there are no words where the first lines of the answer are code alone', async () => {
    const set = setup()
    answers(set, ['```', 'const gate = 1', '```'].join('\n'))
    await set.voice.speakAnswer()
    expect([set.world.serviceAsked, set.world.toasts]).toEqual([0, [ANSWER_NOT_SENT.noWords]])
  })

  describe('by the row of each speech service', () => {
    const [FIRST, SECOND] = SPEECH_SERVICES

    it('asks the service of the row alone, and the first where a call names none', async () => {
      const set = setup()
      answers(set)
      await set.voice.speakAnswer(SECOND)
      set.fetched.tell?.('ended')
      await set.voice.speakAnswer(FIRST)
      set.fetched.tell?.('ended')
      await set.voice.speakAnswer()
      expect([set.world.askedFor, set.fetched.lines.length, set.world.toasts]).toEqual([['cartesia', 'elevenlabs', 'elevenlabs'], 3, []])
    })

    it.each([
      [FIRST, SECOND],
      [SECOND, FIRST],
    ])('rests with the variable where the page was not told of the service, before every other reason, and a press of that row asks nothing: without %o', async (absent, told) => {
      const set = setup()
      set.world.told = [told.id]
      expect([set.voice.whyNotSpoken(absent), set.voice.whyNotSpoken(told)]).toEqual([notHanded(absent), ANSWER_NOT_SENT.none])
      answers(set)
      expect([set.voice.whyNotSpoken(absent), set.voice.whyNotSpoken(told)]).toEqual([notHanded(absent), null])
      await set.voice.speakAnswer(absent)
      expect([set.world.serviceAsked, set.fetched.lines, set.world.toasts]).toEqual([0, [], []])
      await set.voice.speakAnswer(told)
      expect([set.world.askedFor, set.fetched.lines.length]).toEqual([[told.id], 1])
    })

    it('rests both rows where the page was told of no service: no press asks anything', async () => {
      const set = setup()
      set.world.told = []
      answers(set)
      for (const service of SPEECH_SERVICES) await set.voice.speakAnswer(service)
      expect([SPEECH_SERVICES.map((service) => set.voice.whyNotSpoken(service)), set.world.serviceAsked, set.fetched.lines]).toEqual([SPEECH_SERVICES.map(notHanded), 0, []])
    })

    it('takes a press of either row for Quiet while a line of the other is read, and while the other waits for its voice: nothing is sent', async () => {
      const set = setup()
      answers(set)
      await set.voice.speakAnswer(FIRST)
      await set.voice.speakAnswer(SECOND)
      expect([set.fetched.silenced, set.state().reading, set.fetched.lines.length, set.world.askedFor]).toEqual([1, null, 1, ['elevenlabs']])
      set.world.serviceHeld = new Promise(() => {})
      void set.voice.speakAnswer(SECOND)
      await set.voice.speakAnswer(FIRST)
      expect([set.fetched.lines.length, set.world.askedFor]).toEqual([1, ['elevenlabs', 'cartesia']])
    })

    it('says the sign for no service, and sends nothing, where the server named a service as the page loaded and has none at the press', async () => {
      const set = setup()
      set.world.service = 'none'
      answers(set)
      await set.voice.speakAnswer(SECOND)
      expect([set.world.askedFor, set.fetched.lines, set.world.toasts]).toEqual([['cartesia'], [], [NO_SERVICE]])
    })
  })
})
