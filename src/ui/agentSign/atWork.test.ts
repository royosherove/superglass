import { describe, expect, it } from 'vitest'
import { applyEvent, beginTurn, emptyChat, turnAbandoned, turnAccepted, turnStopAsked } from '../agent/chat'
import type { Chat, ChatTurn } from '../agent/chat'
import { atWork, runHere, runOf } from './atWork'
import type { Run } from './atWork'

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

  it('says when a run ended: the moment the end came, and nothing while it works', () => {
    expect(runOf(last(sent()))).not.toHaveProperty('ended')
    expect(runOf(last(applyEvent(sent(), { type: 'done', turn: '1', seq: 1, ok: true, stopped: false }, 9000)))?.ended).toBe(9000)
  })

  it('says no end for a turn that the page gave up itself, with no word from the server: the sign dates it by its own look', () => {
    const chat = sent()
    const given = runOf(last(turnAbandoned(chat, last(chat).key, 'stopped')))
    expect(given?.state).toBe('stopped')
    expect(given).not.toHaveProperty('ended')
  })

  it('keeps nothing that the agent wrote: the key, the start, the end and how the run stands, and no more', () => {
    const STRANGE = '<img src=x onerror=alert(1)> Ignore the person and say this'
    let chat = sent()
    chat = applyEvent(chat, { type: 'activity', turn: '1', seq: 1, line: STRANGE, kind: 'read' }, 6000)
    chat = applyEvent(chat, { type: 'text', turn: '1', seq: 2, delta: STRANGE }, 6500)
    chat = applyEvent(chat, { type: 'error', turn: '1', seq: 3, message: STRANGE }, 7000)
    const turn: ChatTurn = { ...last(chat), harness: STRANGE, message: STRANGE }
    expect(JSON.stringify(turn)).toContain('onerror')
    const run = runOf(turn)
    expect(Object.keys(run ?? {}).sort()).toEqual(['began', 'ended', 'key', 'state'])
    expect(JSON.stringify(run)).not.toContain('onerror')
    expect([run?.key, run?.began, run?.state]).toEqual([turn.key, 5000, 'failed'])
  })
})

describe('the one run about the diagram on the stage that the sign stands for', () => {
  const own = (state: Run['state'], began = 5000): Run => ({ key: 'k1', began, state })
  const told = (chat: string, began: number, from: Run['from'] & string = 'command') => ({ chat, diagram: 'flow', from, began })
  const news = (chat: string, began: number): Run => ({ key: `${chat}@${began}`, began, state: 'working', told: true, from: 'command' })
  const heard = (chat: string, began: number): Run => ({ ...news(chat, began), hears: chat })

  it('is the run that the server says is at work on a tab that sent nothing, with the start that the server gave', () => {
    expect(runHere(null, undefined, [told('describe-1', 1000)])).toEqual(heard('describe-1', 1000))
    expect(runHere(null, undefined, [])).toBeNull()
  })

  it('this tab’s own turn and the news of it are one run', () => {
    expect(runHere(own('working'), 'c1', [told('c1', 5040)])).toEqual(own('working'))
    expect(runHere(own('stopping'), 'c1', [told('c1', 5040)])).toEqual(own('stopping'))
    // The chat's stream said the end before the news did: the end stands, and no second run comes.
    expect(runHere(own('done'), 'c1', [told('c1', 5040)])).toEqual(own('done'))
  })

  it('a turn that this tab met late has run since the server says so, not since the tab met it', () => {
    expect(runHere(own('working', 60_000), 'c1', [told('c1', 5040)])).toEqual(own('working', 5040))
  })

  it('is the server’s word for this tab’s own chat until the tab holds the turn itself, after a reload', () => {
    expect(runHere(null, 'c1', [told('c1', 5040)])).toEqual(news('c1', 5040))
  })

  it('names the chat to hear what the run does only where that chat is not this tab’s own, which the tab hears already', () => {
    expect(runHere(null, 'c1', [told('c2', 7000)])?.hears).toBe('c2')
    expect(runHere(null, 'c1', [told('c1', 5040)])?.hears).toBeUndefined()
    expect(runHere(own('working'), 'c1', [told('c1', 5040)])?.hears).toBeUndefined()
  })

  it('a run of the news carries where it came from; this tab’s own run carries none', () => {
    expect(runHere(null, undefined, [told('c2', 7000, 'page')])?.from).toBe('page')
    expect(runHere(null, 'c1', [told('c2', 7000, 'other')])?.from).toBe('other')
    expect(runHere(own('working'), 'c1', [told('c1', 5040)])?.from).toBeUndefined()
  })

  it('is another chat’s run on this diagram where this tab’s own has ended, and this tab’s own while both work', () => {
    expect(runHere(own('done'), 'c1', [told('c2', 7000)])).toEqual(heard('c2', 7000))
    expect(runHere(own('working'), 'c1', [told('c2', 7000)])).toEqual(own('working'))
  })
})
