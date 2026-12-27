// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { NAME } from '../../name.mjs'
import type { ArchDocument } from '../../model/types'

/** Whether the door of the packs hands the model the table of rows and the list of resource types of AWS. */
const handed = vi.hoisted(() => ({ pack: true }))

// The model reads the pack of AWS through the door of the packs: here a row takes the table and the list away,
// and everything else of the packs is as it is.
vi.mock('../../packs/shipped', async (original) => {
  const real = await original<typeof import('../../packs/shipped')>()
  return {
    ...real,
    shippedTable: (folder: string) => (folder === 'aws' && !handed.pack ? undefined : real.shippedTable(folder)),
    shippedResourceTypes: (folder: string) => (folder === 'aws' && !handed.pack ? undefined : real.shippedResourceTypes(folder)),
  }
})

/** The page's stores, the model and the two watches as they load in a copy with the pack of AWS or without it: each time anew, so that no watch of a row before stands. */
async function loaded(pack: boolean) {
  handed.pack = pack
  vi.resetModules()
  return {
    ...(await import('../../model/defaults')),
    ...(await import('../../model/diagrams')),
    ...(await import('../../store/docStore')),
    ...(await import('../../commands/defs/testkit')),
    ...(await import('./copiedShapes')),
    ...(await import('./awsAwayWatch')),
  }
}

type Loaded = Awaited<ReturnType<typeof loaded>>

/** Ids of the two forms that no table and no list ever held. */
const LOOM = 'aws-made-loom'
const HEDDLE = 'Mill::Loom::Heddle'

const SEVERAL = (shapes: number): string =>
  `${shapes} shapes of this drawing come from the pack AWS services, which is not in this copy of ${NAME.display}: they keep their names and run as plain shapes.`
const ONE = `1 shape of this drawing comes from the pack AWS services, which is not in this copy of ${NAME.display}: it keeps its name and runs as a plain shape.`

/** A drawing with one shape for each concept, on its ground layer. */
function drawingOf({ createDocument, createNode }: Loaded, ...concepts: string[]): ArchDocument {
  const doc = createDocument('Made mill')
  concepts.forEach((concept, index) => {
    doc.nodes[`n_${index}`] = { ...createNode({ id: `n_${index}`, kind: 'roundedBox', label: `Shape ${index}`, layerId: doc.groundLayerId }), concept }
  })
  return doc
}

describe('the watch of the shapes of the pack of AWS in a copy without that pack', () => {
  it('says the sentence once for the drawing that is open when it starts', async () => {
    const page = await loaded(false)
    page.useDoc.getState().setDocument(drawingOf(page, LOOM, 'agent', HEDDLE))
    expect(page.toasts()).toEqual([])
    page.watchAwsShapesAway()
    expect(page.toasts()).toEqual([SEVERAL(2)])
    page.watchAwsShapesAway()
    expect(page.toasts()).toEqual([SEVERAL(2)])
  })

  it('says it when a drawing comes to the stage, and once for a drawing that is opened twice', async () => {
    const page = await loaded(false)
    page.watchAwsShapesAway()
    expect(page.toasts()).toEqual([])
    const first = drawingOf(page, LOOM, HEDDLE, 'agent')
    page.useDoc.getState().setDocument(first)
    expect(page.toasts()).toEqual([SEVERAL(2)])
    page.useDoc.getState().setDocument(drawingOf(page, LOOM))
    expect(page.toasts()).toEqual([SEVERAL(2), ONE])
    page.useDoc.getState().setDocument(first)
    expect(page.toasts()).toEqual([SEVERAL(2), ONE])
  })

  it('says nothing of a drawing that holds no such shape', async () => {
    const page = await loaded(false)
    page.useDoc.getState().setDocument(drawingOf(page, 'agent', 'bedrock', 'codepipeline', 'sagemaker-endpoint'))
    page.watchAwsShapesAway()
    page.useDoc.getState().setDocument(page.createDocument())
    expect(page.toasts()).toEqual([])
  })

  it('counts a shape of a diagram inside a shape', async () => {
    const page = await loaded(false)
    page.watchAwsShapesAway()
    const doc = drawingOf(page, 'agent')
    doc.diagrams = { g_inner: { ...page.newSubDiagram('Inner', 'g_inner'), nodes: drawingOf(page, LOOM).nodes } }
    page.useDoc.getState().setDocument(doc)
    expect(page.toasts()).toEqual([ONE])
  })

  it('says both sentences, each once, of a drawing that also holds shapes of a copied pack that is away', async () => {
    const page = await loaded(false)
    page.watchAwsShapesAway()
    await page.layCopiedShapes({ folder: '/srv/packs', packs: [], left: [], unread: null })
    page.useDoc.getState().setDocument(drawingOf(page, LOOM, 'x-hello.router'))
    expect(page.toasts()).toHaveLength(2)
    expect(page.toasts()).toContain(ONE)
    expect(page.toasts().find((said) => said !== ONE)).toContain('the copied pack "hello"')
  })

  it('with the pack in place says nothing and hears no drawing', async () => {
    const page = await loaded(true)
    const hears = vi.spyOn(page.useDoc, 'subscribe')
    page.useDoc.getState().setDocument(drawingOf(page, LOOM, HEDDLE, 'aws-lambda', 'AWS::S3::Bucket'))
    page.watchAwsShapesAway()
    page.useDoc.getState().setDocument(drawingOf(page, LOOM, 'aws-lambda'))
    expect(page.toasts()).toEqual([])
    expect(hears).not.toHaveBeenCalled()
  })
})
