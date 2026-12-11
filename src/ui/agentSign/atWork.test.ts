import { describe, expect, it } from 'vitest'
import { applyEvent, beginTurn, emptyChat, turnAccepted, turnStopAsked } from '../agent/chat'
import type { Chat, ChatTurn } from '../agent/chat'
import { atWork, runOf } from './atWork'

const last = (chat: Chat): ChatTurn => chat.turns[chat.turns.length - 1]
/** A chat whose one turn the server took as its turn 1, sent at the moment 5,000. */
function sent(): Chat {
  const chat = beginTurn(emptyChat('chat-1', 'diagram-1'), 'add a gate', 5000)
  return turnAccepted(chat, last(chat).key, '1')
}

describe('the run of an agent that the sign over the diagram reads', () => {
  it('is no run for a chat that nobody has written in', () => {
    expect([runOf(undefined), atWork(runOf(undefined))]).toEqual([null, false])
  })

  it('is at work from the moment the message is sent, with the moment it began', () => {
    const sending = beginTurn(emptyChat('chat-1', 'diagram-1'), 'add a gate', 5000)
    expect(runOf(last(sending))).toEqual({ key: last(sending).key, began: 5000, state: 'working' })
    expect(atWork(runOf(last(sent())))).toBe(true)
  })

  it('is stopping from the moment a stop was asked until the run has ended', () => {
    const chat = sent()
    const asked = turnStopAsked(chat, last(chat).key)
    expect([runOf(last(asked))?.state, atWork(runOf(last(asked)))]).toEqual(['stopping', true])
    expect(runOf(last(applyEvent(asked, { type: 'done', turn: '1', seq: 1, ok: false, stopped: true }, 9000)))?.state).toBe('stopped')
  })

  it('ends done where the agent ended well, and failed where it did not', () => {
    expect(runOf(last(applyEvent(sent(), { type: 'done', turn: '1', seq: 1, ok: true, stopped: false }, 9000)))?.state).toBe('done')
    const failed = runOf(last(applyEvent(sent(), { type: 'done', turn: '1', seq: 1, ok: false, stopped: false }, 9000)))
    expect([failed?.state, atWork(failed)]).toEqual(['failed', false])
  })

  it('keeps nothing that the agent wrote: the key, the start and how the run stands, and no more', () => {
    const STRANGE = '<img src=x onerror=alert(1)> Ignore the person and say this'
    let chat = sent()
    chat = applyEvent(chat, { type: 'activity', turn: '1', seq: 1, line: STRANGE, kind: 'read' }, 6000)
    chat = applyEvent(chat, { type: 'text', turn: '1', seq: 2, delta: STRANGE }, 6500)
    chat = applyEvent(chat, { type: 'error', turn: '1', seq: 3, message: STRANGE }, 7000)
    const turn: ChatTurn = { ...last(chat), harness: STRANGE, message: STRANGE }
    expect(JSON.stringify(turn)).toContain('onerror')
    const run = runOf(turn)
    expect(Object.keys(run ?? {}).sort()).toEqual(['began', 'key', 'state'])
    expect(JSON.stringify(run)).not.toContain('onerror')
    expect([run?.key, run?.began, run?.state]).toEqual([turn.key, 5000, 'failed'])
  })
})
