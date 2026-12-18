import { describe, expect, it } from 'vitest'
import { settledInto } from '../geometry/testing/sankeys'
import { reversedEdge } from '../model/reverse'
import { asPlainConnector } from '../model/sankey'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument, ID } from '../model/types'
import { describeChanges } from './diff'

/* What the list of changes says of the bend of a band of a Sankey: set, changed, taken off; nothing where it stays. */

const RENT = 'e-Budget-Rent'
const RENT_SAID = 'band e-Budget-Rent (Budget "Budget" to Rent "Rent")'

/** The drawing with this bend said by one of its bands, or with none where none is given. */
function bentBy(doc: ArchDocument, id: ID, bow?: number): ArchDocument {
  const { bow: _bow, ...straight } = doc.edges[id]
  return { ...doc, edges: { ...doc.edges, [id]: bow === undefined ? straight : { ...straight, bow } } }
}

describe('the list of changes of the bend of a band', () => {
  const straight = settledInto(budget())

  it('says a bend that was set, one that changed with what it was, and one that was taken off with what it was', () => {
    expect(describeChanges(straight, bentBy(straight, RENT, 40))).toEqual([`set the bend of ${RENT_SAID} to 40`])
    expect(describeChanges(bentBy(straight, RENT, 25), bentBy(straight, RENT, -40))).toEqual([`changed the bend of ${RENT_SAID} from 25 to -40`])
    expect(describeChanges(bentBy(straight, RENT, 25), straight)).toEqual([`took the bend of 25 off ${RENT_SAID}`])
  })

  it('says a bend to a hundredth', () => {
    expect(describeChanges(straight, bentBy(straight, RENT, 12.3456))).toEqual([`set the bend of ${RENT_SAID} to 12.35`])
  })

  it('says nothing of a bend that stays: beside another change of the band, and on a band that was turned round', () => {
    const bent = bentBy(straight, RENT, 40)
    expect(describeChanges(bent, bent)).toEqual([])
    const labelled = { ...bent, edges: { ...bent.edges, [RENT]: { ...bent.edges[RENT], label: 'monthly' } } }
    expect(describeChanges(bent, labelled).join('\n')).not.toContain('bend')
    const turned = { ...bent, edges: { ...bent.edges, [RENT]: { ...bent.edges[RENT], ...reversedEdge(bent.edges[RENT]) } } }
    expect(turned.edges[RENT].bow).toBe(40)
    expect(describeChanges(bent, turned).join('\n')).not.toContain('bend')
  })

  it('counts the bends of many bands in one line', () => {
    const all = Object.keys(straight.edges).reduce((doc, id) => bentBy(doc, id, 10), straight)
    expect(describeChanges(straight, all)).toEqual(['changed the bends of 8 bands'])
  })

  it('a band that is made a plain connector is told as that alone: its bend goes with it', () => {
    const bent = bentBy(straight, RENT, 40)
    const plain = { ...bent, edges: { ...bent.edges, [RENT]: asPlainConnector(bent.edges[RENT]) } }
    expect('bow' in plain.edges[RENT]).toBe(false)
    expect(describeChanges(bent, plain).join('\n')).not.toContain('bend')
  })
})
