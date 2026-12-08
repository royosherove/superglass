import { describe, expect, it } from 'vitest'
import { parseChatList } from '../../../remote/agent'
import type { AgentChatRecord } from '../../../remote/agent'
import { chatFromRecord } from '../chat'
import { keptHead as head, keptRecord } from '../testing/fakeAgent'
import { aboutOf, goingOn, groupsOf, namedAsNow, OTHERS_ROW, questionsBefore, rowId, rowsOf, rowWords, turnsToRead } from './list'


/** The diagram on the stage: “Checkout” of the workspace, with its own id. */
const ON_STAGE = { diagram: 'checkout', document: 'd_checkout' }

const LIST = [head('c3'), head('b1', { diagram: 'billing', diagramName: 'Billing' }), head('c2'), head('o1', { diagram: 'orders', diagramName: 'Orders' })]
const ids = (rows: ReturnType<typeof rowsOf>) => rows.map(rowId)

describe('the two groups of the list', () => {
  it('puts the chats about the diagram on the stage first, each group in the order the server gave', () => {
    const groups = groupsOf(LIST, ON_STAGE)
    expect(groups.here.map((chat) => chat.chatId)).toEqual(['c3', 'c2'])
    expect(groups.others.map((chat) => chat.chatId)).toEqual(['b1', 'o1'])
  })

  it('has every chat among the others where no workspace diagram is on the stage', () => {
    const groups = groupsOf(LIST, { diagram: null, document: 'd_browser' })
    expect(groups.here).toEqual([])
    expect(groups.others.map((chat) => chat.chatId)).toEqual(['c3', 'b1', 'c2', 'o1'])
  })
})

describe('a chat about an earlier diagram: one that was deleted, and the diagram on the stage made under its name', () => {
  const earlier = head('e1', { document: 'd_deleted', diagramName: 'Checkout as it was' })
  const ours = head('c1', { document: 'd_checkout' })
  const keptBefore = head('c0')

  it('is told apart by the diagram file’s own id, which the list’s reader takes from the server’s answer', () => {
    const listed = parseChatList({ chats: [{ chatId: 'e1', diagram: 'checkout', document: 'd_deleted' }, { chatId: 'c0', diagram: 'checkout' }] })
    expect(listed.chats.map((chat) => chat.document)).toEqual(['d_deleted', undefined])
    expect([aboutOf(earlier, ON_STAGE), aboutOf(ours, ON_STAGE), aboutOf(keptBefore, ON_STAGE), aboutOf(head('b1', { diagram: 'billing' }), ON_STAGE)]).toEqual(['earlier', 'here', 'here', 'other'])
  })

  it('stands among the other diagrams’ chats, not under "This diagram"; a chat kept before the server said that id stays where it was', () => {
    const groups = groupsOf([earlier, ours, keptBefore], ON_STAGE)
    expect([groups.here.map((chat) => chat.chatId), groups.others.map((chat) => chat.chatId)]).toEqual([['c1', 'c0'], ['e1']])
  })

  it('is gone on with nowhere, and says why: nothing is offered that would open the diagram that took its place', () => {
    expect(goingOn(earlier, { ...ON_STAGE, chatId: null, working: false }, new Map([['checkout', 'Checkout']]))).toEqual({
      why: 'This chat is about an earlier diagram called “Checkout as it was”: the one in the workspace now took its place. It can be read, copied and deleted.',
      opens: false,
    })
  })

  it('keeps the name it had: the workspace’s name for that place is another diagram’s', () => {
    expect(namedAsNow([earlier, ours], new Map([['checkout', 'Checkout today']]), ON_STAGE).map((chat) => chat.diagramName)).toEqual(['Checkout as it was', 'Checkout today'])
  })
})

describe('the rows the arrows walk', () => {
  const groups = groupsOf(LIST, ON_STAGE)

  it('end with the row of the other diagrams while that group is closed', () => {
    expect(ids(rowsOf(groups, false))).toEqual(['c3', 'c2', OTHERS_ROW])
    expect(rowsOf(groups, false).at(-1)).toEqual({ kind: 'others', count: 2, open: false })
  })

  it('go on with the other diagrams’ chats while it is open', () => {
    const rows = rowsOf(groups, true)
    expect(ids(rows)).toEqual(['c3', 'c2', OTHERS_ROW, 'b1', 'o1'])
    expect(rows.map((row) => row.kind === 'chat' && row.other)).toEqual([false, false, false, true, true])
  })

  it('have no row of the other diagrams where there are none', () => {
    expect(ids(rowsOf(groupsOf([head('c3')], ON_STAGE), false))).toEqual(['c3'])
  })
})

describe('what a row says', () => {
  const now = new Date(2026, 10, 25, 9, 30)
  /** A local time as the server writes it. */
  const at = (day: number, hour: number, minute: number): string => new Date(2026, 10, day, hour, minute).toISOString()

  it('says the first words, then when it was touched last, how many questions and what answered', () => {
    expect(rowWords(head('c1', { endedAt: at(25, 7, 10), turns: 1 }), false, null, now)).toMatchObject({ first: 'About c1', facts: '07:10 · 1 question · Claude Code', marks: [] })
    expect(rowWords(head('c1', { endedAt: at(24, 18, 5), turns: 3 }), false, null, now).facts).toBe('24 Nov · 3 questions · Claude Code')
    expect(rowWords(head('c1', { endedAt: at(25, 9, 29) }), false, null, new Date(2026, 10, 25, 9, 29, 30)).facts).toBe('just now · 2 questions · Claude Code')
  })

  it('names the diagram in front for a chat of another diagram', () => {
    expect(rowWords(head('b1', { diagramName: 'Billing', endedAt: at(24, 18, 5), turns: 3 }), true, null, now).facts).toBe('Billing · 24 Nov · 3 questions · Claude Code')
  })

  it('says when a chat began while its first turn is still working, and marks it', () => {
    const says = rowWords(head('c1', { startedAt: at(25, 9, 0), endedAt: null, turns: 1, running: true }), false, null, now)
    expect([says.facts, says.marks]).toEqual(['09:00 · 1 question · Claude Code', ['working']])
  })

  it('marks the chat that is on the stage', () => {
    expect(rowWords(head('c1'), false, 'c1', now).marks).toEqual(['open now'])
    expect(rowWords(head('c1', { running: true }), false, 'c1', now).marks).toEqual(['open now', 'working'])
  })

  it('tells a resting pointer the first words whole, then the day and the hour', () => {
    expect(rowWords(head('c1', { first: 'A long first message', endedAt: at(24, 18, 5) }), false, null, now).whole).toBe('A long first message\n24 Nov 2026, 18:05')
  })
})

describe('a kept chat as it is read', () => {
  const record: AgentChatRecord = {
    chatId: 'c1',
    diagram: 'checkout',
    harness: 'Claude Code',
    running: '3',
    turns: [
      {
        turn: '1',
        message: 'Add a cache',
        parts: [
          { type: 'text', text: 'I will add it.' },
          { type: 'activity', line: 'Added the shape “Cache”', kind: 'tool' },
          { type: 'activity', line: 'Connected “API” to “Cache”', kind: 'tool' },
          { type: 'text', text: 'Done: one shape and one connector.' },
        ],
        error: null,
        done: true,
        ok: true,
        stopped: false,
      },
      { turn: '2', message: 'And a queue', parts: [], error: null, done: true, ok: false, stopped: true },
      { turn: '3', message: 'And now?', parts: [{ type: 'text', text: 'Half an ans' }], error: null, done: false, ok: false, stopped: false },
    ],
  }
  const read = turnsToRead(chatFromRecord(record, 'checkout', 0))

  it('has each turn in the order it came: what was asked, then what the agent said and did as it happened', () => {
    expect(read.map((turn) => turn.asked)).toEqual(['Add a cache', 'And a queue', 'And now?'])
    expect(read[0].parts).toEqual([
      { kind: 'said', text: 'I will add it.' },
      { kind: 'did', lines: ['Added the shape “Cache”', 'Connected “API” to “Cache”'] },
      { kind: 'said', text: 'Done: one shape and one connector.' },
    ])
  })

  it('says how a turn ended where that needs a line, and that an agent is still at work on one', () => {
    expect(read[1].parts).toEqual([{ kind: 'end', text: 'You stopped the agent. What it had changed by then stays; undo takes it back.' }])
    expect(read[2].parts).toEqual([{ kind: 'end', text: 'The agent is still working on this.' }])
  })
})

describe('a kept chat that no longer begins with its first question', () => {
  const from = (first: string) => chatFromRecord(keptRecord('c1', { turns: [{ ...keptRecord('c1').turns[0], turn: first }] }), 'checkout', 0)

  it('says how many questions came before the first one that is kept, by that turn’s number', () => {
    expect([questionsBefore(from('2')), questionsBefore(from('41'))]).toEqual([1, 40])
  })

  it('counts none for a chat that is whole, for an empty one, and where a turn’s name is no number', () => {
    expect([questionsBefore(from('1')), questionsBefore(chatFromRecord(keptRecord('c1', { turns: [] }), 'checkout', 0)), questionsBefore(from('t3'))]).toEqual([0, 0, 0])
  })
})

describe('whether a kept chat can be gone on with', () => {
  const stage = { ...ON_STAGE, chatId: 'c1', working: false }

  const workspace = new Map([
    ['checkout', 'Checkout'],
    ['billing', 'Billing'],
  ])
  const billing = head('b1', { diagram: 'billing', diagramName: 'Billing' })

  it('can, for another chat of the diagram on the stage while no agent works there', () => {
    expect(goingOn(head('c2'), stage, workspace)).toEqual({ why: null, opens: false })
  })

  it('cannot for the chat that is open, and not while the agent works in the chat on the stage', () => {
    expect(goingOn(head('c1'), stage, workspace)).toEqual({ why: 'This is the chat you have open.', opens: false })
    expect(goingOn(head('c2'), { ...stage, working: true }, workspace)).toEqual({ why: 'The agent is working in the chat you have open. Stop it, or wait for it to finish.', opens: false })
  })

  it('can for a chat of another diagram, and for any chat with no workspace diagram on the stage, once its diagram is opened: one press does both', () => {
    expect(goingOn(billing, stage, workspace)).toEqual({ why: 'This chat is about “Billing”.', opens: true })
    expect(goingOn(head('c2'), { diagram: null, document: 'd_browser', chatId: null, working: false }, workspace)).toEqual({ why: 'This chat is about “Checkout”.', opens: true })
  })

  it('cannot for a chat whose diagram the workspace has no more: it says so, and nothing is offered that would open nothing', () => {
    expect(goingOn(billing, stage, new Map([['checkout', 'Checkout']]))).toEqual({ why: 'This chat is about “Billing”, which is no longer in the workspace. It can be read, copied and deleted.', opens: false })
  })

  it('offers the press where the server gave no list of the workspace’s diagrams: whether the diagram is there is not known', () => {
    expect(goingOn(billing, stage, null)).toEqual({ why: 'This chat is about “Billing”.', opens: true })
  })
})

describe('the name a chat’s diagram goes by', () => {
  const kept = [head('b1', { diagram: 'billing', diagramName: 'Billing' }), head('o1', { diagram: 'orders', diagramName: 'Orders' })]

  it('is the name the workspace has for it now: a diagram that was renamed since is found by its new name', () => {
    expect(namedAsNow(kept, new Map([['billing', 'Invoices']]), ON_STAGE).map((chat) => chat.diagramName)).toEqual(['Invoices', 'Orders'])
  })

  it('is the name the chat kept, for a diagram that is gone and where the server gave no list', () => {
    expect(namedAsNow(kept, null, ON_STAGE).map((chat) => chat.diagramName)).toEqual(['Billing', 'Orders'])
  })
})

describe('a kept chat whose message came with pictures, as it is read', () => {
  it('says how many before the message\'s words, in words alone', () => {
    const turn = { parts: [{ type: 'text' as const, text: 'Done.' }], error: null, done: true, ok: true, stopped: false }
    const record: AgentChatRecord = {
      chatId: 'c1',
      diagram: 'checkout',
      harness: 'Claude Code',
      running: null,
      turns: [
        { ...turn, turn: '1', message: 'Build this architecture into the diagram', pictures: [{ type: 'image/jpeg', bytes: 348211 }] },
        { ...turn, turn: '2', message: ' And these ', pictures: [{ type: 'image/png', bytes: 68 }, { type: 'image/png', bytes: 69 }] },
        { ...turn, turn: '3', message: 'And a cache' },
      ],
    }
    expect(turnsToRead(chatFromRecord(record, 'checkout', 0)).map((one) => one.asked)).toEqual(['[1 picture] Build this architecture into the diagram', '[2 pictures] And these', 'And a cache'])
  })
})
