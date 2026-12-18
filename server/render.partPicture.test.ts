import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../src/model/defaults'
import { Exporter } from './render'

/**
 * The first SVG that a server makes of a shape drawn with an AWS picture of a part (a bucket, an account) holds
 * that picture: the server waits for every set of pictures that the drawing is drawn with. No server and no
 * browser is started: the exporter is given no built app, and an SVG needs none.
 */

describe('the SVG of the server and a shape made of a picture of a part', () => {
  it('draws the picture itself, not the square that stands in until the pictures have come', async () => {
    const doc = createDocument('Parts')
    doc.nodes.part = createNode({ id: 'part', concept: 'aws-res-organizations-account', layerId: doc.layers[0].id, theme: 'tiles' })
    expect(doc.nodes.part).toMatchObject({ kind: 'art', art: 'tiles/aws-res-organizations-account' })
    const svg = new TextDecoder().decode((await new Exporter({ appUrl: () => null }).export(doc, 'svg', { embedFont: false })).bytes)
    expect(svg).toContain('<path d="M40 35C')
    expect(svg).not.toMatch(/<rect[^>]*fill="#e7157b"/)
  })
})
