import { useStore } from 'zustand'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { getCommand, runCommand } from '../../commands/registry'
import { openDiagramOfWorkspace } from '../../remote/openDiagram'
import { useTake } from '../../record/takeSession'
import { agentApi } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { messageLife, useUI } from '../../store/uiStore'
import { browsersOwnVoice, voicesNotOffered } from '../../voice/aloud/browsersOwn'
import { createPlayer } from '../../voice/aloud/player'
import type { Player } from '../../voice/aloud/player'
import { browserMicrophone } from '../../voice/microphone'
import type { Recogniser } from '../../voice/recogniser'
import { throughServer } from '../../voice/throughServer'
import { agent, mayAskServer } from '../agent/agent'
import { dialogStands, onDialogs, oneDialogStands } from '../kit/focus'
import { lookForAgent } from '../agent/asking'
import { endWords, isWorking, turnText } from '../agent/chat'
import type { ChatTurn } from '../agent/chat'
import { parseRichText } from '../agent/textBlocks'
import { aloudWay } from './aloudWay'
import { openHearing } from './hearing/open'
import { aboutHearing, hearingServer } from './server'
import { pageSounder, serviceDoor } from './serviceDoor'
import type { ServiceDoor } from './serviceDoor'
import { createServicesHanded } from './servicesHanded'
import { keptVoice } from './serviceVoiceKept'
import { sendWay } from './sendWay'
import { createVoice } from './store'
import type { ChatDoor, TurnSeen, VoiceState } from './store'
import { askedByPerson } from './turnOfPerson'
import { voiceChoice } from './voiceChoice'
import { noBoxHere } from './where'
import { ANSWER_NOT_SENT, EVERY_VOICE_SHARES_ITS_NAME, MADE_A_DIAGRAM, NO_VOICE_HERE } from './words'

const lastOfChat = (): ChatTurn | undefined => agent.store.getState().chats[useRemote.getState().documentId ?? '']?.turns.at(-1)

/** The answer of a turn as it was written; of a failed turn, the sentence under it. */
const writtenIn = (turn: ChatTurn): string => (turn.status === 'failed' ? (endWords(turn) ?? '') : turnText(turn))

/** The chat of the drawing on the stage, through the chat's own store and nothing beside it. */
const chat: ChatDoor = {
  diagram: () => useRemote.getState().documentId,
  noBox: noBoxHere,
  ready() {
    lookForAgent()
    const knows = (): boolean => !['unknown', 'checking'].includes(agent.store.getState().service)
    return new Promise((done) => {
      if (knows()) return done()
      const stop = agent.store.subscribe(() => {
        if (!knows()) return
        stop()
        done()
      })
    })
  },
  open: (diagram) => agent.openChat(diagram),
  show: async (diagram) => ((await openDiagramOfWorkspace(diagram)) ? useDoc.getState().doc.name.trim() : null),
  draft: () => agent.currentDraft(),
  setDraft: (text) => agent.setDraft(text),
  lastTurn(): TurnSeen | undefined {
    const turn = lastOfChat()
    if (turn === undefined) return undefined
    const working = isWorking(turn)
    const made = turn.items.flatMap((item) => (item.type === 'activity' ? item.lines : [])).find((one) => one.line.startsWith(MADE_A_DIAGRAM))
    return { key: turn.key, working, ended: working ? null : turn.status === 'done' || turn.status === 'stopped' ? turn.status : 'failed', text: turn.status === 'failed' ? (turn.error ?? '') : turnText(turn), made: made ?? null }
  },
  answer() {
    const turn = lastOfChat()
    return turn === undefined ? [] : parseRichText(writtenIn(turn))
  },
  written() {
    const turn = lastOfChat()
    return turn === undefined ? { text: '', asked: false } : { text: writtenIn(turn), asked: askedByPerson(turn) }
  },
  subscribe(listener) {
    const stops = [agent.store.subscribe(listener), useRemote.subscribe(listener)]
    return () => stops.forEach((stop) => stop())
  },
}

/** Whisper through the app's own server on a microphone of this page: one for talking, one for "Try it". */
export function whisperHere(hand: 'voice' | 'trial'): Recogniser {
  return throughServer({
    microphone: browserMicrophone(),
    server: hearingServer(hand),
    now: () => performance.now(),
    later: (then, ms) => void globalThis.setTimeout(then, ms),
  })
}

/** Whether the browser already lets this page use the microphone: then no sentence stands before its own question. */
export async function allowedBefore(): Promise<boolean> {
  try {
    return (await navigator.permissions.query({ name: 'microphone' as PermissionName })).state === 'granted'
  } catch {
    return false
  }
}

/** The browser's own voice, made on this machine: it says an answer's line, one at a time, with the voice that a person chose. */
const player = createPlayer({
  speaker: browsersOwnVoice(globalThis, () => voiceChoice.getState().key),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
})

/** Whether this browser has a voice made on this computer to read an answer aloud with. */
export const canReadAloud = (): boolean => player.canSpeak()

/**
 * Why no voice reads aloud in this browser: an online voice bears the name of each voice of this computer, or
 * the browser lists none. The command's reason and the part of Settings read this one answer.
 */
export const whyNoVoice = (): string => (voicesNotOffered().length > 0 ? EVERY_VOICE_SHARES_ITS_NAME : NO_VOICE_HERE)

/** The same player for the sentence that lets a person hear a voice in Settings: an answer and that sentence are never said at once. */
export const previewPlayer: Pick<Player, 'say' | 'stop'> = player

/** Talking to the agent in this page: Whisper through the app's own server, and the answer read aloud by the browser's own voice. */
const ofPage = (path: string, init?: RequestInit): Promise<Response> => globalThis.fetch(path, init)

/** Which speech services the server of this page was handed, as the server said it: read when the line of the page to its server comes up, and never when this module is loaded. */
export const servicesHanded = createServicesHanded({ mayAskServer, serverIsThere: (again) => agentApi.serverIsThere(again), fetch: ofPage })
useRemote.subscribe((state, before) => {
  if (state.connected && !before.connected) void servicesHanded.read()
})

const door = serviceDoor({ fetch: ofPage, sounder: pageSounder(globalThis), kept: keptVoice })

/** For Settings, inside a press there: one page of the voices of a speech service of the server of this page. No text is sent. */
export const voicesPage: ServiceDoor['voicesPage'] = (service, signal) => door.voicesPage(service, signal)

/** For Settings, inside a press of "Hear it" there: a voice of a speech service, to say one sentence of the app with through `previewPlayer`. */
export const voiceHeard: ServiceDoor['heard'] = (service, voice) => door.heard(service, voice)

export const voice = createVoice({
  recogniser: whisperHere('voice'),
  about: aboutHearing,
  allowedBefore,
  chat,
  command: (id) => ({
    title: getCommand(id)?.title ?? id,
    run: () => runCommand(id),
    whyNot: () => commandUnavailable(id) ?? commandHint(id),
  }),
  sendsByItself: () => sendWay.getState().way === 'pause',
  readsAloud: () => aloudWay.getState().on,
  player,
  // The commands are registered, and with them this module is loaded, where there is no page too (the command line's and the tests' Node).
  // Every dialog that stands on the page, whichever store opened it.
  dialogOpen: () => globalThis.document !== undefined && dialogStands(),
  // The list of commands by any of its doors, with no other dialog under it or over it.
  listAlone: () => globalThis.document !== undefined && useUI.getState().dialog === 'palette' && oneDialogStands(),
  // The dialog that the app was asked for, from the row that asks on: one whose part is fetched first is drawn later.
  dialogAsked: () => useUI.getState().dialog !== null,
  onDialogs,
  pageHidden: () => globalThis.document?.visibilityState === 'hidden',
  onPageShown: (listener) => globalThis.document?.addEventListener('visibilitychange', listener),
  now: () => Date.now(),
  life: (line) => messageLife(line),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
  toast: (message) => useUI.getState().toast(message),
  service: { told: servicesHanded.told, speaker: door.speaker, voiceGone: door.voiceGone },
  showSays: () => (useUI.getState().presenting ? ANSWER_NOT_SENT.presenting : useTake.getState().phase === 'recording' ? ANSWER_NOT_SENT.recording : null),
  onShow(listener) {
    useUI.subscribe(listener)
    useTake.subscribe(listener)
  },
})

sendWay.subscribe(() => voice.sendWayChanged())
aloudWay.subscribe(() => voice.aloudChanged())

/** From a fault's sentence, in the sign or under the box, to "How the app hears": the sentence is answered and leaves. */
export function fromFaultToHearing(): void {
  voice.faultRead()
  openHearing()
}

/** A slice of what talking stands at, for components. */
export function useVoice<T>(selector: (state: VoiceState) => T): T {
  return useStore(voice.store, selector)
}
