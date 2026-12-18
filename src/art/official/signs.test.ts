import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { officialArtOf, officialArtReady, officialArtwork } from '../registry'
import { setOfficialResourcesLoader } from './loader'
import { RESOURCES } from './resources'

/**
 * A zone that wears a sign is drawn with a picture of the pictures of parts, which come later than the app: an
 * export of a drawing waits for them though no shape of the drawing is made of such a picture. Here their chunk
 * is a loader the test holds.
 */

const PICTURE = 'aws-res-organizations-account'

function held() {
  const calls: ((texts: Readonly<Record<string, string>>) => void)[] = []
  const loader = () =>
    new Promise<Readonly<Record<string, string>>>((resolve) => {
      calls.push(resolve)
    })
  return { calls, loader }
}

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

/** A drawing of one zone of a concept and nothing else. */
function zoneOf(concept: string): ArchDocument {
  const doc = createDocument('Accounts')
  doc.nodes.zone = createNode({ id: 'zone', concept, layerId: doc.layers[0].id })
  return doc
}

describe('what an export waits for where a zone wears a sign', () => {
  it('asks for no picture for the plain account zone', async () => {
    const { calls, loader } = held()
    setOfficialResourcesLoader(loader)
    await officialArtReady(zoneOf('cloud-account'))
    expect(calls).toHaveLength(0)
  })

  it('waits for the pictures of parts for an AWS account zone, and the sign is then the shipped picture', async () => {
    const { calls, loader } = held()
    setOfficialResourcesLoader(loader)
    let ready = false
    const waiting = officialArtReady(zoneOf('aws-account')).then(() => {
      ready = true
    })
    await settle()
    expect(calls).toHaveLength(1)
    expect(ready).toBe(false)
    calls[0](RESOURCES)
    await waiting
    expect(ready).toBe(true)
    const art = officialArtwork(PICTURE)
    expect(art?.elements.map((element) => element.tag)).toEqual(['path'])
    // Nothing of an official picture takes a colour of the shape.
    expect(art?.elements.every((element) => element.role === 'detail')).toBe(true)
  })

  it('fetches the pictures of parts once, however often and by whichever door the sign is waited for', async () => {
    const { calls, loader } = held()
    setOfficialResourcesLoader(loader)
    const doc = zoneOf('aws-account')
    const waits = [officialArtReady(doc), officialArtReady(doc, 'all'), officialArtOf(doc), officialArtOf(doc, 'all')]
    await settle()
    expect(calls).toHaveLength(1)
    calls[0](RESOURCES)
    await Promise.all(waits)
    await officialArtReady(doc)
    expect(calls).toHaveLength(1)
  })

  it('asks for no picture where the pictures of the shapes alone are waited for', async () => {
    const { calls, loader } = held()
    setOfficialResourcesLoader(loader)
    await officialArtReady(zoneOf('aws-account'), 'shapes')
    await officialArtOf(zoneOf('aws-account'), 'shapes')
    expect(calls).toHaveLength(0)
  })

  it('waits for the sign of a zone of a diagram inside a shape too', async () => {
    const { calls, loader } = held()
    setOfficialResourcesLoader(loader)
    const doc = zoneOf('cloud-account')
    doc.diagrams = { inner: { ...zoneOf('aws-account'), id: 'inner', name: 'Inner' } } as ArchDocument['diagrams']
    const waiting = officialArtReady(doc)
    await settle()
    expect(calls).toHaveLength(1)
    calls[0](RESOURCES)
    await waiting
  })
})
