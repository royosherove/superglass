import { afterEach, describe, expect, it } from 'vitest'
import { conceptById, createDocument, createNode, layCopiedConcepts } from '../model/defaults'
import type { ConceptSpec } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { copiedShapeId } from '../packs/id'
import { packsHere } from '../packs/shapesHere'
import { importsOf, sourcesOf } from '../testing/imports'
import { applyOps } from './ops'
import { withPackShapesLaid } from './packsForBatch'

/** The folder of the workspace that the rows name and ask for. */
const YARD = '/srv/yard'

/**
 * A batch run with the shapes of installed packs laid, in a process that was never handed a look at a folder of
 * packs (a page, a file alone, a row that lays by hand): this file names no workspace.
 */

const SPADE = copiedShapeId('allotment', 'spade')!
const HOE = copiedShapeId('allotment', 'hoe')!

function holding(concept: string): ArchDocument {
  const doc = createDocument()
  const node: NodeItem = { ...createNode({ layerId: doc.layers[0].id }), concept }
  return { ...doc, nodes: { [node.id]: node } }
}

afterEach(() => void layCopiedConcepts([]))

describe('a batch in a process that was handed no look at packs', () => {
  it('runs with nothing laid, for an id that an operation names and for one that the drawing holds', () => {
    expect(packsHere()).toEqual({ look: 'none' })
    expect(withPackShapesLaid(YARD, holding(HOE), [{ op: 'addShape', concept: SPADE }], () => [conceptById(SPADE), conceptById(HOE)])).toEqual([undefined, undefined])
  })

  it('leaves a shape that was laid by hand standing during the run and after it, the very object, and a batch places it as before', () => {
    const byHand: ConceptSpec = { ...conceptById('agent')!, id: SPADE, name: 'Spade by hand' }
    layCopiedConcepts([byHand])
    const ops = [{ op: 'addShape', concept: SPADE }]
    const doc = createDocument()
    const through = withPackShapesLaid(YARD, doc, ops, () => {
      expect(conceptById(SPADE)).toBe(byHand)
      return applyOps(doc, ops)
    })
    expect(Object.values(through.doc.nodes).map((node) => node.concept)).toEqual([SPADE])
    expect(conceptById(SPADE)).toBe(byHand)
  })
})

describe('what loads the batch that runs with the shapes of packs laid', () => {
  it('is the operations and the reader of a concept, and no file of the server, the command line or the tools', () => {
    const loads = (file: string): boolean => importsOf(file).some(({ from }) => /(^|\/)packsForBatch$/.test(from))
    expect(['src', 'server', 'cli', 'mcp'].flatMap((folder) => sourcesOf(folder)).filter(loads).sort()).toEqual(['src/api/conceptNamed.ts', 'src/api/ops.ts'])
  })
})
