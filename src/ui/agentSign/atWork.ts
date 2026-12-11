import { useMemo } from 'react'
import { useRemote } from '../../remote/status'
import { useAgent } from '../agent/agent'
import { isWorking } from '../agent/chat'
import type { ChatTurn } from '../agent/chat'

/** How the agent's run stands: at work, asked to stop, or ended in one of three ways. */
export type RunState = 'working' | 'stopping' | 'done' | 'failed' | 'stopped'

/** A run of an agent on a diagram, as the sign needs it: which one, when it began, how it stands. */
export interface Run {
  key: string
  began: number
  state: RunState
}

/** The run that a turn of the chat is; null for no turn. It takes the turn's key, its start and how it stands: nothing that the agent wrote. */
export function runOf(turn: ChatTurn | undefined): Run | null {
  if (!turn) return null
  const state: RunState = isWorking(turn) ? (turn.stopAsked ? 'stopping' : 'working') : turn.status === 'stopped' || turn.status === 'failed' ? turn.status : 'done'
  return { key: turn.key, began: turn.startedAt, state }
}

/** True while a run is at work, a stop asked or not. */
export function atWork(run: Run | null): boolean {
  return run !== null && (run.state === 'working' || run.state === 'stopping')
}

/**
 * The newest run of this tab's chat about the diagram on the stage. A lesson's chat is about no diagram, so
 * there is no run here in a lesson. Reading the chat's store asks no server anything.
 */
export function useRunHere(): Run | null {
  const diagram = useRemote((remote) => remote.documentId)
  const last = useAgent((agent) => {
    const turns = diagram === null ? undefined : agent.chats[diagram]?.turns
    return turns?.[turns.length - 1]
  })
  return useMemo(() => runOf(last), [last])
}
