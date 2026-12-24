import { describe, expect, it } from 'vitest'
import { decisionsOf, tagOf } from '../model/decisions'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * What an agent reads of the decisions of a drawing, against the list that the window of every decision shows:
 * the records of `decisionsOf` in their order, all of them until a person types into its search
 * (src/ui/decisions/DecisionsDialog.tsx). The outline says each by its tag, its state and what was decided, and
 * the file holds each record whole.
 */

/** Four decisions: about one shape, about the whole drawing, one that another replaced, and one about a shape that is no longer in the drawing. */
const BAKERY: ArchDocument = applyOps(createDocument('Bakery'), [
  { op: 'addShape', id: 'oven', label: 'Oven' },
  { op: 'addShape', id: 'rack', label: 'Cooling rack' },
  { op: 'setDecision', title: 'The oven bakes one tray at a time', why: 'Two trays brown unevenly.', considered: ['A second oven'], follows: 'Trays wait before the oven.', by: 'The bakers', on: '2026-11-03', shapes: ['Oven'] },
  { op: 'setDecision', title: 'Nothing is sold a day old', state: 'proposed' },
  { op: 'setDecision', title: 'Bread is sold from the counter alone' },
  { op: 'setDecision', title: 'Bread cools for an hour', shapes: ['Cooling rack'] },
  { op: 'setDecision', decision: 'D3', state: 'replaced', replacedBy: 'D2' },
  { op: 'removeShape', shape: 'rack' },
]).doc

describe('the decisions of a drawing, as an agent reads them', () => {
  const listed = decisionsOf(BAKERY)
  const lines = describeDocument(BAKERY).split('\n')
  const first = lines.findIndex((line) => line.startsWith('Decisions (')) + 1
  const said = lines.slice(first, first + listed.length)

  it('the outline says every decision of the list by its tag, its state and what was decided, in the order of the list', () => {
    const starts = listed.map((record) => {
      const by = listed.find((other) => other.id === record.replacedBy)
      return `  ${tagOf(record)} ${record.state}${by ? ` by ${tagOf(by)}` : ''} "${record.title}", about `
    })
    expect(listed.map((record) => record.state)).toEqual(['decided', 'proposed', 'replaced', 'decided'])
    expect(said.map((line, at) => line.slice(0, starts[at].length))).toEqual(starts)
  })

  it('the outline says what each is about: a shape, the whole drawing, and a shape that is no longer in the drawing', () => {
    expect(said.map((line) => line.split('", about ')[1])).toEqual(['oven "Oven"', 'the whole drawing', 'the whole drawing', 'rack "Cooling rack" (a shape that is no longer in the drawing)'])
  })

  it('the file holds each record of the list whole: why, what was considered, what follows, who decided and the day too', () => {
    const kept = (JSON.parse(serializeDocument(BAKERY)) as { decisions: { records: Array<Record<string, unknown>> } }).decisions.records
    expect(kept).toEqual(JSON.parse(JSON.stringify(listed)))
    expect(Object.keys(kept[0])).toEqual(expect.arrayContaining(['title', 'state', 'why', 'considered', 'follows', 'by', 'on', 'about']))
  })
})
