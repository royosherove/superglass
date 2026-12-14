import { describe, expect, it } from 'vitest'
import { AWS_CONCEPTS, CONCEPTS, createNode } from '../../model/defaults'
import { conceptSentence, kindSentence } from '../../model/shapeWords'
import { selectionHint } from '../inspector/summary'

/*
 * The side panel's sentence and the card's are one place now (src/model/shapeWords.ts). The panel must say of
 * every concept exactly what it said before: the rule it had is written out here once more as the measure.
 */

function asThePanelSaidIt(hint: string): string {
  const folded = hint.replace(/\s+/g, ' ').trim()
  if (folded === '') return ''
  return /[.!?…]$/.test(folded) ? folded : `${folded}.`
}

const EVERY_CONCEPT = [...CONCEPTS, ...AWS_CONCEPTS]
const shapeOf = (concept: string) => createNode({ id: 'shape', layerId: 'l', concept })

describe('the side panel’s sentence and the card’s', () => {
  it('the panel says of every concept of the catalogue what it said before the card came', () => {
    expect(EVERY_CONCEPT.length).toBeGreaterThan(400)
    for (const concept of EVERY_CONCEPT) expect(selectionHint([shapeOf(concept.id)], []), concept.id).toBe(asThePanelSaidIt(concept.hint))
  })

  it('the card says the panel’s sentence wherever the panel has one', () => {
    for (const concept of EVERY_CONCEPT) {
      const shape = shapeOf(concept.id)
      const inPanel = selectionHint([shape], [])

      expect(inPanel, concept.id).toBe(conceptSentence(shape))
      if (inPanel !== '') expect(kindSentence(shape), concept.id).toBe(inPanel)
    }
  })

  it('a plain outline has a sentence about its outline and none in the panel', () => {
    const box = createNode({ id: 'shape', layerId: 'l', kind: 'box' })

    expect(selectionHint([box], [])).toBe('')
    expect(kindSentence(box)).toBe('A sharp-cornered block.')
  })
})
