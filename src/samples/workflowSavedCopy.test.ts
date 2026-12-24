import { describe, expect, it } from 'vitest'
import type { ArchDocument, CameraPose } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { workflowInLayers } from './workflow'

/** The camera of “Overview” that the example had before the one it has now: a copy that was saved then holds it. */
const EARLIER: CameraPose = { position: [1982, 2629, 3494], target: [300, 0, 580], projection: 'perspective', zoom: 1 }

describe('a copy of the delivery workflow in layers that was saved with an earlier camera of “Overview”', () => {
  it('opens as it was saved: no warning, no repair, and its pose to the number', () => {
    const drawing = workflowInLayers()
    const saved: ArchDocument = { ...drawing, views: drawing.views.map((view) => (view.name === 'Overview' ? { ...view, pose: EARLIER } : view)) }
    const parsed = parseDocument(serializeDocument(saved))
    expect(parsed.warnings).toEqual([])
    expect(parsed.repairs).toBe(0)
    expect(parsed.doc.views.find((view) => view.name === 'Overview')?.pose).toEqual(EARLIER)
    expect(parsed.doc).toEqual(saved)
  })
})
