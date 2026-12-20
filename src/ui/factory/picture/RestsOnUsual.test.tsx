// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { factoryDoc } from '../../../factory/engine/testkit'
import { partWhileMarked } from '../../../factory/picture'
import { madeToSayNothing } from '../../../model/testing/madeToSayNothing'
import { madeToSayWork } from '../../../model/testing/madeToSayWork'
import type { ArchDocument, FactoryRun } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { loadRestsOn } from './actions'
import { RestsOnUsual } from './RestsOnUsual'

/*
 * The one sentence that the panels of Simulate, Bottleneck and Observe say of a load on a drawing in which
 * nothing says how work runs: which run it is said of, in whose words, and the paragraph that the panels share.
 */

const LOAD: Pick<FactoryRun, 'part' | 'source'> = { part: 'load', source: 'simulated' }
const LEAD: Pick<FactoryRun, 'part' | 'source'> = { part: 'lead', source: 'simulated' }
const RECORDED: Pick<FactoryRun, 'part' | 'source'> = { part: 'load', source: 'recorded' }

/** Two shapes and a connector with nothing of a run stored on them: nothing in the drawing says how work runs. */
const quiet = (): ArchDocument => madeToSayNothing(factoryDoc([{ id: 'a' }, { id: 'b' }], [{ id: 'ab', from: 'a', to: 'b' }]))

/** The two shapes laid in the window: as they are, or with one kind of work, by which the drawing says how work runs. */
function drawing(says: 'nothing of work' | 'work'): ArchDocument {
  useDoc.getState().setDocument(says === 'work' ? madeToSayWork(quiet()) : quiet())
  return useDoc.getState().doc
}

describe('what a panel says of the load it reads', () => {
  it('is the sentence that heads a load asked by name at every door, on a drawing in which nothing says how work runs', () => {
    const doc = drawing('nothing of work')
    const says = loadRestsOn(doc, LOAD)
    expect(says).toBe(partWhileMarked(doc, 'load')?.says)
    expect(says).toMatch(/rests on the usual numbers/)
  })

  it.each([
    ['one piece of work', LEAD],
    ['a recorded run', RECORDED],
    ['no run', null],
  ] as const)('is nothing for %s on such a drawing', (_what, run) => {
    expect(loadRestsOn(drawing('nothing of work'), run)).toBeNull()
  })

  it('is nothing on a drawing that says work', () => {
    expect(loadRestsOn(drawing('work'), LOAD)).toBeNull()
  })
})

describe('the paragraph that the three panels share', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  const said = (): Array<[string, string | null]> => [...host.querySelectorAll('p')].map((p) => [p.className, p.textContent])

  it('says the sentence once, in the class that its panel hands it', () => {
    const doc = drawing('nothing of work')
    act(() => root.render(<RestsOnUsual run={LOAD} className="note-of-the-panel" />))
    expect(said()).toEqual([['note-of-the-panel', loadRestsOn(doc, LOAD)]])
  })

  it('goes the moment the drawing says work, and comes back when it says nothing of it; the key of an older file changes neither', () => {
    const doc = drawing('nothing of work')
    act(() => root.render(<RestsOnUsual run={LOAD} className="note-of-the-panel" />))
    act(() => useDoc.getState().updateFactory({ picture: false }))
    expect(said()).toHaveLength(1)
    act(() => useDoc.getState().setDocument(madeToSayWork(doc)))
    expect(said()).toEqual([])
    act(() => useDoc.getState().updateFactory({ picture: true }))
    expect(said()).toEqual([])
    act(() => useDoc.getState().setDocument(quiet()))
    expect(said()).toHaveLength(1)
  })

  it('draws nothing for one piece of work', () => {
    drawing('nothing of work')
    act(() => root.render(<RestsOnUsual run={LEAD} className="note-of-the-panel" />))
    expect(host.innerHTML).toBe('')
  })
})
