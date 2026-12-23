// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { factoryGraph, useRun } from '../../factory'
import { simulate } from '../../factory/engine'
import { factoryDoc, scenario } from '../../factory/engine/testkit'
import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useLoopsAlone } from '../../sim/loopsPlay'
import { docOf } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { RunChip } from './RunChip'
import { madeToSayNothing } from '../../model/testing/madeToSayNothing'

/**
 * The run chip as it is drawn from the stores, with the real words: what it says of a run on a drawing where
 * nothing says how work runs, and what it says while the flows of a drawing play with no run made.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
const initialRun = useRun.getState()

const headline = (): string | null => host.querySelector('[data-testid="run-chip-headline"]')?.textContent ?? null

/** A desk that hands a form to a clerk, who takes twenty minutes at $3 and files it. */
function desk(quiet: boolean): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'desk', label: 'Desk', role: 'source', by: 'system', every: 600, varies: 0 },
      { id: 'clerk', label: 'Clerk', by: 'person', workers: 1, takes: 1200, varies: 0, cost: 3 },
      { id: 'filed', label: 'Filed', by: 'system' },
    ],
    [
      { id: 'a', from: 'desk', to: 'clerk' },
      { id: 'b', from: 'clerk', to: 'filed' },
    ],
  )
  // The same shapes with nothing of a run stored on them: nothing in the drawing says how work runs.
  return quiet ? madeToSayNothing(doc) : doc
}

/** The drawing on the stage with the run of its one piece of work. */
function played(doc: ArchDocument): void {
  act(() => useDoc.getState().setDocument(doc))
  const run = simulate(factoryGraph(), scenario(), { part: 'lead' })
  act(() => useRun.setState({ run, status: 'ready', part: 'lead' }))
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  useRun.setState(initialRun, true)
  useLoopsAlone.setState({ playing: false, flows: false })
  useUI.setState({ shownNodeIds: null })
  act(() => root.render(<RunChip />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useLoopsAlone.setState({ playing: false, flows: false })
})

describe('the run chip after a run', () => {
  it('says the time and the cost on a drawing that says how work runs', () => {
    played(desk(false))
    expect(headline()).toBe('Done in 20 min, $3')
  })

  it('says how far the work got, and no time or cost, where nothing in the drawing says how work runs', () => {
    played(desk(true))
    expect(headline()).toBe('Work came to 3 of 3 shapes')
  })
})

describe('the run chip where the flows of a drawing would play with no run made', () => {
  /** A kiln and a shelf, two shapes that stay out of a run; the answer joins them with a connector that carries data. */
  function twoThatStayOut(): { join: () => string } {
    act(() => useDoc.getState().setDocument(docOf([{ id: 'kiln', concept: 'threat-process' }, { id: 'shelf', x: 240, concept: 'threat-data-store' }])))
    return {
      join: () => {
        let connector = ''
        act(() => void (connector = useDoc.getState().addEdge({ source: 'kiln', target: 'shelf' })!))
        return connector
      },
    }
  }

  it('has no headline where no shape takes part and a connector carries data, before a press of Play and after the dots have left, and says "Nothing to run yet" again once the connector is gone', () => {
    const shapes = twoThatStayOut()
    expect(headline()).toBe('Nothing to run yet')
    const connector = shapes.join()
    expect(headline()).toBeNull()
    act(() => useLoopsAlone.setState({ playing: true, flows: true }))
    act(() => useLoopsAlone.setState({ playing: false, flows: false }))
    expect(headline()).toBeNull()
    act(() => useDoc.getState().removeEdges([connector]))
    expect(headline()).toBe('Nothing to run yet')
  })

  it('says "Nothing to run yet" where the shapes at that connector are not among the shapes shown: no dot would travel', () => {
    twoThatStayOut().join()
    act(() => useUI.setState({ shownNodeIds: ['kiln'] }))
    expect(headline()).toBe('Nothing to run yet')
    act(() => useUI.setState({ shownNodeIds: null }))
    expect(headline()).toBeNull()
  })

  it('still says "Nothing to run yet" while only loops play: no dot travels along a connector', () => {
    act(() => useDoc.getState().setDocument(createDocument('Empty')))
    act(() => useLoopsAlone.setState({ playing: true, flows: false }))
    expect(headline()).toBe('Nothing to run yet')
  })
})
