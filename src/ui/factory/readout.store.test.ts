import { beforeEach, describe, expect, it } from 'vitest'
import { useRun } from '../../factory'
import { advancePlayback } from '../../factory/stage'
import type { ArchDocument } from '../../model/types'
import { docOf } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { runStands } from './readout'

/*
 * `runStands` held against the run's store: the store starts a run over when Play is pressed at its end, by a
 * figure that it does not publish, so the two cannot be one expression. These rows play a small run out through
 * the store, by steps and by the clock, and ask both.
 */

/** Trigger, Agent, CI, Review: one piece of work, three steps. */
function line(): ArchDocument {
  const doc = docOf(
    [
      { id: 'a', x: 0, label: 'Trigger' },
      { id: 'b', x: 240, label: 'Agent' },
      { id: 'c', x: 480, label: 'CI' },
      { id: 'd', x: 720, label: 'Review' },
    ],
    [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' },
      { id: 'cd', source: 'c', target: 'd' },
    ],
  )
  doc.nodes.a.factory = { role: 'source', every: 600, varies: 0 }
  for (const id of ['b', 'c', 'd']) doc.nodes[id].factory = { role: 'work', takes: 100, varies: 0 }
  doc.factory = { scenarios: [{ id: 's_one', name: 'One piece of work', about: '', load: 'one', starts: [], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } }], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

const FRAME = 1 / 60
/** More frames than any run of three steps takes: the row counts frames and never waits on the clock. */
const MOST_FRAMES = 60 * 60
const run = () => useRun.getState()
/** What the store publishes, with a run that a person has in hand and no stop said. */
const stands = () => runStands({ ...run(), inHand: true, stopSpeaks: false })

beforeEach(() => {
  // Through Basic and back: the store forgets under which view a run was last asked for.
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [] })
  useDoc.getState().setDocument(line())
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: true })
  run().wantPart('keep')
})

describe('runStands and Play of the run’s store', () => {
  it('says at the end where a run has played out, and there a press of Play starts the run over from its start', () => {
    run().play()
    expect([run().beats, stands()]).toEqual([3, 'playing'])
    let frames = 0
    while (run().playing && frames < MOST_FRAMES) {
      advancePlayback(FRAME, true)
      frames++
    }
    expect([run().playing, run().beat, stands()], `played out after ${frames} frames`).toEqual([false, 2, 'atEnd'])

    run().play()
    advancePlayback(FRAME, true)
    expect([run().playing, run().beat, stands()]).toEqual([true, 0, 'playing'])
    run().pause()
    expect([run().beat, stands()]).toEqual([0, 'paused'])
    // After a step by hand onto the last step the answer is "at the end" as soon as the step is taken, while the
    // store still glides there (for under a second a press of Play would go on and not start over): the store
    // publishes nothing when the glide ends, so the answer does not wait for it.
    run().stepForward()
    run().stepForward()
    expect([run().beat, stands()]).toEqual([2, 'atEnd'])
  })

  it('says at the end where a run has played out by the clock, and there a press of Play starts the run over from its start', () => {
    run().setMotion('time')
    run().play()
    expect([run().motion, stands()]).toEqual(['time', 'playing'])
    let frames = 0
    while (run().playing && frames < MOST_FRAMES) {
      advancePlayback(FRAME, true)
      frames++
    }
    const { ended } = run().run!
    expect([run().playing, run().time >= ended, stands()], `played out after ${frames} frames`).toEqual([false, true, 'atEnd'])

    run().play()
    advancePlayback(FRAME, true)
    expect([run().playing, run().time < ended, stands()]).toEqual([true, true, 'playing'])
    // Paused in its first half second the run is at its start, as the run bar says it; past it, paused.
    run().pause()
    expect([run().time < 0.5, stands()]).toEqual([true, null])
    run().seek(ended / 2)
    expect([run().time, stands()]).toEqual([ended / 2, 'paused'])
    run().restart()
    expect([run().time, stands()]).toEqual([0, null])
  })
})
