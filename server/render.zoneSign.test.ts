import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { Exporter } from './render'

/**
 * The SVG and the slides that the server makes carry the sign of an AWS account zone, as the app's own exports
 * do: the picture that the app ships, never a square that stands in for it. No server and no browser is
 * started: the exporter is given no built app, and neither format needs one.
 */

/** One zone of a concept, and a second of the same where two are asked. */
function drawing(concept: string, zones = 1): ArchDocument {
  const doc = createDocument('Accounts')
  for (let at = 0; at < zones; at++) doc.nodes[`zone${at}`] = createNode({ id: `zone${at}`, concept, layerId: doc.layers[0].id, label: `Account ${at}`, x: 600 * at })
  return doc
}

const made = async (doc: ArchDocument, format: 'svg' | 'pptx'): Promise<Uint8Array> => (await new Exporter({ appUrl: () => null }).export(doc, format, { embedFont: false })).bytes

describe('the files of the server and the sign of an AWS account zone', () => {
  it('lays the shipped picture once in the SVG, as a path, and points at it from each zone', async () => {
    const svg = new TextDecoder().decode(await made(drawing('aws-account', 2), 'svg'))
    const head = svg.slice(svg.indexOf('<g id="picture-aws-res-organizations-account">'), svg.indexOf('</defs>', svg.indexOf('<g id="picture-')))
    expect(head).toContain('<path d="M40 35C')
    expect(head).not.toContain('<rect')
    expect(svg.match(/<use xlink:href="#picture-aws-res-organizations-account"/g)).toHaveLength(2)
    expect(svg.match(/<title>AWS account<\/title>/g)).toHaveLength(2)
  })

  it('writes no picture into the SVG of a plain account zone', async () => {
    const svg = new TextDecoder().decode(await made(drawing('cloud-account'), 'svg'))
    expect(svg).not.toContain('<use')
    expect(svg).not.toContain('<defs>')
  })

  it('puts one picture of the sign into a deck of two zones, named after each zone', async () => {
    const zip = await JSZip.loadAsync(await made(drawing('aws-account', 2), 'pptx'))
    const slides = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    const texts = await Promise.all(slides.map((name) => zip.files[name].async('string')))
    const drawn = texts.find((text) => text.includes('(sign AWS account)')) ?? ''
    expect(drawn.match(/name="Account \d \(sign AWS account\)"/g)).toHaveLength(2)
    expect(Object.keys(zip.files).filter((name) => name.startsWith('ppt/media/') && !zip.files[name].dir)).toHaveLength(1)
  })
})
