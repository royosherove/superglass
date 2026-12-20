import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { serializeDocument } from '../model/validate'
import type { ArchDocument } from '../model/types'
import { openDocumentFromText } from '../persistence/documents'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { lineWithReviewer } from './engine/testcases'
import { factoryDoc } from './engine/testkit'
import { takeRunOff, useRun } from './runStore'

/**
 * The part of a run after a drawing in which nothing says how work runs (src/model/saysWork.ts): the store takes
 * the lead there, since no load is worked out unasked, and a view that keeps the part finds the load again when a
 * drawing that says work is opened. A person who chose the lead stays on it.
 */

const run = () => useRun.getState()

/** A drawing of shapes that store how they run: it says work. */
function working(): ArchDocument {
  const spec = lineWithReviewer()
  return factoryDoc(spec.shapes, spec.connectors)
}

/** A drawing with no shape: nothing in it says how work runs. */
const empty = (): ArchDocument => createDocument('Nothing yet')

/** The store as it starts, in AI factory, with no view's wish: the load, which nobody chose. */
function start(): void {
  takeRunOff()
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false })
  useRun.setState({ part: 'load', leadUnasked: false })
  run().wantPart('keep')
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  takeRunOff()
  useUI.setState({ appMode: 'basic' })
  vi.useRealTimers()
})

describe('the part after a drawing in which nothing says how work runs', () => {
  it('is the lead on that drawing and the load again on a drawing that says work, in a view that keeps the part', () => {
    start()
    useDoc.getState().setDocument(empty())
    expect(run().part).toBe('lead')
    useDoc.getState().setDocument(working())
    expect(run().part).toBe('load')
  })

  it('is the load again when a file that says work is opened', () => {
    start()
    useDoc.getState().setDocument(empty())
    expect(run().part).toBe('lead')
    openDocumentFromText(serializeDocument(working()))
    expect(Object.keys(useDoc.getState().doc.nodes).length).toBeGreaterThan(0)
    expect(run().part).toBe('load')
  })

  it('goes from drawing to drawing as each says: the lead, the load, the lead, the load', () => {
    start()
    const parts: string[] = []
    for (const doc of [empty(), working(), empty(), working()]) {
      useDoc.getState().setDocument(doc)
      parts.push(run().part)
    }
    expect(parts).toEqual(['lead', 'load', 'lead', 'load'])
  })

  it('stays the lead that a person chose, whatever is opened after', () => {
    start()
    useDoc.getState().setDocument(working())
    run().setPart('lead')
    useDoc.getState().setDocument(empty())
    useDoc.getState().setDocument(working())
    expect(run().part).toBe('lead')
  })

  it('stays the lead that a person chose on the drawing in which nothing says how work runs', () => {
    start()
    useDoc.getState().setDocument(empty())
    run().setPart('lead')
    useDoc.getState().setDocument(working())
    expect(run().part).toBe('lead')
  })

  it('stays the lead of a view that plays the lead, and of the view that keeps the part after it', () => {
    start()
    useDoc.getState().setDocument(empty())
    run().wantPart('lead')
    run().wantPart('keep')
    useDoc.getState().setDocument(working())
    expect(run().part).toBe('lead')
  })

  it('is carried by the state of the store: a store put back as it stood on such a drawing finds the load again, row after row', () => {
    start()
    useDoc.getState().setDocument(empty())
    const stood = run()
    expect(stood.part).toBe('lead')
    for (let row = 0; row < 3; row++) {
      useRun.setState(stood, true)
      useDoc.getState().setDocument(working())
      expect(run().part, `row ${row}`).toBe('load')
      useDoc.getState().setDocument(empty())
    }
  })
})
