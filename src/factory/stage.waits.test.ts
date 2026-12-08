import { describe, expect, it } from 'vitest'
import { useUI } from '../store/uiStore'
import * as runtime from './index'
import type { ConnectorLook, StageTie, StationLook, WaitSign } from './index'
import { connectorLook, hideRun, restBeatsFrom, stageTies, stageWaits, stationLook, waitCard } from './stage'
import type { WaitCard, WaitCause } from './waits'

/**
 * The stage's contract for what work waits for (ai-factory-toc.md, T9.3), with no run on the stage: the names with
 * their types, no look that carries a sign or a tie, and the four functions with the answer they give when
 * nothing waits. Laid by the foundation of that chapter before the signs were written, and true ever since: with
 * no run, with the run left out of a picture and with the signs switched off the answers are what they are here.
 * What the looks carry when work does wait is in `stage.signs.test.ts` (a reader that answers what the test
 * says), `stage.waiting.test.ts` (the engine's fixtures and the real reader) and `stage.reference.test.ts` (the
 * reference).
 */

/** The signatures of T9.3: an export that takes or gives anything else does not compile. */
const SIGNATURES = {
  stageTies: stageTies satisfies () => readonly StageTie[],
  stageWaits: stageWaits satisfies () => { any: boolean; causes: readonly WaitCause[]; shown: string | null; says: string | null },
  waitCard: waitCard satisfies (at: { node: string } | { edge: string } | { item: number }) => WaitCard | null,
  restBeatsFrom: restBeatsFrom satisfies () => number | null,
}

/** A sign and a tie as T9.3 has them, written out: a look may carry them, and need not. */
const SIGN: WaitSign = { sign: 'holds', cause: 'closed', line: true, text: '403', count: 403, keeps: false, never: false, tone: 'plain', pace: true, beat: 1, past: false }
const WITH_SIGN: Pick<StationLook, 'wait'> = { wait: SIGN }
const WITHOUT_SIGN: Pick<StationLook, 'wait'> = {}
const WITH_TIE: Pick<ConnectorLook, 'tie'> = { tie: { toward: 'to', travel: 0.5, end: 'bar', never: false } }
const WITHOUT_TIE: Pick<ConnectorLook, 'tie'> = {}

describe('what work waits for on the stage, before it is drawn', () => {
  it('is passed on by the runtime under the names of T9.3', () => {
    for (const name of Object.keys(SIGNATURES)) {
      expect(runtime[name as keyof typeof SIGNATURES], name).toBe(SIGNATURES[name as keyof typeof SIGNATURES])
      expect(runtime.stage[name as keyof typeof SIGNATURES], name).toBe(SIGNATURES[name as keyof typeof SIGNATURES])
    }
    expect([WITH_SIGN.wait?.sign, WITHOUT_SIGN.wait, WITH_TIE.tie?.end, WITHOUT_TIE.tie]).toEqual(['holds', undefined, 'bar', undefined])
  })

  it('has no tie, no block for the legend, no card and no sign that beats at rest', () => {
    useUI.setState({ appMode: 'factory', factoryView: 'build', waits: true })
    expect(stageTies()).toEqual([])
    expect(stageWaits()).toMatchObject({ any: false, causes: [], shown: null, says: null })
    expect(waitCard({ node: 'reviewer' })).toBeNull()
    expect(waitCard({ edge: 'to-review' })).toBeNull()
    expect(waitCard({ item: 3 })).toBeNull()
    expect(restBeatsFrom()).toBeNull()
  })

  it('gives the same answers with the signs switched off and with the run left out of a picture', () => {
    useUI.setState({ appMode: 'factory', factoryView: 'build', waits: false })
    hideRun(true)
    try {
      expect(stageTies()).toEqual([])
      expect(stageWaits()).toMatchObject({ any: false, causes: [], shown: null, says: null })
      expect(waitCard({ node: 'reviewer' })).toBeNull()
      expect(restBeatsFrom()).toBeNull()
    } finally {
      hideRun(false)
      useUI.setState({ waits: true })
    }
  })

  it('puts no sign on a shape and no tie on a connector: a look is what it was', () => {
    useUI.setState({ appMode: 'factory', factoryView: 'build', waits: true })
    expect('wait' in stationLook('no-such-shape')).toBe(false)
    expect('tie' in connectorLook('no-such-connector')).toBe(false)
    // In Basic a look is the neutral one, as ever.
    useUI.setState({ appMode: 'basic' })
    expect('wait' in stationLook('no-such-shape')).toBe(false)
    expect('tie' in connectorLook('no-such-connector')).toBe(false)
    useUI.setState({ appMode: 'factory' })
  })

  it('adds nothing to what keeps the stage drawing: at rest, with no sign that beats, nothing is animating', () => {
    useUI.setState({ appMode: 'factory', factoryView: 'build', waits: true })
    expect(restBeatsFrom()).toBeNull()
    expect(runtime.playbackIsAnimating()).toBe(false)
  })
})
