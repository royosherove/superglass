import { describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { factoryReport } from '../api/factory'
import { loadSample } from '../samples'
import { createDocument, createNode } from './defaults'
import { resolveNodeFactory } from './factory'
import type { NodeItem } from './types'

// A copy of the app that does not hold the pack of AWS, in every row of this file: what the shapes of that pack do in a run there.
vi.mock('../packs/shipped', async (original) => (await import('../packs/testing/withoutAws')).withoutAws(await original()))

/** What a shape does in a run, alone in a drawing. */
function runs(more: Partial<NodeItem>) {
  const doc = createDocument('Made mill')
  const node: NodeItem = { ...createNode({ id: 'n_loom', kind: 'box', label: 'Loom', layerId: doc.groundLayerId }), ...more }
  doc.nodes[node.id] = node
  return resolveNodeFactory(doc, node)
}

describe('a shape of the pack of AWS in a run, in a copy without that pack', () => {
  it.each(['aws-lambda', 'aws-made-loom', 'AWS::S3::Bucket'])('runs as a plain shape while it is drawn as a picture: %s', (concept) => {
    expect(runs({ kind: 'art', art: `tiles/${concept}`, concept })).toEqual(runs({ kind: 'box' }))
    expect(runs({ kind: 'art', art: `tiles/${concept}`, concept }).role).toBe('work')
  })

  it('takes no part where it is a zone, and neither does a picture that names no concept or one of nobody', () => {
    expect(runs({ kind: 'zone', concept: 'aws-account' }).role).toBe('none')
    expect(runs({ kind: 'art', art: 'tiles/aws-lambda' }).role).toBe('none')
    expect(runs({ kind: 'art', art: 'tiles/no-such-shape', concept: 'no-such-shape' }).role).toBe('none')
  })

  it('leaves every shape of the example "From recordings to tables" in the run', () => {
    const doc = loadSample('recordings-to-tables')!
    const pictures = Object.values(doc.nodes).filter((node) => node.kind === 'art' && node.concept?.startsWith('aws-'))
    expect(pictures.length).toBeGreaterThan(0)
    const apart = factoryReport(doc).apart.map((shape) => shape.id)
    expect(pictures.filter((node) => apart.includes(node.id)).map((node) => node.label)).toEqual([])
  })

  it('keeps that part when it is moved', () => {
    const doc = loadSample('recordings-to-tables')!
    const [bucket] = Object.values(doc.nodes).filter((node) => node.concept === 'aws-simple-storage-service')
    const moved = applyOps(doc, [{ op: 'updateShape', shape: bucket.id, position: { x: 0, z: 900 } }]).doc
    expect(resolveNodeFactory(moved, moved.nodes[bucket.id])).toEqual(resolveNodeFactory(doc, bucket))
  })
})
