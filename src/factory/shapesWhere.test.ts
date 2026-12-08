import { describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import type { ShapeFilter } from '../model/shapeFilter'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import { gapsDoc } from './advice/testkit'
import { readFactory } from './engine'
import { shapesApartWhere, shapesWhere } from './shapesWhere'

/*
 * The shapes of a whole document that a filter names (shapesWhere.ts). What a filter matches in one diagram is
 * the model's to hold (src/model/shapeFilter.test.ts).
 */

function sample(id: string): ArchDocument {
  const doc = loadSample(id)
  if (!doc) throw new Error(`There is no sample "${id}".`)
  return doc
}

const named = (doc: ArchDocument, filter: ShapeFilter): string[] => shapesWhere(doc, readFactory(doc), filter).map((station) => station.label)

describe('the shapes of a document that a filter names', () => {
  it('are those the filter names, in the order the drawing is read', () => {
    expect(named(gapsDoc(), { concept: ['production', 'chat-message'] })).toEqual(['Chat message', 'Production'])
  })

  it('are, for who does the work, the seven shapes of the reference drawing that an agent works', () => {
    expect(named(sample('agent-platform-2027'), { does: ['agent'] })).toEqual(['Classify documents', 'Explain exceptions', 'Lead agent', 'Swarm', 'Mail agent', 'Post to conversation', 'Ask a person'])
  })

  it('are five of them once the steps of an agent are left out, as the shipped example writes "an agent"', () => {
    expect(named(sample('agent-platform-2027'), { does: ['agent'], not: { family: ['Agent processes'] } })).toEqual(['Classify documents', 'Explain exceptions', 'Lead agent', 'Swarm', 'Mail agent'])
  })

  it('leave out a shape that takes no part in a run, though the filter names it', () => {
    const doc = applyOps(gapsDoc(), [{ op: 'addShape', label: 'Production data', concept: 'shared-filesystem' }]).doc
    expect(named(doc, { label: 'production*' })).toEqual(['Production'])
  })

  it('are told apart from the shapes the filter names that take no part in a run', () => {
    const doc = applyOps(gapsDoc(), [{ op: 'addShape', label: 'Production data', concept: 'shared-filesystem' }]).doc
    expect(shapesApartWhere(doc, readFactory(doc), { label: 'production*' }).map((station) => station.label)).toEqual(['Production data'])
  })

  it('are of every diagram of the document, the main diagram first', () => {
    const doc = sample('ai-software-factory')
    const diagrams = shapesWhere(doc, readFactory(doc), { concept: ['production'] }).map((station) => station.diagram === null)
    expect(diagrams).toEqual([true, false])
  })

  it('are none where the filter names a layer that no diagram has: a name that is not there matches nothing', () => {
    expect(named(gapsDoc(), { layer: ['No such layer'] })).toEqual([])
  })
})
