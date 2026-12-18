import { describe, expect, it } from 'vitest'
import { officialArtReady } from '../art'
import { setOfficialResourcesLoader } from '../art/official/loader'
import { RESOURCES } from '../art/official/resources'
import type { ArchDocument } from '../model/types'
import { diagramPicture } from '../ui/diagramPicture/picture'
import { buildFlatDiagram } from './flat/build'
import { renderSvg } from './svg'
import { signIn, zoneDrawing } from './testing/accountSign'

/*
 * A sign is written only where its picture is there. Whoever builds the flat drawing without waiting for the
 * pictures of parts (the small picture of a diagram inside a shape) writes an AWS account zone as a plain zone,
 * and asks for nothing; after the wait the zone wears its sign.
 */

/** The pictures of parts as a chunk that the row holds back: how often it was asked for, and how it arrives. */
function heldBack() {
  const arrive: ((texts: Readonly<Record<string, string>>) => void)[] = []
  setOfficialResourcesLoader(() => new Promise((resolve) => arrive.push(resolve)))
  return arrive
}

const shapeOf = (doc: ArchDocument) => buildFlatDiagram(doc).layers[0].shapes[0]
const account = zoneDrawing('aws-account')
/** The same drawing with the zone as the plain account zone, which wears no sign. */
const plain = structuredClone(account)
plain.nodes.zone.concept = 'cloud-account'

describe('an AWS account zone while the pictures of parts have not come', () => {
  it('is written as a plain zone, with its title where the title of a plain zone begins, and nothing is asked for', () => {
    const asked = heldBack()
    const shape = shapeOf(account)
    expect(shape.sign).toBeUndefined()
    expect(shape.label?.x).toBe(shapeOf(plain).label?.x)
    const { svg } = renderSvg(account, { embedFont: false })
    expect(signIn(svg)).toEqual({ outlines: 0, squares: 0, uses: 0 })
    expect(svg).not.toContain('picture-')
    expect(asked).toHaveLength(0)
  })

  it('is drawn in the small picture of a diagram inside a shape as the plain zone is, and nothing is asked for', () => {
    const asked = heldBack()
    const within = (inner: ArchDocument): ArchDocument => ({ ...zoneDrawing('zone'), diagrams: { inner: { ...inner, id: 'inner', name: 'Inner' } } as ArchDocument['diagrams'] })
    const thumb = diagramPicture(within(account), 'inner')
    expect(thumb).toContain('<svg')
    expect(thumb).toBe(diagramPicture(within(plain), 'inner'))
    expect(asked).toHaveLength(0)
  })

  it('wears its sign once they have come', async () => {
    const asked = heldBack()
    const waiting = officialArtReady(account)
    expect(shapeOf(account).sign).toBeUndefined()
    asked[0](RESOURCES)
    await waiting
    expect(shapeOf(account).sign).toMatchObject({ role: 'sign', says: 'AWS account' })
    expect(signIn(renderSvg(account, { embedFont: false }).svg)).toEqual({ outlines: 1, squares: 0, uses: 1 })
    expect(asked).toHaveLength(1)
  })
})
