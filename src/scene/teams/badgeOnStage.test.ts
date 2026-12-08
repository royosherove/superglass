import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { scenario } from '../../factory/engine/testkit'
import { runBeats, useRun } from '../../factory/runStore'
import { advancePlayback, hideRun, stationLook } from '../../factory/stage'
import { lineOfTwoTeams, noTeamAnywhere } from '../../factory/teams/run/testkit'
import { DEFAULT_FACTORY_DOC } from '../../model/factory'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * On the stage: under the lens Teams, with a run, the shape where work arrives from
 * another team wears the badge; no shape wears one before the run, under another lens, or in a drawing with no
 * team.
 */

const FRAME = 1 / 60
const watch = (seconds: number): void => {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) advancePlayback(FRAME, true)
}

/** Opens a drawing with one scenario of one piece of work, in Build under the lens Teams. */
function show(doc: ArchDocument): void {
  doc.factory = { scenarios: [scenario({ id: 's_one', name: 'One' })], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
  useDoc.getState().setDocument(doc)
  useUI.getState().setFactoryView('build')
  useUI.getState().setLens('teams')
  watch(0.5)
}

/** Works the lead out and plays it to its end. */
function toTheEnd(): void {
  useRun.getState().ensure()
  watch(0.2)
  useRun.getState().seekBeat(runBeats().length - 1)
  watch(2)
}

const badges = (): Array<[ID, string]> =>
  Object.keys(useDoc.getState().doc.nodes).flatMap((id) => {
    const badge = stationLook(id).badge
    return badge ? [[id, badge.text] as [ID, string]] : []
  })

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, presenting: false, exporting: false, shownNodeIds: null, shownBy: null })
})

afterEach(() => {
  hideRun(false)
  vi.useRealTimers()
})

describe('the badge of the lens Teams on the stage', () => {
  it('stands at the shape where work arrives from another team, once the run has brought it there', () => {
    show(lineOfTwoTeams().doc)
    expect(badges()).toEqual([])
    toTheEnd()
    expect(badges()).toEqual([['inbox', 'from Platform: 1']])
  })

  it('stands at no shape under another lens', () => {
    show(lineOfTwoTeams().doc)
    toTheEnd()
    useUI.getState().setLens('by')
    watch(0.5)
    expect(badges()).toEqual([])
  })

  it('stands at no shape of a drawing with no team', () => {
    show(noTeamAnywhere().doc)
    toTheEnd()
    expect(badges()).toEqual([])
  })
})
