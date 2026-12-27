import { describe, expect, it, vi } from 'vitest'
import { NAME } from '../name.mjs'
import type { ArchDocument } from './types'

/** Whether the door of the packs hands the model the table of rows and the list of resource types of AWS. */
const handed = vi.hoisted(() => ({ pack: true }))

// The model reads the pack of AWS through the door of the packs: here a row takes the table and the list away,
// and everything else of the packs is as it is.
vi.mock('../packs/shipped', async (original) => {
  const real = await original<typeof import('../packs/shipped')>()
  return {
    ...real,
    shippedTable: (folder: string) => (folder === 'aws' && !handed.pack ? undefined : real.shippedTable(folder)),
    shippedResourceTypes: (folder: string) => (folder === 'aws' && !handed.pack ? undefined : real.shippedResourceTypes(folder)),
  }
})

/** The model and the words as they load in a copy with the pack of AWS or without it. */
async function loaded(pack: boolean) {
  handed.pack = pack
  vi.resetModules()
  return { ...(await import('./defaults')), ...(await import('./diagrams')), ...(await import('./awsPackAwaySays')) }
}

type Loaded = Awaited<ReturnType<typeof loaded>>

/** Ids of the two forms that no table and no list ever held. */
const LOOM = 'aws-made-loom'
const HEDDLE = 'Mill::Loom::Heddle'

/** A drawing with one shape for each concept, on its ground layer. */
function drawingOf({ createDocument, createNode }: Loaded, ...concepts: string[]): ArchDocument {
  const doc = createDocument('Made mill')
  concepts.forEach((concept, index) => {
    doc.nodes[`n_${index}`] = { ...createNode({ id: `n_${index}`, kind: 'roundedBox', label: `Shape ${index}`, layerId: doc.groundLayerId }), concept }
  })
  return doc
}

describe('what is said of the shapes of the pack of AWS in a copy without that pack', () => {
  it('says one shape and several to the letter, the count alone and the name of the product as it is today', async () => {
    const { awsPackAwaySays } = await loaded(false)
    expect(awsPackAwaySays(1)).toBe(`1 shape of this drawing comes from the pack AWS services, which is not in this copy of ${NAME.display}: it keeps its name and runs as a plain shape.`)
    expect(awsPackAwaySays(2)).toBe(`2 shapes of this drawing come from the pack AWS services, which is not in this copy of ${NAME.display}: they keep their names and run as plain shapes.`)
    expect(awsPackAwaySays(20000)).toBe(`20,000 shapes of this drawing come from the pack AWS services, which is not in this copy of ${NAME.display}: they keep their names and run as plain shapes.`)
  })

  it('says nothing of no shape', async () => {
    const { awsPackAwaySays } = await loaded(false)
    expect(awsPackAwaySays(0)).toBeNull()
  })

  it('counts the shapes whose id is of either form and no other shape', async () => {
    const model = await loaded(false)
    expect(model.awsShapesAway(drawingOf(model, LOOM, 'agent', HEDDLE, 'aws-made-yard'))).toBe(3)
    expect(model.awsShapesAway(drawingOf(model, 'agent', 'bedrock', 'codepipeline', 'sagemaker-endpoint'))).toBe(0)
    expect(model.awsShapesAway(model.createDocument())).toBe(0)
  })

  it('counts the shapes of every diagram of the drawing: the open one, one inside a shape and the one underneath', async () => {
    const model = await loaded(false)
    const doc = drawingOf(model, LOOM, 'agent')
    const closed = { ...model.newSubDiagram('Closed', 'g_closed'), nodes: drawingOf(model, HEDDLE, LOOM, 'agent').nodes }
    doc.diagrams = { g_closed: closed, g_open: model.newSubDiagram('Open', 'g_open') }
    expect(model.awsShapesAway(doc)).toBe(3)

    // The same drawing with the diagram inside its second shape open: the root lies underneath, on the trail.
    const inside: ArchDocument = { ...doc, nodes: drawingOf(model, 'aws-made-yard').nodes, edges: {}, openDiagramId: 'g_open', trail: [{ ...model.contentOf(doc), diagramId: null, viaNodeId: 'n_1' }] }
    expect(model.awsShapesAway(inside)).toBe(4)
  })

  it('counts nothing where the pack is in place, of made-up ids and of the ids of the pack', async () => {
    const model = await loaded(true)
    expect(model.awsShapesAway(drawingOf(model, LOOM, HEDDLE, 'aws-lambda', 'AWS::S3::Bucket', 'agent'))).toBe(0)
  })
})
