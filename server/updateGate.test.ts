import { describe, expect, it } from 'vitest'
import { AGENT_QUIET_MS, gateWords, MOST_HELD_MS, updateGate, workOf } from './updateGate'
import type { Work } from './updateGate'

/** A gate with a clock that the row moves. */
function clocked() {
  let at = 1000
  return { gate: updateGate(() => at), goOn: (ms: number) => void (at += ms) }
}

describe('what a restart would cut off now', () => {
  it('is nothing on a server at rest, and the work that is under way until each of it has ended', () => {
    const { gate } = clocked()
    expect(gate.blocked()).toBeNull()
    const [first, second] = [gate.begin('turn'), gate.begin('turn')]
    first()
    // Said twice, an end counts once: the other turn is still at work.
    first()
    expect(gate.blocked()).toBe('An agent is working in a chat. A restart would cut it off: try again when it has ended.')
    second()
    expect(gate.blocked()).toBeNull()
  })

  it.each<Work>(['turn', 'trial', 'export', 'upload', 'pack', 'link', 'speech', 'dialog'])('names the work: %s', (work) => {
    const { gate } = clocked()
    const over = gate.begin(work)
    expect(gate.blocked()).toBe(gateWords.underWay(work))
    over()
    expect(gate.blocked()).toBeNull()
  })

  it('counts an agent of another program as at work for a minute after its last request', () => {
    const { gate, goOn } = clocked()
    gate.agentAsked()
    goOn(AGENT_QUIET_MS - 1)
    expect(gate.blocked()).toBe(gateWords.agentAsked)
    gate.agentAsked()
    goOn(AGENT_QUIET_MS - 1)
    expect(gate.blocked()).toBe(gateWords.agentAsked)
    goOn(1)
    expect(gate.blocked()).toBeNull()
  })
})

describe('a gate that is held', () => {
  it('refuses new work with one sentence until every hold is let go, and is not itself work that a restart would cut', () => {
    const { gate } = clocked()
    expect(gate.refused()).toBeNull()
    const [install, restart] = [gate.hold(), gate.hold()]
    expect([gate.refused(), gate.blocked()]).toEqual([gateWords.held, null])
    install()
    expect(gate.refused()).toBe(gateWords.held)
    restart()
    expect(gate.refused()).toBeNull()
  })

  it('lets go by itself when its time is over, and no hold is longer than the longest', () => {
    const { gate, goOn } = clocked()
    gate.hold(5000)
    goOn(4999)
    expect(gate.refused()).toBe(gateWords.held)
    goOn(1)
    expect(gate.refused()).toBeNull()
    gate.hold(MOST_HELD_MS * 10)
    goOn(MOST_HELD_MS)
    expect(gate.refused()).toBeNull()
  })
})

it('reads the work of a request from its method and address, and none for a request that a restart waits for', () => {
  const works: Array<[string, string, Work | undefined]> = [
    ['POST', 'agent/chats/c1/turns', 'turn'],
    ['POST', 'agent/harnesses/fake/trial', 'trial'],
    ['POST', 'agent/folder-dialog', 'dialog'],
    ['POST', 'diagrams/checkout/export', 'export'],
    ['POST', 'sheet', 'export'],
    ['POST', 'files', 'upload'],
    ['POST', 'pack-install', 'pack'],
    ['POST', 'linked', 'link'],
    ['POST', 'voice/hear', 'speech'],
    ['GET', 'files/abc', undefined],
    ['GET', 'sheet', undefined],
    ['PUT', 'diagrams/checkout', undefined],
    ['POST', 'diagrams/checkout/ops', undefined],
    ['GET', 'agent/chats/c1/events', undefined],
    ['DELETE', 'agent/chats/c1/turn', undefined],
  ]
  expect(works.map(([method, address]) => workOf(method, address.split('/')))).toEqual(works.map(([, , work]) => work))
})

describe('the gate, for an update', () => {
  it('is held by one update at a time, and a second takes no hold', () => {
    const gate = updateGate(() => 0)
    const over = gate.beginUpdate()
    expect([gate.updating(), gate.refused()]).toEqual([true, gateWords.held])
    expect(gate.beginUpdate()).toBeNull()
    over?.()
    expect([gate.updating(), gate.refused()]).toEqual([false, null])
    // Said twice, it ends no later one.
    const next = gate.beginUpdate()
    over?.()
    expect(gate.updating()).toBe(true)
    next?.()
    expect(gate.refused()).toBeNull()
  })

  it('knows of an update for as long as it lasts, also where its hold has ended by itself', () => {
    let now = 0
    const gate = updateGate(() => now)
    const over = gate.beginUpdate()
    now = MOST_HELD_MS + 1
    expect([gate.updating(), gate.refused(), gate.beginUpdate()]).toEqual([true, null, null])
    over?.()
    expect(gate.updating()).toBe(false)
  })
})
