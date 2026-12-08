import { describe, expect, it } from 'vitest'
import { drawing, wire } from '../../model/testing/drawing'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { hasMap } from './hasMap'
import { idOf, onTheStageOfAiFactory } from './testing/stage'

/* Which shape has a map of its neighbours: the one answer the map and the card under a wait's card both read. */

const s = () => useDoc.getState()

onTheStageOfAiFactory()

describe('a shape that has a map of its neighbours', () => {
  it('is one that a connector joins to another shape, at either end', () => {
    const doc = drawing(['a', 'b', 'alone'], [wire('ab', 'a', 'b')])

    expect([hasMap(doc, 'a'), hasMap(doc, 'b')]).toEqual([true, true])
  })

  it('is not one that no connector joins to another shape: a connector to itself is none', () => {
    const doc = drawing(['a', 'alone'], [wire('round', 'a', 'a')])

    expect([hasMap(doc, 'a'), hasMap(doc, 'alone'), hasMap(doc, 'gone')]).toEqual([false, false, false])
  })

  it('is one that the doorway of the open diagram leads to, though no connector of that diagram comes in at it', () => {
    s().setDocument(loadSample('ai-software-factory')!)
    s().enterDiagram(idOf('CI pipeline'))
    const { doc } = s()
    const into = idOf('PR event')
    const leaving = Object.fromEntries(Object.entries(doc.edges).filter(([, edge]) => edge.source.nodeId !== into && edge.target.nodeId !== into))

    expect(hasMap({ ...doc, edges: leaving }, into)).toBe(true)
  })
})
