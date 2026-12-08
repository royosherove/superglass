import { describe, expect, it } from 'vitest'
import { addDecision, decisionsOf, tagOf } from '../../model/decisions'
import { about, drawing, fields } from '../../model/decisions.testkit'
import { narrowed } from './search'

function recorded() {
  const doc = structuredClone(drawing())
  addDecision(doc, 'k1', fields('One gateway', { why: 'Keys and limits in one place', about: [about(doc, { node: 'a' })] }))
  addDecision(doc, 'k2', fields('Review stays with a person', { state: 'proposed', considered: [{ what: 'An evaluator agent' }], about: [about(doc, { node: 'c' })], by: 'Dana' }))
  addDecision(doc, 'k3', fields('Nightly builds', { follows: 'One release a day' }))
  return doc
}
const found = (typed: string): string[] => {
  const doc = recorded()
  return narrowed(doc, decisionsOf(doc), typed).map(tagOf)
}

describe('the search of the list of decisions', () => {
  it('with nothing typed every record is there', () => {
    expect(found('  ')).toEqual(['D1', 'D2', 'D3'])
  })

  it('narrows by a word of any part, whatever its case: the why, a thing considered, what follows, the shape, who, the state, the tag', () => {
    expect(found('LIMITS')).toEqual(['D1'])
    expect(found('evaluator')).toEqual(['D2'])
    expect(found('release')).toEqual(['D3'])
    expect(found('gateway')).toEqual(['D1'])
    expect(found('dana')).toEqual(['D2'])
    expect(found('proposed')).toEqual(['D2'])
    expect(found('d3')).toEqual(['D3'])
  })

  it('every word typed must be in the record', () => {
    expect(found('review dana')).toEqual(['D2'])
    expect(found('review keys')).toEqual([])
  })
})
