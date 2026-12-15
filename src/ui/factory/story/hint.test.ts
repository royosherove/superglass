import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useRun } from '../../../factory'
import type { ArchDocument } from '../../../model/types'
import { docOf } from '../../../sim/testkit'
import { useDoc } from '../../../store/docStore'
import { startShell } from '../../../store/shellChoice'
import { useUI } from '../../../store/uiStore'
import { storyHint } from './hint'

/*
 * The hint of Story for a story with steps, in both of the window's interfaces: what its last words say that the
 * key of "Play" does, at rest and while the story plays by itself.
 */

/** Trigger, Agent, CI: a story of two steps. */
function told(): ArchDocument {
  const doc = docOf(
    [
      { id: 'a', x: 0, label: 'Trigger' },
      { id: 'b', x: 240, label: 'Agent' },
      { id: 'c', x: 480, label: 'CI' },
    ],
    [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' },
    ],
  )
  doc.nodes.a.factory = { role: 'source', every: 600, varies: 0 }
  for (const id of ['b', 'c']) doc.nodes[id].factory = { role: 'work', takes: 100, varies: 0 }
  const steps = [
    { id: 's1', hops: [{ edge: 'ab' }], say: 'It begins.' },
    { id: 's2', hops: [{ edge: 'bc' }], say: 'It goes on.' },
  ]
  doc.factory = { scenarios: [{ id: 's_told', name: 'A story', about: '', load: 'one', starts: [], steps, changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } }], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

const AT_REST = "' next step, ; back, Space plays by itself"
const WHILE_IT_PLAYS = "' next step, ; back, Space pauses"

beforeEach(() => {
  // Through Basic and back: the store forgets under which view a run was last asked for.
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'story', scenarioId: null, toasts: [] })
  useDoc.getState().setDocument(told())
})

afterEach(() => {
  useRun.getState().pause()
  startShell(null)
})

describe('the hint of Story for a story with steps', () => {
  it('says in the simple UI that the key of “Play” pauses while the story plays by itself, and that it plays by itself at rest: before the first Play and after a pause', () => {
    startShell('lean')
    expect(storyHint()).toBe(AT_REST)
    useRun.getState().play()
    expect([useRun.getState().playing, storyHint()]).toEqual([true, WHILE_IT_PLAYS])
    useRun.getState().pause()
    expect([useRun.getState().playing, storyHint()]).toEqual([false, AT_REST])
  })

  it('says in the classic UI that the key of “Play” plays by itself, at rest and while the story plays', () => {
    startShell('full')
    expect(storyHint()).toBe(AT_REST)
    useRun.getState().play()
    expect([useRun.getState().playing, storyHint()]).toEqual([true, AT_REST])
  })
})
