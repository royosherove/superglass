import { useMemo } from 'react'
import { useRemote } from '../../remote/status'
import { useAgent } from '../agent/agent'
import { isWorking } from '../agent/chat'
import type { ChatTurn } from '../agent/chat'
import { useTold } from './news'
import type { Told } from './news'

/** How the agent's run stands: at work, asked to stop, or ended in one of three ways. */
export type RunState = 'working' | 'stopping' | 'done' | 'failed' | 'stopped'

/** A run of an agent on a diagram, as the sign needs it: which one, when it began, how it stands. */
export interface Run {
  key: string
  began: number
  state: RunState
  /** When it ended. Not there while it works. */
  ended?: number
  /** This tab knows the run by the server's word alone: its own chat does not hold it, and no line of the simple interface says it. */
  told?: true
  /** Where the server says the run came from: only on a run that this tab knows by the server's word. */
  from?: Told['from']
  /** The chat whose stream says what the run does: only on a run of a chat that is not this tab's own, whose turn this tab holds itself. */
  hears?: string
  /** The run is about a diagram that is not on the stage (./elsewhere.ts). */
  elsewhere?: true
}

/** The run that a turn of the chat is; null for no turn. It takes the turn's key, its start, its end and how it stands: nothing that the agent wrote. */
export function runOf(turn: ChatTurn | undefined): Run | null {
  if (!turn) return null
  const state: RunState = isWorking(turn) ? (turn.stopAsked ? 'stopping' : 'working') : turn.status === 'stopped' || turn.status === 'failed' ? turn.status : 'done'
  if (isWorking(turn)) return { key: turn.key, began: turn.startedAt, state }
  // The end is the last sign of life: the event that ended the turn wrote it. A turn that the page gave up
  // itself got no such event: its end is the moment the sign first sees it.
  return turn.unconfirmed ? { key: turn.key, began: turn.startedAt, state } : { key: turn.key, began: turn.startedAt, state, ended: turn.activeAt }
}

/** True while a run is at work, a stop asked or not. */
export function atWork(run: Run | null): boolean {
  return run !== null && (run.state === 'working' || run.state === 'stopping')
}

/**
 * The one run about a diagram that the sign stands for. `own` is the newest run of this tab's chat `chat`, `told`
 * the runs that the server says are at work on the diagram. This tab's own run while it works; else a run that
 * the server names; else the end of this tab's own. The server's word of this tab's own chat is the same run as
 * its turn and adds no second one: it gives the turn its true start where the tab met it late (after a reload),
 * and stands for it until the tab holds the turn itself.
 */
export function runHere(own: Run | null, chat: string | undefined, told: readonly Told[]): Run | null {
  if (own !== null && atWork(own)) {
    const same = told.find((run) => run.chat === chat)
    return same === undefined || same.began >= own.began ? own : { ...own, began: same.began }
  }
  const other = told.find((run) => run.chat !== chat || own === null)
  if (other === undefined) return own
  const run: Run = { key: `${other.chat}@${other.began}`, began: other.began, state: 'working', told: true, from: other.from }
  return other.chat === chat ? run : { ...run, hears: other.chat }
}

/**
 * The run of an agent about the diagram on the stage: this tab's own chat joined with the server's news of who
 * is at work. A lesson's chat is about no diagram, so there is no run here in a lesson. Reading asks no server anything.
 */
export function useRunHere(): Run | null {
  const diagram = useRemote((remote) => remote.documentId)
  const chat = useAgent((agent) => (diagram === null ? undefined : agent.chats[diagram]?.chatId))
  const last = useAgent((agent) => {
    const turns = diagram === null ? undefined : agent.chats[diagram]?.turns
    return turns?.[turns.length - 1]
  })
  const told = useTold((news) => news.runs)
  return useMemo(
    () =>
      runHere(
        runOf(last),
        chat,
        told.filter((run) => run.diagram === diagram),
      ),
    [last, chat, told, diagram],
  )
}
