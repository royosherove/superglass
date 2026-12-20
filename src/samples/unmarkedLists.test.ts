import { describe, expect, it } from 'vitest'
import { adviseFactory } from '../factory/advice'
import { readFactory } from '../factory/engine/graph'
import { notMeantToRun } from '../model/notMeantToRun'
import type { ArchDocument } from '../model/types'
import { loadSample } from './index'

/*
 * The examples that are drawn with agents, coding tools and tests say how work runs by those shapes, so Build
 * lists its findings for them unasked. Each is drawn so that Build has nothing to say of it: where its work
 * starts, the way back of work that failed, and each end that the drawing means.
 */

const DRAWN_WITH_AGENTS = ['five-loops', 'inner-loop', 'failed-run', 'review-by-risk', 'from-production', 'abstract-one-station', 'abstract-factory'] as const

/** What Build says of the drawing, a sentence for each row of its list. */
function said(doc: ArchDocument): string[] {
  return adviseFactory(doc, readFactory(doc)).map((row) => `${row.code}: ${row.say}`)
}

describe('an example drawn with agents says how its work runs', () => {
  it.each(DRAWN_WITH_AGENTS)('the example %s is not quiet, and Build lists nothing for it', (id) => {
    const doc = loadSample(id) as ArchDocument
    expect(notMeantToRun(doc)).toBe(false)
    expect(said(doc)).toEqual([])
  })
})
