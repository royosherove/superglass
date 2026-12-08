import { describe, expect, it } from 'vitest'
import { parseAgentEvent, parseChatRecord } from '../../remote/agent'
import { applyEvent, emptyChat, itemsOfParts } from './chat'

describe('a diagram the agent made, in the chat', () => {
  it('is read from the event that says the diagram was made, and an event without one names none', () => {
    expect(parseAgentEvent('activity', { turn: 1, line: 'Created the diagram "Review team"', kind: 'add', diagram: 'review-team' })).toEqual({ type: 'activity', turn: '1', line: 'Created the diagram "Review team"', kind: 'add', diagram: 'review-team' })
    expect(parseAgentEvent('activity', { turn: 1, line: 'Added 1 shape', kind: 'add' })).toEqual({ type: 'activity', turn: '1', line: 'Added 1 shape', kind: 'add' })
    expect(parseAgentEvent('activity', { turn: 1, line: 'Added 1 shape', kind: 'add', diagram: 7 })).toEqual({ type: 'activity', turn: '1', line: 'Added 1 shape', kind: 'add' })
  })

  it('stays with its line as the turn is followed', () => {
    const chat = applyEvent(emptyChat('c1', 'checkout'), { type: 'activity', turn: '4', line: 'Created the diagram "Review team"', kind: 'add', diagram: 'review-team' }, 900)
    expect(chat.turns[0].items).toEqual([{ type: 'activity', lines: [{ line: 'Created the diagram "Review team"', kind: 'add', diagram: 'review-team' }] }])
  })

  it('is still with its line in a kept chat that is opened again', () => {
    const record = parseChatRecord('c1', { chatId: 'c1', diagram: 'checkout', turns: [{ turn: 1, message: 'Make one', done: true, ok: true, items: [{ type: 'activity', line: 'Created the diagram "Review team"', kind: 'add', diagram: 'review-team' }, { type: 'activity', line: 'Added 1 shape', kind: 'add' }] }] })
    expect(itemsOfParts(record.turns[0].parts)).toEqual([
      { type: 'activity', lines: [{ line: 'Created the diagram "Review team"', kind: 'add', diagram: 'review-team' }, { line: 'Added 1 shape', kind: 'add' }] },
    ])
  })
})
