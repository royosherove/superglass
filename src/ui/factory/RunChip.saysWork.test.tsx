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
import { useDoc } from '../../store/docStore'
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

describe('the run chip while the flows of a drawing play with no run made', () => {
  it('has no headline where no shape takes part, and says "Nothing to run yet" again when they end', () => {
    act(() => useDoc.getState().setDocument(createDocument('Empty')))
    expect(headline()).toBe('Nothing to run yet')
    act(() => useLoopsAlone.setState({ playing: true, flows: true }))
    expect(headline()).toBeNull()
    act(() => useLoopsAlone.setState({ playing: false, flows: false }))
    expect(headline()).toBe('Nothing to run yet')
  })

  it('still says "Nothing to run yet" while only loops play: no dot travels along a connector', () => {
    act(() => useDoc.getState().setDocument(createDocument('Empty')))
    act(() => useLoopsAlone.setState({ playing: true, flows: false }))
    expect(headline()).toBe('Nothing to run yet')
  })
})
