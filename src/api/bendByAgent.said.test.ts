import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * What is read back of a bend that `bow` of `updateConnector` wrote: the outline says it on the line of the
 * band, behind the amount, and the list of what changed between two drawings says it set, changed and taken off.
 */

/** A tannery whose rinse water goes back to the pit: the band `rinse` closes the ring. */
function tannery(): ArchDocument {
  return applyOps(createDocument('Tannery'), [
    { op: 'setSankey', links: [{ from: 'Pit', to: 'Drum', value: 9 }, { from: 'Drum', to: 'Rack', value: 6 }] },
    { op: 'connect', from: 'Drum', to: 'Pit', value: 3, back: true, id: 'rinse' },
  ]).doc
}

const START = tannery()
const HIDES: ID = Object.values(START.edges).find((edge) => START.nodes[edge.target.nodeId].label === 'Drum')!.id
const bentBy = (doc: ArchDocument, bow: unknown, connector: ID = HIDES): ArchDocument => applyOps(doc, [{ op: 'updateConnector', connector, bow }]).doc
/** The note of a band among the notes of its connector in the outline. */
const noteOf = (doc: ArchDocument, connector: ID): string => new RegExp(`\\(${connector}, (band of [^)]*?)(?:, (?:curved|straight|orthogonal))?\\)`).exec(describeDocument(doc))?.[1] ?? 'no band'

describe('the outline of a band that updateConnector bent', () => {
  it('says no bend of a band that has none', () => {
    expect(noteOf(START, HIDES)).toBe('band of sk1, 9')
  })

  it('says the bend behind the amount, to a hundredth', () => {
    expect(noteOf(bentBy(START, 12.5), HIDES)).toBe('band of sk1, 9, bend 12.5')
    expect(noteOf(bentBy(START, 12.3456), HIDES)).toBe('band of sk1, 9, bend 12.35')
  })

  it('says a bend below nought with its sign', () => {
    expect(noteOf(bentBy(START, -40), HIDES)).toBe('band of sk1, 9, bend -40')
  })

  it('says the least bend as it is, never as nought', () => {
    expect(noteOf(bentBy(START, 0.01), HIDES)).toBe('band of sk1, 9, bend 0.01')
    expect(noteOf(bentBy(START, -0.014), HIDES)).toBe('band of sk1, 9, bend -0.01')
  })

  it('says the bend beside the words that the band goes back', () => {
    expect(noteOf(bentBy(START, 3, 'rinse'), 'rinse')).toBe('band of sk1 that goes back, 3, bend 3')
  })

  it('says the word of the file where the bend has no room and is drawn straight', () => {
    expect(noteOf(bentBy(START, 40_000), HIDES)).toBe('band of sk1, 9, bend 40000')
  })

  it('says no bend again after null took it off', () => {
    expect(noteOf(bentBy(bentBy(START, 12.5), null), HIDES)).toBe('band of sk1, 9')
  })
})

describe('the list of what changed, of a bend that updateConnector wrote', () => {
  const said = `band ${HIDES} (${START.edges[HIDES].source.nodeId} "Pit" to ${START.edges[HIDES].target.nodeId} "Drum")`

  it('says the bend that was set, the one that changed and the one that was taken off', () => {
    const [first, second] = [bentBy(START, 25), bentBy(bentBy(START, 25), -40)]
    expect(describeChanges(START, first)).toEqual([`set the bend of ${said} to 25`])
    expect(describeChanges(first, second)).toEqual([`changed the bend of ${said} from 25 to -40`])
    expect(describeChanges(second, bentBy(second, 0))).toEqual([`took the bend of -40 off ${said}`])
  })

  it('says nothing where the same bend was sent again', () => {
    expect(describeChanges(bentBy(START, 25), bentBy(bentBy(START, 25), 25))).toEqual([])
  })
})
