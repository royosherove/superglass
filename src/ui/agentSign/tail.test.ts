import { beforeEach, describe, expect, it } from 'vitest'
import type { AgentEvent, AgentStreamSignal } from '../../remote/agent'
import { agent } from '../agent/agent'
import { emptyChat } from '../agent/chat'
import type { ChatTurn, TurnItem } from '../agent/chat'
import type { Run } from './atWork'
import { hear, LINES_SHOWN, offer, setUnfolded, showWork, tailOf, unfoldedNow, useTailStore, workCanBeShown } from './tail'

/*
 * What the card of the sign shows, and the one stream it listens to. The server is a stand-in that the cases
 * speak through: no request is made and no agent is asked anything.
 */

const did = (...lines: string[]): TurnItem => ({ type: 'activity', lines: lines.map((line) => ({ line, kind: 'read' })) })
const turn = (over: Partial<ChatTurn> = {}): ChatTurn => ({ key: 'k1', id: 't1', message: 'The message of the person', items: [], status: 'working', error: null, harness: null, model: null, effort: null, startedAt: 5000, activeAt: 5000, seq: 0, unconfirmed: false, stopAsked: false, ...over })
const own: Run = { key: 'k1', began: 5000, state: 'working' }
const other: Run = { key: 'describe-1@1000', began: 1000, state: 'working', told: true, hears: 'describe-1', from: 'command' }
const ofATab: Run = { key: 'c7@2000', began: 2000, state: 'working', told: true, hears: 'c7', from: 'page' }
/** Marks that no person sees, made from their numbers: one that turns the order of a line, one of no width. */
const TURNS_THE_LINE = String.fromCharCode(8238)
const NO_WIDTH = String.fromCharCode(8203)

/** A stand-in for the chat's streams: which chats are listened to now, and a way to speak on a chat's stream. */
function streams() {
  const open = new Map<string, { event: (event: AgentEvent) => void; signal: (signal: AgentStreamSignal) => void }>()
  const opened: string[] = []
  return {
    opened,
    listened: () => [...open.keys()],
    says: (chat: string, event: AgentEvent) => open.get(chat)?.event(event),
    signals: (chat: string, signal: AgentStreamSignal) => open.get(chat)?.signal(signal),
    client: {
      events(chat: string, event: (event: AgentEvent) => void, signal?: (signal: AgentStreamSignal) => void) {
        opened.push(chat)
        open.set(chat, { event, signal: signal ?? (() => {}) })
        return () => void open.delete(chat)
      },
    },
  }
}
const step = (line: string, seq: number, of = 't1'): AgentEvent => ({ type: 'activity', turn: of, line, kind: 'read', seq })
const heardLines = () => useTailStore.getState().heard?.lines
const stands = () => useTailStore.getState()

beforeEach(() => {
  hear(null)
  useTailStore.setState({ chosen: new Map(), quiet: false, offered: null, heard: null })
  agent.store.setState({ chats: {} })
})

describe('what the card of this tab’s own run shows', () => {
  it('shows the last three lines, the newest last, each on one line', () => {
    const tail = tailOf(own, turn({ items: [did('Read a.ts', 'Read b.ts'), { type: 'text', text: 'The answer of the agent' }, did('Added\n  a shape', 'Read d.ts')] }), null)
    expect(LINES_SHOWN).toBe(3)
    expect(tail).toEqual({ lines: ['Read b.ts', 'Added a shape', 'Read d.ts'], why: null, known: true })
  })

  it('a line that holds markup or an unseen mark is shown as letters', () => {
    const tail = tailOf(own, turn({ items: [did('<img src=x onerror=alert(1)>', `Read ${TURNS_THE_LINE}txt.exe${NO_WIDTH}`)] }), null)
    expect(tail.lines).toEqual(['<img src=x onerror=alert(1)>', 'Read \\u202etxt.exe\\u200b'])
  })

  it('never shows the message of the person or the answer of the agent', () => {
    const tail = tailOf(own, turn({ items: [{ type: 'text', text: 'The answer of the agent' }, did('Read a.ts')] }), null)
    expect(JSON.stringify(tail)).not.toMatch(/The message of the person|The answer of the agent/)
  })

  it('says why a run did not finish: the failure’s own sentence, as a stranger’s text on one line', () => {
    const failed = turn({ status: 'failed', error: `The agent ended\nwith <b>code 2</b>${TURNS_THE_LINE}`, items: [did('Read a.ts')] })
    expect(tailOf({ ...own, state: 'failed' }, failed, null)).toEqual({ lines: ['Read a.ts'], why: 'The agent ended with <b>code 2</b>\\u202e', known: true })
    expect(tailOf({ ...own, state: 'done' }, turn({ status: 'done' }), null).why).toBeNull()
  })

  it('a line that is longer than the card is cut once, in its middle, and keeps its end: a path keeps its file’s name', () => {
    const [line] = tailOf(own, turn({ items: [did('Read src/very-long-folder-name/another-long-folder/orders.test.ts')] }), null).lines
    expect(line).toBe('Read src/very-lo…ong-folder/orders.test.ts')
    expect(line).toHaveLength(42)
    expect(tailOf(own, turn({ items: [did('x'.repeat(42))] }), null).lines).toEqual(['x'.repeat(42)])
  })

  it('a line that was cut to 120 units before shows one ellipsis on the card, of this tab’s own run and of another chat’s', () => {
    const long = `Read ${'folder/'.repeat(60)}orders.test.ts`
    const server = streams()
    hear(other, server.client)
    server.says('describe-1', step(long, 0))
    const shown = [tailOf(own, turn({ items: [did(long)] }), null).lines[0], tailOf(other, undefined, useTailStore.getState().heard).lines[0]]
    expect(shown).toEqual(['Read folder/fold…der/folder/orders.test.ts', 'Read folder/fold…der/folder/orders.test.ts'])
  })

  it('the cut leaves no half of a pair at either edge', () => {
    const [line] = tailOf(own, turn({ items: [did(String.fromCodePoint(128512).repeat(60))] }), null).lines
    expect([line.length <= 42, /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(line)]).toEqual([true, false])
  })

  it('why a run did not finish is cut once to what two lines of the card hold, and keeps its start and its end', () => {
    const failed = turn({ status: 'failed', error: `The agent ended with code 2 after ${'a long story '.repeat(30)}and that was the end of it.` })
    const { why } = tailOf({ ...own, state: 'failed' }, failed, null)
    expect([why?.length, why?.split('…').length, why?.slice(0, 27), why?.slice(-11)]).toEqual([72, 2, 'The agent ended with code 2', 'end of it.'.padStart(11)])
  })

  it('has nothing to show for a run whose turn this tab does not hold', () => {
    expect(tailOf(own, undefined, null)).toEqual({ lines: [], why: null, known: false })
    expect(tailOf({ ...other, hears: undefined }, undefined, null).known).toBe(false)
  })
})

describe('when the card is unfolded', () => {
  it('is unfolded as it comes only for a run that the command line started: folded for a run of another tab or program, and for this tab’s own', () => {
    expect([unfoldedNow(other, stands()), unfoldedNow(ofATab, stands()), unfoldedNow({ ...other, from: 'other' }, stands()), unfoldedNow(own, stands())]).toEqual([true, false, false, false])
  })

  it('a press folds it for that run and it stays folded; a press brings it back; the next run starts as its kind does', () => {
    setUnfolded(other, false)
    expect(unfoldedNow(other, stands())).toBe(false)
    setUnfolded(other, true)
    expect(unfoldedNow(other, stands())).toBe(true)
    setUnfolded(own, true)
    expect(unfoldedNow(own, stands())).toBe(true)
    expect(unfoldedNow({ ...own, key: 'k2' }, stands())).toBe(false)
  })

  it('what a person chose for a run stays while they press the sign of another run', () => {
    setUnfolded(other, false)
    setUnfolded(own, true)
    setUnfolded(own, false)
    setUnfolded(own, true)
    expect([unfoldedNow(other, stands()), unfoldedNow(own, stands())]).toEqual([false, true])
  })

  it('once a person folded a card that had opened by itself, the next run of the command line stays folded, until a press unfolds a card', () => {
    const next: Run = { ...other, key: 'describe-2@9000' }
    setUnfolded(other, false)
    expect(unfoldedNow(next, stands())).toBe(false)
    setUnfolded(next, true)
    expect([unfoldedNow(next, stands()), unfoldedNow({ ...other, key: 'describe-3@20000' }, stands())]).toEqual([true, true])
  })

  it('folding the card of this tab’s own run, which only a press unfolds, leaves the next run of the command line to open by itself', () => {
    setUnfolded(own, true)
    setUnfolded(own, false)
    expect(unfoldedNow(other, stands())).toBe(true)
  })

  it('remembers what was chosen for the newest thirty-two runs', () => {
    setUnfolded(own, true)
    for (let at = 0; at < 32; at += 1) setUnfolded({ key: `later-${at}` }, true)
    expect([stands().chosen.size, unfoldedNow(own, stands())]).toEqual([32, false])
  })

  it('the command unfolds the card of the sign that is on the page, and is greyed where there is none', () => {
    expect(workCanBeShown()).toBe(false)
    showWork()
    expect(stands().chosen.size).toBe(0)
    offer(own.key)
    expect(workCanBeShown()).toBe(true)
    showWork()
    expect(unfoldedNow(own, stands())).toBe(true)
    offer(null)
    expect(workCanBeShown()).toBe(false)
  })
})

describe('the chat of a run that is not this tab’s, listened to for its lines', () => {
  it('listens to the chat of the run alone, shows its last three things done, and hangs up at its end', () => {
    const server = streams()
    hear(other, server.client)
    expect(server.listened()).toEqual(['describe-1'])
    server.signals('describe-1', { type: 'hello', running: 't1', turns: 1 })
    for (const [at, line] of ['Read a.ts', 'Read b.ts', 'Added a shape', 'Read d.ts'].entries()) server.says('describe-1', step(line, at))
    expect(tailOf(other, undefined, useTailStore.getState().heard)).toEqual({ lines: ['Read b.ts', 'Added a shape', 'Read d.ts'], why: null, known: true })
    server.says('describe-1', { type: 'done', turn: 't1', ok: true, stopped: false, seq: 4 })
    expect(server.listened()).toEqual([])
    // The lines stand until the sign leaves, and the run is not asked again.
    hear(other, server.client)
    expect([heardLines(), server.opened]).toEqual([['Read b.ts', 'Added a shape', 'Read d.ts'], ['describe-1']])
  })

  it('a line of the stream that holds markup or an unseen mark is shown as letters, cut to its bound', () => {
    const server = streams()
    hear(other, server.client)
    server.says('describe-1', step(`<script>alert(1)</script>${TURNS_THE_LINE}`, 0))
    server.says('describe-1', step('x'.repeat(10_000), 1))
    expect(heardLines()?.[0]).toBe('<script>alert(1)</script>\\u202e')
    expect(heardLines()?.[1]).toHaveLength(120)
  })

  it('reads no word of the agent’s answer and no failure’s words of another chat', () => {
    const server = streams()
    hear(other, server.client)
    server.says('describe-1', { type: 'text', turn: 't1', delta: 'The answer of the agent', seq: 0 })
    server.says('describe-1', { type: 'error', turn: 't1', message: 'The words of a failure', seq: 1 })
    expect(heardLines()).toEqual([])
  })

  it('a stream that comes back says no line twice', () => {
    const server = streams()
    hear(other, server.client)
    server.signals('describe-1', { type: 'hello', running: 't1', turns: 1 })
    server.says('describe-1', step('Read a.ts', 0))
    server.says('describe-1', step('Read b.ts', 1))
    server.signals('describe-1', { type: 'open' })
    server.signals('describe-1', { type: 'hello', running: 't1', turns: 1 })
    for (const [at, line] of ['Read a.ts', 'Read b.ts', 'Read c.ts'].entries()) server.says('describe-1', step(line, at))
    expect(heardLines()).toEqual(['Read a.ts', 'Read b.ts', 'Read c.ts'])
  })

  it('starts anew for a next turn of the chat', () => {
    const server = streams()
    hear(other, server.client)
    server.signals('describe-1', { type: 'hello', running: 't1', turns: 1 })
    server.says('describe-1', step('Read a.ts', 5))
    server.signals('describe-1', { type: 'hello', running: 't2', turns: 2 })
    server.says('describe-1', step('Read z.ts', 0, 't2'))
    expect(heardLines()).toEqual(['Read z.ts'])
  })

  it('hangs up where the stream names no running turn', () => {
    const server = streams()
    hear(other, server.client)
    server.signals('describe-1', { type: 'hello', running: null, turns: 1 })
    expect(server.listened()).toEqual([])
    expect(tailOf(other, undefined, useTailStore.getState().heard)).toEqual({ lines: [], why: null, known: true })
  })

  it('shows no line where the chat cannot be listened to, and does not ask again for that run', () => {
    const server = streams()
    hear(other, server.client)
    server.says('describe-1', step('Read a.ts', 0))
    server.signals('describe-1', { type: 'closed' })
    expect(tailOf(other, undefined, useTailStore.getState().heard)).toEqual({ lines: [], why: null, known: false })
    hear(other, server.client)
    expect([server.listened(), server.opened]).toEqual([[], ['describe-1']])
    // A next run is asked again.
    hear({ ...other, key: 'describe-1@9000' }, server.client)
    expect(server.opened).toEqual(['describe-1', 'describe-1'])
  })

  it('hangs up when it is told to, and comes back to the same run without a line said twice', () => {
    const server = streams()
    hear(other, server.client)
    server.says('describe-1', step('Read a.ts', 0))
    hear(null)
    expect(server.listened()).toEqual([])
    hear(other, server.client)
    server.says('describe-1', step('Read a.ts', 0))
    server.says('describe-1', step('Read b.ts', 1))
    expect(heardLines()).toEqual(['Read a.ts', 'Read b.ts'])
  })

  it('never two listeners: one stream at a time, and none for a run with no chat to hear', () => {
    const server = streams()
    hear(other, server.client)
    hear(other, server.client)
    hear({ key: 'c2@7000', hears: 'c2' }, server.client)
    expect([server.listened(), server.opened]).toEqual([['c2'], ['describe-1', 'c2']])
    hear({ key: 'k1' }, server.client)
    expect(server.listened()).toEqual([])
  })

  it('opens no stream for a chat that this tab’s own chat holds, under whichever diagram, whatever the news says', () => {
    const server = streams()
    agent.store.setState({ chats: { another: emptyChat('describe-1', 'another') } })
    hear(other, server.client)
    expect([server.opened, server.listened()]).toEqual([[], []])
  })

  it('hangs up the moment this tab’s own chat holds that chat: the chat has its own listener', () => {
    const server = streams()
    hear(other, server.client)
    agent.store.setState({ chats: { flow: emptyChat('c9', 'flow') } })
    expect(server.listened()).toEqual(['describe-1'])
    agent.store.setState({ chats: { flow: emptyChat('describe-1', 'flow') } })
    expect(server.listened()).toEqual([])
  })
})
