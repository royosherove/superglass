import { describe, expect, it } from 'vitest'
import { CONCEPT_GROUPS, createNode, layCopiedConcepts } from './defaults'
import type { ConceptSpec } from './defaults'

/**
 * The road of a shape of a copied pack onto a drawing: by its concept alone it stands as its outline, and where
 * a pick or an operation hands the picture of the pack with it, it stands as that picture. Held with a made-up
 * concept of a made-up pack.
 */
const LEDGER: ConceptSpec = {
  id: 'x-saddlery.stitch-ledger',
  name: 'Stitch ledger',
  group: CONCEPT_GROUPS[0],
  kind: 'note',
  label: 'awl 3',
  hint: 'The stitches of one saddle, a row each',
  style: { font: 'mono', prompt: '%', inks: 'shell' },
}
const HIDE = '<svg viewBox="0 0 100 60" data-height="10"><rect x="4" y="4" width="92" height="52" fill="#b5651d" data-role="body"/></svg>'
const LAYER = 'bench'
const WORDS = ['font', 'prompt', 'inks'] as const

/** Runs with the made-up concept laid as a copied pack's, and takes it back. */
function withLedger<T>(run: () => T): T {
  layCopiedConcepts([LEDGER])
  try {
    return run()
  } finally {
    layCopiedConcepts([])
  }
}

describe('the sentence of a pack about a shape with its own picture (ownPictureSays of ../packs/shape) is true only while this row is green', () => {
  it('a shape of a copied pack placed by its concept alone is its outline and says the font, the prompt and the inks of its file; placed with the picture of the pack it is artwork and says none of the three', () => {
    withLedger(() => {
      const outline = createNode({ layerId: LAYER, concept: LEDGER.id })
      expect(outline).toMatchObject({ kind: 'note', style: { font: 'mono', prompt: '%', inks: 'shell' } })
      const pictured = createNode({ layerId: LAYER, concept: LEDGER.id, artSvg: HIDE })
      expect(pictured).toMatchObject({ kind: 'art', artSvg: HIDE })
      expect(WORDS.filter((word) => word in pictured.style)).toEqual([])
    })
  })
})
