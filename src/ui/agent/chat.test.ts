import { describe, expect, it } from 'vitest'
import type { AgentEvent } from '../../remote/agent'
import { ACTIVITY_FOLD, activitySummary, answerCopyText, appSaid, applyEvent, beginTurn, chatForgotten, chatFromRecord, conversationText, elapsedWords, emptyChat, endWords, isTakingLong, itemsOfParts, lostTurn, newChatId, personDidLast, saidAfter, SLOW_AFTER_MS, stoppedWords, turnAbandoned, turnAccepted, turnDropped, turnRefused, turnRestarted, turnSize, turnStopAsked, turnText, workingTurn } from './chat'
import type { Chat } from './chat'

/** Plays a scripted stream into a chat, one event per millisecond. */
function play(chat: Chat, events: AgentEvent[], from = 1000): Chat {
  return events.reduce((c, event, i) => applyEvent(c, event, from + i), chat)
}

function started(message = 'Add a review agent'): { chat: Chat; key: string } {
  const sent = beginTurn(emptyChat('c1', 'checkout'), message, 500, 'Claude Code')
  const key = sent.turns[0].key
  return { chat: turnAccepted(sent, key, '1'), key }
}

describe('a turn of the chat', () => {
  it('goes from sending to working to done as the stream arrives', () => {
    const sent = beginTurn(emptyChat('c1', 'checkout'), 'Add a review agent', 500, 'Claude Code')
    expect(sent.turns[0]).toMatchObject({ id: null, status: 'sending', message: 'Add a review agent', harness: 'Claude Code', items: [] })
    expect(workingTurn(sent)).toBe(sent.turns[0])

    const accepted = turnAccepted(sent, sent.turns[0].key, '1')
    expect(accepted.turns[0]).toMatchObject({ id: '1', status: 'working' })

    const done = play(accepted, [
      { type: 'activity', turn: '1', line: 'Read the diagram', kind: 'read' },
      { type: 'text', turn: '1', delta: 'I added a review ' },
      { type: 'text', turn: '1', delta: 'agent between ' },
      { type: 'text', turn: '1', delta: 'the two.' },
      { type: 'activity', turn: '1', line: 'Added 1 shape and 2 connectors', kind: 'add' },
      { type: 'activity', turn: '1', line: 'Selected the review agent', kind: 'view' },
      { type: 'text', turn: '1', delta: '\n\nAsk me for more.' },
      { type: 'done', turn: '1', ok: true, stopped: false },
    ])
    const turn = done.turns[0]
    expect(turn.status).toBe('done')
    expect(turn.error).toBeNull()
    // Text arriving in pieces is one stretch; things done in a row are one run; the order is kept.
    expect(turn.items).toEqual([
      { type: 'activity', lines: [{ line: 'Read the diagram', kind: 'read' }] },
      { type: 'text', text: 'I added a review agent between the two.' },
      { type: 'activity', lines: [{ line: 'Added 1 shape and 2 connectors', kind: 'add' }, { line: 'Selected the review agent', kind: 'view' }] },
      { type: 'text', text: '\n\nAsk me for more.' },
    ])
    expect(turnText(turn)).toBe('I added a review agent between the two.\n\nAsk me for more.')
    expect(workingTurn(done)).toBeUndefined()
    expect(turn.activeAt).toBe(1007)
  })

  it('fails with the reason the agent gave, and keeps what it had said', () => {
    const { chat } = started()
    const failed = play(chat, [
      { type: 'text', turn: '1', delta: 'I started on it, but ' },
      { type: 'error', turn: '1', message: 'Claude Code exited with code 1.' },
      { type: 'done', turn: '1', ok: false, stopped: false },
    ])
    expect(failed.turns[0]).toMatchObject({ status: 'failed', error: 'Claude Code exited with code 1.', items: [{ type: 'text', text: 'I started on it, but ' }] })
    // An error ends the turn for the person even when the server's last word never comes.
    const noDone = play(chat, [{ type: 'error', turn: '1', message: 'It crashed.' }])
    expect(workingTurn(noDone)).toBeUndefined()
    // A turn that ends badly without a reason still says something.
    const silent = play(chat, [{ type: 'done', turn: '1', ok: false, stopped: false }])
    expect(silent.turns[0].status).toBe('failed')
    expect(silent.turns[0].error).toMatch(/without saying why/)
    // "ok" after an error does not turn a failure into a success.
    const confused = play(chat, [{ type: 'error', turn: '1', message: 'It crashed.' }, { type: 'done', turn: '1', ok: true, stopped: false }])
    expect(confused.turns[0]).toMatchObject({ status: 'failed', error: 'It crashed.' })
  })

  it('is stopped by the person: what arrived stays, and it is not a failure', () => {
    const { chat } = started()
    const stopped = play(chat, [
      { type: 'activity', turn: '1', line: 'Added 2 shapes', kind: 'add' },
      { type: 'text', turn: '1', delta: 'Half an answ' },
      { type: 'done', turn: '1', ok: false, stopped: true },
    ])
    expect(stopped.turns[0]).toMatchObject({ status: 'stopped', error: null })
    expect(stopped.turns[0].items).toHaveLength(2)
    expect(workingTurn(stopped)).toBeUndefined()
  })

  it('takes events that arrive before the answer to the request that started the turn', () => {
    const sent = beginTurn(emptyChat('c1', 'checkout'), 'Explain this', 500)
    const early = applyEvent(sent, { type: 'text', turn: '7', delta: 'Sure. ' }, 600)
    expect(early.turns).toHaveLength(1)
    expect(early.turns[0]).toMatchObject({ id: '7', status: 'working', items: [{ type: 'text', text: 'Sure. ' }] })
    // The answer arrives afterwards and changes nothing.
    expect(turnAccepted(early, early.turns[0].key, '7')).toBe(early)
  })

  it('follows a turn it did not start (another tab, or a reload without the record)', () => {
    const followed = applyEvent(emptyChat('c1', 'checkout'), { type: 'activity', turn: '4', line: 'Read the diagram', kind: 'read' }, 900)
    expect(followed.turns[0]).toMatchObject({ id: '4', message: '', status: 'working' })
  })

  it('never shows an event twice when the server numbers them', () => {
    const { chat } = started()
    const events: AgentEvent[] = [
      { type: 'text', turn: '1', delta: 'One. ', seq: 1 },
      { type: 'text', turn: '1', delta: 'Two. ', seq: 2 },
    ]
    const once = play(chat, events)
    // The stream reconnected and sent the turn again from its start, then carried on.
    const again = play(once, [...events, { type: 'text', turn: '1', delta: 'Three.', seq: 3 }])
    expect(turnText(again.turns[0])).toBe('One. Two. Three.')
  })

  it('starts a turn over when the server sends it again without numbers', () => {
    const { chat } = started()
    const events: AgentEvent[] = [
      { type: 'activity', turn: '1', line: 'Read the diagram', kind: 'read' },
      { type: 'text', turn: '1', delta: 'One. ' },
    ]
    const once = play(chat, events)
    const again = play(turnRestarted(once, '1'), [...events, { type: 'text', turn: '1', delta: 'Two.' }])
    expect(again.turns[0].items).toEqual([{ type: 'activity', lines: [{ line: 'Read the diagram', kind: 'read' }] }, { type: 'text', text: 'One. Two.' }])
    expect(again.turns[0].message).toBe('Add a review agent')
    expect(turnRestarted(once, 'unknown')).toBe(once)
  })

  it('keeps what a turn has when the server numbers its events and sends them again', () => {
    const { chat } = started()
    const events: AgentEvent[] = [
      { type: 'activity', turn: '1', line: 'Read the diagram', kind: 'read', seq: 1 },
      { type: 'text', turn: '1', delta: 'One. ', seq: 2 },
    ]
    const once = play(chat, events)
    // Nothing is taken off the screen to be put back a moment later: the chat is the very same.
    const restarted = turnRestarted(once, '1')
    expect(restarted).toBe(once)
    // Each event that comes again leaves the answer as it is; the first new one carries on from there.
    const first = applyEvent(restarted, events[0], 2000)
    const second = applyEvent(first, events[1], 2000)
    expect([first.turns[0].items, second.turns[0].items]).toEqual([once.turns[0].items, once.turns[0].items])
    const on = applyEvent(second, { type: 'text', turn: '1', delta: 'Two.', seq: 3 }, 2000)
    expect(on.turns[0].items).toEqual([{ type: 'activity', lines: [{ line: 'Read the diagram', kind: 'read' }] }, { type: 'text', text: 'One. Two.' }])
  })

  it('is refused, or given up on, with words', () => {
    const sent = beginTurn(emptyChat('c1', 'checkout'), 'Explain this', 500)
    const key = sent.turns[0].key
    expect(turnRefused(sent, key, 'Codex CLI is not installed.').turns[0]).toMatchObject({ status: 'failed', error: 'Codex CLI is not installed.' })
    const working = turnAccepted(sent, key, '1')
    expect(turnAbandoned(working, key, 'stopped').turns[0].status).toBe('stopped')
    expect(turnAbandoned(working, key, 'failed', 'The server went away.').turns[0]).toMatchObject({ status: 'failed', error: 'The server went away.' })
    // A turn that already ended is left as it ended.
    const done = applyEvent(working, { type: 'done', turn: '1', ok: true, stopped: false }, 600)
    expect(turnAbandoned(done, key, 'stopped')).toBe(done)
  })

  it('swallows the blank lines an agent writes before reaching for a tool', () => {
    const { chat } = started()
    const result = play(chat, [
      { type: 'text', turn: '1', delta: '\n\n' },
      { type: 'activity', turn: '1', line: 'Read the diagram', kind: 'read' },
    ])
    expect(result.turns[0].items).toEqual([{ type: 'activity', lines: [{ line: 'Read the diagram', kind: 'read' }] }])
  })
})

describe('a server that was started again, or stopped answering', () => {
  /** One finished turn the server called 1, its events numbered up to 3. */
  function finished(): Chat {
    const { chat } = started('Say hello')
    return play(chat, [
      { type: 'text', turn: '1', delta: 'Hello ', seq: 1 },
      { type: 'text', turn: '1', delta: 'there.', seq: 2 },
      { type: 'done', turn: '1', ok: true, stopped: false, seq: 3 },
    ])
  }

  it('never gives an event to a turn that has ended, even under the same name', () => {
    // The server was started again and calls its first turn 1 too; its events are ahead of its answer.
    const sent = beginTurn(finished(), 'Write slowly', 2000)
    const next = play(sent, [
      { type: 'text', turn: '1', delta: 'piece 1 ', seq: 1 },
      { type: 'text', turn: '1', delta: 'piece 2 ', seq: 2 },
      { type: 'text', turn: '1', delta: 'piece 3 ', seq: 3 },
      { type: 'text', turn: '1', delta: 'piece 4', seq: 4 },
    ])
    expect(next.turns.map((t) => [t.id, t.status, turnText(t)])).toEqual([
      [null, 'done', 'Hello there.'],
      ['1', 'working', 'piece 1 piece 2 piece 3 piece 4'],
    ])
    // The same when the answer comes first.
    const accepted = turnAccepted(sent, sent.turns[1].key, '1')
    expect(accepted.turns.map((t) => t.id)).toEqual([null, '1'])
    expect(turnText(play(accepted, [{ type: 'text', turn: '1', delta: 'piece 1', seq: 1 }]).turns[1])).toBe('piece 1')
    // Late news of a turn that has ended starts nothing and changes nothing.
    const late = applyEvent(finished(), { type: 'text', turn: '1', delta: 'more', seq: 4 }, 3000)
    expect(late.turns).toHaveLength(1)
    expect(turnText(late.turns[0])).toBe('Hello there.')
    // The server says its turn 1 is running: that is not the one that ended.
    const ended = finished()
    expect(turnRestarted(ended, '1')).toBe(ended)
  })

  it('ends the running turn, and drops the server\'s names, when the server has forgotten the chat', () => {
    const { chat } = started()
    const working = beginTurn(play(chat, [{ type: 'done', turn: '1', ok: true, stopped: false }]), 'And now?', 900)
    const second = turnAccepted(working, working.turns[1].key, '2')
    const forgotten = chatForgotten(play(second, [{ type: 'text', turn: '2', delta: 'Half an answ' }]), 'The server was started again.')
    expect(forgotten.turns.map((t) => [t.id, t.status, t.error])).toEqual([
      [null, 'done', null],
      [null, 'failed', 'The server was started again.'],
    ])
    expect(turnText(forgotten.turns[1])).toBe('Half an answ')
    // A chat the server never named a turn of has nothing to forget.
    const fresh = beginTurn(emptyChat('c1', 'checkout'), 'Explain this', 500)
    expect(chatForgotten(fresh, 'x')).toBe(fresh)
  })

  it('brings back a turn that was given up on here when the server says it is running', () => {
    const { chat, key } = started('Write for a long time')
    const lost = turnAbandoned(play(chat, [{ type: 'text', turn: '1', delta: 'part 1 ', seq: 1 }]), key, 'failed', 'The server stopped answering.')
    expect(lostTurn(lost)?.key).toBe(key)
    // A message sent meanwhile never reached the server: it goes when the turn before it turns out to be running.
    const retried = beginTurn(lost, 'Write for a long time', 900)
    const refused = turnRefused(retried, retried.turns[1].key, 'The server stopped answering.')
    const back = turnRestarted(refused, '1')
    expect(back.turns).toHaveLength(1)
    // What it had brought stays on the screen: the server numbers its events, so none is taken twice.
    expect(back.turns[0]).toMatchObject({ key, status: 'working', error: null, items: [{ type: 'text', text: 'part 1 ' }], seq: 1, unconfirmed: false })
    expect(lostTurn(back)).toBeUndefined()
    expect(turnText(play(back, [{ type: 'text', turn: '1', delta: 'part 1 ', seq: 1 }, { type: 'text', turn: '1', delta: 'part 2', seq: 2 }]).turns[0])).toBe('part 1 part 2')
    // With a message on its way behind it, the answer to that message decides; until then nothing is taken for either.
    const sending = beginTurn(lost, 'Write for a long time', 900)
    expect(turnRestarted(sending, '1')).toBe(sending)
    expect(applyEvent(sending, { type: 'text', turn: '1', delta: 'part 1 ', seq: 1 }, 950)).toBe(sending)
    expect(turnDropped(sending, sending.turns[1].key).turns).toHaveLength(1)
  })

  it('says who stopped a turn', () => {
    const { chat, key } = started()
    const byPerson = play(turnStopAsked(chat, key), [{ type: 'done', turn: '1', ok: false, stopped: true }])
    expect(stoppedWords(byPerson.turns[0])).toBe('You stopped the agent. What it had changed by then stays; undo takes it back.')
    const byServer = play(chat, [{ type: 'error', turn: '1', message: 'The server was shut down, so the agent was stopped.' }, { type: 'done', turn: '1', ok: false, stopped: true }])
    expect(byServer.turns[0]).toMatchObject({ status: 'stopped', stopAsked: false })
    expect(stoppedWords(byServer.turns[0])).toMatch(/^The server was shut down, so the agent was stopped\. What it had changed/)
    const elsewhere = play(chat, [{ type: 'done', turn: '1', ok: false, stopped: true }])
    expect(stoppedWords(elsewhere.turns[0])).toMatch(/^The agent was stopped, though not from this chat\./)
    // After a reload: a stopped turn without a reason was stopped by the person.
    const restored = chatFromRecord({ chatId: 'c1', diagram: 'checkout', harness: null, running: null, turns: [{ turn: '1', message: 'x', parts: [], error: null, done: true, ok: false, stopped: true }] }, 'checkout', 0)
    expect(restored.turns[0]).toMatchObject({ status: 'stopped', stopAsked: true })
  })

  it('measures how much of a turn there is', () => {
    expect(turnSize([{ type: 'text', text: 'abc' }, { type: 'activity', lines: [{ line: 'a', kind: 'x' }, { line: 'b', kind: 'x' }] }])).toBe(5)
    // What the server remembers measures the same as what the stream brought: blank lines before a tool are no text.
    const { chat } = started()
    const live = play(chat, [{ type: 'text', turn: '1', delta: '\n\n' }, { type: 'activity', turn: '1', line: 'Read the diagram', kind: 'read' }, { type: 'text', turn: '1', delta: 'abc' }])
    const remembered = itemsOfParts([{ type: 'text', text: '\n\n' }, { type: 'activity', line: 'Read the diagram', kind: 'read' }, { type: 'text', text: 'abc' }])
    expect(remembered).toEqual(live.turns[0].items)
    expect(turnSize(remembered)).toBe(4)
  })
})

describe('a chat brought back after a reload', () => {
  it('shows the finished turns and leaves the running one to the stream', () => {
    const chat = chatFromRecord(
      {
        chatId: 'c1',
        diagram: 'checkout',
        harness: 'Claude Code',
        running: '3',
        turns: [
          { turn: '1', message: 'Explain this diagram', parts: [{ type: 'activity', line: 'Read the diagram', kind: 'read' }, { type: 'text', text: 'It is a ' }, { type: 'text', text: 'checkout.' }], error: null, done: true, ok: true, stopped: false },
          { turn: '2', message: 'Make it red', parts: [{ type: 'text', text: 'I could not.' }], error: 'The harness crashed.', done: true, ok: false, stopped: false },
          { turn: '3', message: 'Try again', parts: [{ type: 'text', text: 'Half an answ' }], error: null, done: false, ok: false, stopped: false },
        ],
      },
      'checkout',
      2000,
    )
    expect(chat.chatId).toBe('c1')
    expect(chat.turns.map((t) => t.status)).toEqual(['done', 'failed', 'working'])
    expect(chat.turns[0].items).toEqual([{ type: 'activity', lines: [{ line: 'Read the diagram', kind: 'read' }] }, { type: 'text', text: 'It is a checkout.' }])
    expect(chat.turns[1].error).toBe('The harness crashed.')
    // The stream sends the running turn again from its start: showing the record's half as well would double it.
    expect(chat.turns[2]).toMatchObject({ id: '3', message: 'Try again', items: [] })
    const replayed = play(chat, [{ type: 'text', turn: '3', delta: 'Half an answ' }, { type: 'text', turn: '3', delta: 'er.' }, { type: 'done', turn: '3', ok: true, stopped: false }])
    expect(turnText(replayed.turns[2])).toBe('Half an answer.')
    expect(replayed.turns[2].status).toBe('done')
  })
})

describe('a line of the app\'s own in a conversation', () => {
  it('stands after the turns the chat had as it was said, and stays there as the conversation goes on', () => {
    const empty = emptyChat('c1', 'checkout')
    const first = appSaid(empty, 'Task 1 of 9: Zoom in.')
    expect(saidAfter(first, 0).map((line) => line.text)).toEqual(['Task 1 of 9: Zoom in.'])
    const asked = beginTurn(first, 'What do I do now?', 500)
    const second = appSaid(asked, 'Task 2 of 9: Select Pack.')
    expect([saidAfter(second, 0).length, saidAfter(second, 1).map((line) => line.text)]).toEqual([1, ['Task 2 of 9: Select Pack.']])
    // Each has a name of its own, and the chat it was added to is not changed.
    expect(new Set(second.said!.map((line) => line.key)).size).toBe(2)
    expect(asked.said).toHaveLength(1)
  })

  it('says whether its last line since the person wrote is about something they did themselves', () => {
    const empty = emptyChat('c1', 'checkout')
    const theirs = appSaid(empty, 'Task 2 of 9: Select Pack.', true)
    expect([personDidLast(empty), personDidLast(theirs), personDidLast(null)]).toEqual([false, true, false])
    // The last line decides: the card did the next task, or the person did one after the card had.
    expect(personDidLast(appSaid(theirs, 'Task 3 of 9: Join a shape.'))).toBe(false)
    expect(personDidLast(appSaid(appSaid(empty, 'Task 3 of 9: Join a shape.'), 'Task 4 of 9: Name it.', true))).toBe(true)
    // Once the person has written, it is said: nothing is theirs to say again.
    expect(personDidLast(beginTurn(theirs, 'I did it. What next?', 500))).toBe(false)
  })

  it('is no part of what "Copy the conversation" copies: it was said to the person, not by them or to them by the agent', () => {
    expect(conversationText(appSaid(started().chat, 'Task 2 of 9: Select Pack.'))).not.toContain('Task 2 of 9')
  })
})

describe('the small words', () => {
  it('folds many steps into one line', () => {
    expect(ACTIVITY_FOLD).toBe(3)
    expect(activitySummary([{ line: 'Read the diagram', kind: 'read' }])).toEqual({ count: 1, label: '1 step', latest: 'Read the diagram' })
    expect(activitySummary([{ line: 'a', kind: 'x' }, { line: 'b', kind: 'x' }, { line: 'Moved 4 shapes', kind: 'change' }, { line: 'Checked the picture', kind: 'read' }])).toEqual({ count: 4, label: '4 steps', latest: 'Checked the picture' })
  })

  it('says how long the agent has been at it, and when that is long', () => {
    expect(elapsedWords(0)).toBe('0 s')
    expect(elapsedWords(41_400)).toBe('41 s')
    expect(elapsedWords(60_000)).toBe('1 min')
    expect(elapsedWords(134_000)).toBe('2 min 10 s')
    const { chat } = started()
    const turn = chat.turns[0]
    expect(isTakingLong(turn, turn.activeAt + SLOW_AFTER_MS - 1)).toBe(false)
    expect(isTakingLong(turn, turn.activeAt + SLOW_AFTER_MS)).toBe(true)
    const done = applyEvent(chat, { type: 'done', turn: '1', ok: true, stopped: false }, 600)
    expect(isTakingLong(done.turns[0], 10_000_000)).toBe(false)
  })

  it('makes chat ids that are safe in an address', () => {
    const ids = new Set(Array.from({ length: 200 }, () => newChatId()))
    expect(ids.size).toBe(200)
    for (const id of ids) expect(id).toMatch(/^c[a-z0-9]{11}$/)
    expect(newChatId(() => 0.999999)).toBe('c99999999999')
  })
})

describe('what copying takes out of the chat', () => {
  const ANSWER = [
    { type: 'activity', turn: '1', line: 'Read the diagram', kind: 'read' },
    { type: 'text', turn: '1', delta: 'I added a **review agent**:\n\n' },
    { type: 'text', turn: '1', delta: '- `n14` Review agent\n- a connector to Pipeline\n\n```\nsuperglass undo checkout\n```' },
    { type: 'activity', turn: '1', line: 'Added 1 shape and 2 connectors', kind: 'add' },
    { type: 'text', turn: '1', delta: '\n\nAsk me for more.  ' },
  ] satisfies AgentEvent[]

  it('an answer is what the agent wrote, as it wrote it: the Markdown stays and the lines of what it did are left out', () => {
    const done = play(started().chat, [...ANSWER, { type: 'done', turn: '1', ok: true, stopped: false }])
    const text = answerCopyText(done.turns[0])
    expect(text).toBe('I added a **review agent**:\n\n- `n14` Review agent\n- a connector to Pipeline\n\n```\nsuperglass undo checkout\n```\n\nAsk me for more.')
    expect(text).toBe(turnText(done.turns[0]))
    expect(endWords(done.turns[0])).toBeNull()
  })

  it('an answer with no words of the agent is what the chat shows in its place: what it did, and how the turn ended', () => {
    const failed = play(started().chat, [
      { type: 'activity', turn: '1', line: 'Read the diagram', kind: 'read' },
      { type: 'error', turn: '1', message: 'Claude Code exited with code 1: the login has expired.' },
      { type: 'done', turn: '1', ok: false, stopped: false },
    ])
    expect(endWords(failed.turns[0])).toBe('Claude Code exited with code 1: the login has expired.')
    expect(answerCopyText(failed.turns[0])).toBe('Read the diagram\nClaude Code exited with code 1: the login has expired.')

    const silent = play(started().chat, [{ type: 'done', turn: '1', ok: true, stopped: false }])
    expect(endWords(silent.turns[0])).toBe('The agent finished without saying anything.')
    expect(answerCopyText(silent.turns[0])).toBe('The agent finished without saying anything.')

    const onlyDid = play(started().chat, [
      { type: 'activity', turn: '1', line: 'Showed only 4 shapes', kind: 'view' },
      { type: 'done', turn: '1', ok: true, stopped: false },
    ])
    expect(endWords(onlyDid.turns[0])).toBeNull()
    expect(answerCopyText(onlyDid.turns[0])).toBe('Showed only 4 shapes')
  })

  it('a turn the agent is still on has no last line, and a stopped one says who stopped it', () => {
    const working = play(started().chat, [{ type: 'text', turn: '1', delta: 'Looking' }])
    expect(endWords(working.turns[0])).toBeNull()
    expect(answerCopyText(working.turns[0])).toBe('Looking')
    const stopped = play(turnStopAsked(working, working.turns[0].key), [{ type: 'done', turn: '1', ok: false, stopped: true }])
    expect(endWords(stopped.turns[0])).toBe('You stopped the agent. What it had changed by then stays; undo takes it back.')
    // What the agent wrote is the answer; how it ended is not part of it.
    expect(answerCopyText(stopped.turns[0])).toBe('Looking')
  })

  it('the conversation is every message in order, "You:" and "Agent" before each, with what answered', () => {
    let chat = play(started('Add a review agent').chat, [
      { type: 'activity', turn: '1', line: 'Added 1 shape', kind: 'add' },
      { type: 'text', turn: '1', delta: 'Done: the **review agent** stands between the two.' },
      { type: 'done', turn: '1', ok: true, stopped: false },
    ])
    chat = beginTurn(chat, 'What is wrong\nwith this factory?', 2000)
    chat = turnAccepted(chat, chat.turns[1].key, '2')
    chat = play(chat, [
      { type: 'text', turn: '2', delta: '1. Review has no way on for failed work.\n2. Nothing leaves Inbox.' },
      { type: 'done', turn: '2', ok: true, stopped: false },
    ])
    chat = beginTurn(chat, 'Fix the first', 3000)
    chat = turnAccepted(chat, chat.turns[2].key, '3')
    chat = play(chat, [
      { type: 'text', turn: '3', delta: 'I started on it, but ' },
      { type: 'error', turn: '3', message: 'The login has expired.' },
      { type: 'done', turn: '3', ok: false, stopped: false },
    ])
    expect(conversationText(chat)).toBe(
      [
        'You: Add a review agent',
        // What answered is said where the turn knows it (the first was sent to Claude Code, with nothing chosen).
        'Agent (Claude Code, as it is set up): Done: the **review agent** stands between the two.',
        'You: What is wrong\nwith this factory?',
        // A list must begin its own line to stay a list where it is pasted.
        'Agent:\n1. Review has no way on for failed work.\n2. Nothing leaves Inbox.',
        'You: Fix the first',
        'Agent: I started on it, but\n\nThe login has expired.',
      ].join('\n\n'),
    )
  })

  it('a turn that is only followed has no "You:", an empty chat is empty text', () => {
    const followed = play(emptyChat('c1', 'checkout'), [
      { type: 'text', turn: '7', delta: 'Tidied the layout.' },
      { type: 'done', turn: '7', ok: true, stopped: false },
    ])
    expect(conversationText(followed)).toBe('Agent: Tidied the layout.')
    expect(conversationText(emptyChat('c1', 'checkout'))).toBe('')
  })
})

describe('the pictures of a message, in the chat', () => {
  const ONE = { type: 'image/jpeg' as const, bytes: 1000, data: 'data:image/jpeg;base64,AAAA' }
  const TWO = { type: 'image/png' as const, bytes: 68, data: 'data:image/png;base64,BBBB' }

  it('a record\'s cards are laid on their turn, and a turn without has the keys it had', () => {
    const turn = { parts: [], error: null, done: true, ok: true, stopped: false }
    const cards = [
      { type: 'image/png' as const, bytes: 68 },
      { type: 'image/jpeg' as const, bytes: 348211 },
    ]
    const chat = chatFromRecord({ chatId: 'c1', diagram: 'checkout', harness: 'Claude Code', running: null, turns: [{ ...turn, turn: '1', message: 'Build this', pictures: cards }, { ...turn, turn: '2', message: 'And a cache' }] }, 'checkout', 0)
    expect(chat.turns[0].pictures).toEqual(cards)
    expect(Object.keys(chat.turns[1]).sort()).toEqual(Object.keys(chat.turns[0]).filter((key) => key !== 'pictures').sort())
  })

  it('a message that is sent keeps its pictures with their bytes; one sent with none has no such key', () => {
    const sent = beginTurn(emptyChat('c1', 'checkout'), 'Build this', 500, 'Claude Code', null, null, [ONE, TWO])
    expect(sent.turns[0].pictures).toEqual([ONE, TWO])
    expect(Object.keys(beginTurn(emptyChat('c1', 'checkout'), 'Build this', 500).turns[0])).not.toContain('pictures')
  })

  it('a turn holds the bytes of its pictures only while it is the chat\'s last: the next message lets them go, and leaves a turn without as it was', () => {
    const first = beginTurn(emptyChat('c1', 'checkout'), 'Build this', 500, 'Claude Code', null, null, [ONE, TWO])
    const second = beginTurn(first, 'And a cache', 600)
    expect(second.turns[0].pictures).toEqual([
      { type: 'image/jpeg', bytes: 1000 },
      { type: 'image/png', bytes: 68 },
    ])
    expect(beginTurn(second, 'And a queue', 700).turns[1]).toBe(second.turns[1])
  })

  it('the conversation as text says how many pictures a message came with, before its words', () => {
    const chat = beginTurn(beginTurn(emptyChat('c1', 'checkout'), 'Build this architecture', 500, 'Claude Code', null, null, [ONE, TWO]), 'And this one', 600, 'Claude Code', null, null, [TWO])
    expect(conversationText(chat)).toBe('You: [2 pictures] Build this architecture\n\nYou: [1 picture] And this one')
  })
})

describe('the files of a message, on its turn', () => {
  it('a turn holds the names of the files that its message went with; a message with none has no such key', () => {
    const sent = beginTurn(emptyChat('c1', 'checkout'), 'Draw these', 500, 'Claude Code', null, null, [], [], ['index.html', 'photo.png'])
    expect(sent.turns[0].fileNames).toEqual(['index.html', 'photo.png'])
    expect(Object.keys(beginTurn(emptyChat('c1', 'checkout'), 'Draw these', 500).turns[0])).not.toContain('fileNames')
  })

  it('a chat that comes back holds the names that its record says; a turn of it with none has no such key', () => {
    const turn = { parts: [], error: null, done: true, ok: true, stopped: false }
    const back = chatFromRecord({ chatId: 'c1', diagram: 'checkout', harness: null, running: null, turns: [{ ...turn, turn: '1', message: 'x', fileNames: ['notes.md'] }, { ...turn, turn: '2', message: 'y' }] }, 'checkout', 900)
    expect(back.turns[0].fileNames).toEqual(['notes.md'])
    expect(Object.keys(back.turns[1])).not.toContain('fileNames')
  })
})
