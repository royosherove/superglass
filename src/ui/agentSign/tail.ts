import { useMemo, useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { MOST_AT_WORK } from '../../api/atWork'
import { tailLine } from '../../api/tailLine'
import { agentApi } from '../../remote/agent'
import type { AgentClient, AgentEvent, AgentStreamSignal } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { agent, useAgent } from '../agent/agent'
import { endWords } from '../agent/chat'
import type { ChatTurn } from '../agent/chat'
import type { Run } from './atWork'

/** How many of the last things that the agent did the card shows. */
export const LINES_SHOWN = 3

/** What the card of a run shows. Every text of it is a stranger's, written by `tailLine` and cut to the card's room. */
export interface Tail {
  /** The last things that the agent did, the newest last. */
  lines: readonly string[]
  /** Why the run did not finish; null for a run that is at work or ended another way. */
  why: string | null
  /** False where nothing can say what the run does: the card does not unfold. */
  known: boolean
}

/** What the chat's stream said of a run that this tab's own chat does not hold. */
export interface Heard {
  run: string
  chat: string
  /** The turn that the lines are of, once the stream has named it. */
  turn: string | null
  /** The highest number of an event of that turn; -1 before the first. */
  seq: number
  lines: readonly string[]
  /** The stream said that the run ended, or it was closed or refused: it is not asked again for this run. */
  over: 'ended' | 'lost' | null
}

/** For how many runs the card remembers what a person chose: as many as a news of who is at work holds. */
const RUNS_REMEMBERED = MOST_AT_WORK

interface TailState {
  /** What a person chose for each run: its card unfolded (true) or folded. The newest `RUNS_REMEMBERED`, the newest last. */
  chosen: ReadonlyMap<string, boolean>
  /** A person folded a card that had opened by itself: on this tab no card opens by itself until a press unfolds one. */
  quiet: boolean
  /** The run whose sign is on the page with a card that unfolds; null where there is none. */
  offered: string | null
  heard: Heard | null
}

export const useTailStore = create<TailState>(() => ({ chosen: new Map(), quiet: false, offered: null, heard: null }))

const UNKNOWN: Tail = { lines: [], why: null, known: false }

/** How many letters one line of the card holds at its width, in the card's font and for a text that is not all capitals, and the two lines that say why a run did not finish. */
const LINE_HOLDS = 42
const WHY_HOLDS = 72

/**
 * A text of `tailLine` as the card has room for it: cut once, in its middle, two fifths kept from its start and
 * the rest from its end, where a path has its file's name. Half of a pair that the cut leaves at either edge is
 * dropped. `tailLine` keeps more of a start and more of an end than the card does, so the ellipsis of a line
 * that it cut is never left beside the card's.
 */
function onCard(text: string, holds: number): string {
  if (text.length <= holds) return text
  const fromStart = Math.floor(holds * 0.4)
  const start = text.slice(0, fromStart).replace(/[\ud800-\udbff]$/u, '')
  const end = text.slice(fromStart + 1 - holds).replace(/^[\udc00-\udfff]/u, '')
  return `${start}…${end}`
}

/**
 * What the card of a run shows. This tab's own run is read from the turn that its chat holds; a run of another
 * chat from what that chat's stream said. Neither holds the person's message or the agent's answer.
 */
export function tailOf(run: Run, turn: ChatTurn | undefined, heard: Heard | null): Tail {
  if (run.told) {
    const mine = heard !== null && heard.run === run.key ? heard : null
    return { lines: (mine?.lines ?? []).map((line) => onCard(line, LINE_HOLDS)), why: null, known: run.hears !== undefined && mine?.over !== 'lost' }
  }
  if (turn === undefined) return UNKNOWN
  const did = turn.items.flatMap((item) => (item.type === 'activity' ? item.lines : []))
  const lines = did.slice(-LINES_SHOWN).map((entry) => onCard(tailLine(entry.line), LINE_HOLDS))
  return { lines, why: turn.status === 'failed' ? onCard(tailLine(endWords(turn) ?? ''), WHY_HOLDS) : null, known: true }
}

/** What the card of a run shows now. Reading asks no server anything. */
export function useTail(run: Run): Tail {
  const diagram = useRemote((remote) => remote.documentId)
  const turn = useAgent((state) => (diagram === null ? undefined : state.chats[diagram]?.turns.find((one) => one.key === run.key)))
  const heard = useTailStore((state) => state.heard)
  return useMemo(() => tailOf(run, turn, heard), [run, turn, heard])
}

type Folds = Pick<Run, 'key' | 'hears' | 'from'>

/** The card of a run that the command line started opens by itself, where its chat can be heard: a person who ran the command watches it here. */
const opensByItself = (run: Folds): boolean => run.hears !== undefined && run.from === 'command'

/** Whether the card of a run is unfolded: as a person chose for that run; else unfolded where it opens by itself and the tab is not quiet, folded for every other run. */
export function unfoldedNow(run: Folds, { chosen, quiet }: Pick<TailState, 'chosen' | 'quiet'>): boolean {
  return chosen.get(run.key) ?? (!quiet && opensByItself(run))
}

/**
 * A person unfolds or folds the card of a run: it stays so for that run, whatever they press elsewhere. Folding
 * a card that opens by itself makes the tab quiet; unfolding any card ends that.
 */
export function setUnfolded(run: Folds, unfolded: boolean): void {
  const { chosen, quiet } = useTailStore.getState()
  const others = [...chosen].filter(([key]) => key !== run.key).slice(1 - RUNS_REMEMBERED)
  useTailStore.setState({ chosen: new Map([...others, [run.key, unfolded]]), quiet: unfolded ? false : quiet || opensByItself(run) })
}

/** The sign says which run it offers a card for; null as it leaves or where its card does not unfold. */
export function offer(run: string | null): void {
  if (useTailStore.getState().offered !== run) useTailStore.setState({ offered: run })
}

/** True where a sign with a card that unfolds is on the page. */
export function workCanBeShown(): boolean {
  return useTailStore.getState().offered !== null
}

/** Unfolds the card of the sign that is on the page. */
export function showWork(): void {
  const { offered } = useTailStore.getState()
  if (offered !== null) setUnfolded({ key: offered }, true)
}

/** What is heard after an event of the turn: a thing done adds a line, once; the end ends the listening. The agent's answer is not read. */
function afterEvent(heard: Heard, event: AgentEvent): Heard {
  if (event.type === 'done') return { ...heard, over: 'ended' }
  if (event.type !== 'activity') return heard
  const turn: Heard = heard.turn === event.turn ? heard : { ...heard, turn: event.turn, seq: -1, lines: [] }
  // A stream that comes back sends the turn again from its start: what was heard is not said twice.
  if (event.seq !== undefined && event.seq <= turn.seq) return turn
  return { ...turn, seq: event.seq ?? turn.seq, lines: [...turn.lines, tailLine(event.line)].slice(-LINES_SHOWN) }
}

/** What is heard after a word of the stream itself: which turn runs, that none does, or that the stream is gone. */
function afterSignal(heard: Heard, signal: AgentStreamSignal): Heard {
  if (signal.type === 'closed') return { ...heard, lines: [], over: 'lost' }
  if (signal.type !== 'hello') return heard
  if (signal.running === null) return { ...heard, over: 'ended' }
  // The turn follows from its start. Lines that came without a number cannot be told from their second sending.
  return signal.running === heard.turn && heard.seq >= 0 ? heard : { ...heard, turn: signal.running, seq: -1, lines: [] }
}

const whenSeenChanges = (changed: () => void): (() => void) => {
  document.addEventListener('visibilitychange', changed)
  return () => document.removeEventListener('visibilitychange', changed)
}

/** False while the tab is hidden: nobody reads the card then, and it listens to no chat. */
export function usePageSeen(): boolean {
  return useSyncExternalStore(whenSeenChanges, () => document.visibilityState !== 'hidden')
}

/** True where this tab's own chat holds a chat, under whichever diagram: that chat has a listener of its own. */
const heldHere = (chat: string, chats = agent.store.getState().chats): boolean => Object.values(chats).some((held) => held.chatId === chat)

/** Closes the one stream that the card listens to; null while it listens to none. */
let hangUp: (() => void) | null = null

function stop(): void {
  hangUp?.()
  hangUp = null
}

/**
 * Listens to the chat of a run that is not this tab's own, for the lines of its card: one stream at a time, by
 * the chat's own event stream. `null`, a run with no chat to hear, or a chat that this tab's own chat holds
 * whatever the news says, hangs up. A run whose stream said its end, or was closed or refused, is not asked again.
 */
export function hear(run: Pick<Run, 'key' | 'hears'> | null, client: Pick<AgentClient, 'events'> = agentApi): void {
  const chat = run?.hears
  if (run === null || chat === undefined || heldHere(chat)) return stop()
  const { heard } = useTailStore.getState()
  if (heard !== null && heard.run === run.key) {
    if (hangUp !== null || heard.over !== null) return
  } else {
    stop()
    useTailStore.setState({ heard: { run: run.key, chat, turn: null, seq: -1, lines: [], over: null } })
  }
  let live = true
  const say = (next: (was: Heard) => Heard): void => {
    const was = useTailStore.getState().heard
    if (!live || was === null || was.run !== run.key) return
    const now = next(was)
    if (now !== was) useTailStore.setState({ heard: now })
    if (now.over === null) return
    live = false
    stop()
  }
  const close = client.events(
    chat,
    (event) => say((was) => afterEvent(was, event)),
    (signal) => say((was) => afterSignal(was, signal)),
  )
  // A stream that ended while it was opened is closed here: nothing had its hand on it yet.
  if (!live) return close()
  hangUp = () => {
    live = false
    close()
  }
}

/*
 * Never two listeners of one chat: the moment this tab's own chat holds the chat that the card listens to (after
 * a reload, when the Agent tab is first shown), the card hangs up, before the chat's own listener opens.
 */
agent.store.subscribe((state) => {
  const { heard } = useTailStore.getState()
  if (hangUp !== null && heard !== null && heldHere(heard.chat, state.chats)) stop()
})
