import { describe, expect, it } from 'vitest'
import type { HearingAbout } from '../../voice/about'
import { HOLD_MS } from '../../voice/pause'
import { scriptedRecogniser } from '../../voice/testing/scriptedRecogniser'
import { clock } from '../agent/testing/fakeAgent'
import { createVoice } from './store'
import type { TurnSeen } from './store'
import { AGENT_WORKING, DIALOG_OPEN, DRAWING_CHANGED, DROPPED, FAULT, NOT_SENT_AFTER, nowOn, PAUSED_BY_DIALOG, SAY_SEND_IT } from './words'

const ABOUT: HearingAbout = { way: 'whisper', where: 'this machine', answers: true }

/** Lets what was promised come about: the store asks the browser and the chat before it listens again. */
async function settled(): Promise<void> {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

/** The store on a scripted recogniser, a chat and a Composer of the test's own, and a clock moved by hand. */
function setup() {
  const time = clock()
  const { recogniser, hear } = scriptedRecogniser()
  const world = {
    diagram: 'd1' as string | null,
    noBox: null as string | null,
    drafts: { d1: '' } as Record<string, string>,
    turn: undefined as TurnSeen | undefined,
    about: ABOUT as HearingAbout | null,
    allowedBefore: true,
    dialog: false,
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
    toasts: [] as string[],
  }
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
    onDialogs: (listener) => void dialogListeners.add(listener),
    sendsByItself: () => world.sendsByItself,
    pageHidden: () => world.hidden,
    onPageShown: (listener) => void pageListeners.add(listener),
    now: time.now,
    life: () => 4000,
    setTimeout: time.setTimeout,
    clearTimeout: time.clearTimeout,
    toast: (message) => void world.toasts.push(message),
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
  /** Turns the microphone on: the press, and the first sound the microphone hands over. */
  const listen = async (): Promise<void> => {
    await voice.toggle()
    hear.level(0)
  }
  const state = () => voice.store.getState()
  /** A dialog comes to stand, or the last one has gone, and says so. */
  const dialog = (stands: boolean): void => {
    world.dialog = stands
    dialogListeners.forEach((listener) => listener())
  }
  return { voice, hear, world, time, state, draft, listen, ends, changed, dialog, showPage: () => pageListeners.forEach((listener) => listener()) }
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
