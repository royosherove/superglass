import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../src/model/defaults'
import { LINKED_DIAGRAM_CONCEPT } from '../src/model/linkedDiagram'
import type { ArchDocument, NodeItem } from '../src/model/types'
import { Exporter } from './render'

/**
 * The SVG and the slides that the server makes name a shape as the stage draws it: an account zone with the id
 * of its account on a line under its name, a Diagram shape with what it links to. No server and no browser is
 * started: the exporter is given no built app, and neither file needs one.
 */

const made = (...codes: number[]): string => String.fromCodePoint(...codes)

/** An account zone of AWS named "Payments" beside a service; `more` is laid over the zone. */
function drawing(more: Partial<NodeItem> = {}): ArchDocument {
  const doc = createDocument('Accounts')
  const layerId = doc.layers[0].id
  doc.nodes.account = { ...createNode({ id: 'account', layerId, concept: 'aws-account', label: 'Payments' }), ...more }
  doc.nodes.api = createNode({ id: 'api', layerId, label: 'API', x: 900 })
  return doc
}

/** A drawing with one Diagram shape that links to `linkedDiagram`. */
function linking(linkedDiagram: string): ArchDocument {
  const doc = createDocument('Checkout')
  doc.nodes.sheet = { ...createNode({ id: 'sheet', layerId: doc.layers[0].id, concept: LINKED_DIAGRAM_CONCEPT, kind: 'note' }), linkedDiagram }
  return doc
}

const exported = async (doc: ArchDocument, format: 'svg' | 'pptx'): Promise<Uint8Array> => (await new Exporter({ appUrl: () => null }).export(doc, format, { embedFont: false, slideTitles: false })).bytes
const svgOf = async (doc: ArchDocument): Promise<string> => new TextDecoder().decode(await exported(doc, 'svg'))
const slideOf = async (doc: ArchDocument): Promise<string> => (await JSZip.loadAsync(await exported(doc, 'pptx'))).file('ppt/slides/slide1.xml')!.async('string')
/** The lines of text of an SVG, each as it is written. */
const linesOf = (svg: string): string[] => [...svg.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map((line) => line[1])
/** The runs of text of the slide that draws the diagram (the deck is made with no title slide), each as it is written. */
const runsOf = (slide: string): string[] => [...slide.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((run) => run[1])

describe('a drawing in which no account zone has an id, made by the server', () => {
  it('is the SVG and the slide of the drawing as they were: an id on a zone that is no account zone is not drawn', async () => {
    const kept = drawing()
    kept.nodes.account = { ...createNode({ id: 'account', layerId: kept.layers[0].id, kind: 'zone', label: 'Payments' }), accountId: 'acct-prod-0042' }
    const none = structuredClone(kept)
    delete none.nodes.account.accountId
    expect(await svgOf(kept)).toBe(await svgOf(none))
    expect(await slideOf(kept)).toBe(await slideOf(none))
    expect(linesOf(await svgOf(drawing()))).toEqual(expect.arrayContaining(['Payments', 'API']))
    expect(await svgOf(drawing())).not.toContain('acct-prod-0042')
  }, 120_000)
})

describe('the id of an account zone in what the server makes', () => {
  it('stands in the SVG on a line of its own under the name of the zone', async () => {
    const lines = linesOf(await svgOf(drawing({ accountId: 'acct-prod-0042' })))
    expect(lines.filter((line) => line === 'acct-prod-0042')).toHaveLength(1)
    expect(lines.indexOf('acct-prod-0042')).toBe(lines.indexOf('Payments') + 1)
  })

  it('stands on a slide under the name of the zone', async () => {
    const runs = runsOf(await slideOf(drawing({ accountId: 'acct-prod-0042' })))
    expect(runs.filter((run) => run === 'acct-prod-0042')).toHaveLength(1)
    expect(runs.indexOf('acct-prod-0042')).toBe(runs.indexOf('Payments') + 1)
    expect(runsOf(await slideOf(drawing()))).not.toContain('acct-prod-0042')
  })

  it('is one line that ends in "…" where the row of the title holds fewer letters, in both files', async () => {
    // A zone 440 wide with a title of 15 holds 33 such letters beside the "…".
    const doc = drawing({ accountId: 'q'.repeat(40) })
    const cut = `${'q'.repeat(33)}…`
    expect(linesOf(await svgOf(doc)).filter((line) => line.includes('q'))).toEqual([cut])
    expect(runsOf(await slideOf(doc)).filter((run) => run.includes('q'))).toEqual([cut])
  })

  it('is written as text: the marks of a stranger turn nothing and open nothing', async () => {
    // A mark that turns the text, a tag's opening, a quotation mark, an ampersand and a break of a line, by their numbers.
    const hostile = `${made(0x202e)}a${made(0x3c)}b${made(0x22)}c${made(0x26)}d${made(0x0a)}e${made(0x2028)}f`
    const svg = await svgOf(drawing({ accountId: hostile }))
    expect(svg).toContain('>a&lt;b"c&amp;d e f</tspan>')
    expect(svg).not.toContain(made(0x202e))
    const slide = await slideOf(drawing({ accountId: hostile }))
    expect(runsOf(slide).filter((run) => run.startsWith('a&lt;b'))).toEqual(['a&lt;b&quot;c&amp;d e f'])
    expect(slide).not.toContain(made(0x202e))
  })
})

describe('a Diagram shape in what the server makes', () => {
  it('is named in the SVG and on a slide with the file it links to under its own name', async () => {
    const doc = linking('payments.superglass.json')
    expect(linesOf(await svgOf(doc))).toEqual(expect.arrayContaining(['Diagram', 'payments.superglass.json']))
    expect(runsOf(await slideOf(doc))).toEqual(expect.arrayContaining(['Diagram', 'payments.superglass.json']))
  })

  it('is named with the host of a web address', async () => {
    expect(linesOf(await svgOf(linking('https://raw.example.com/team/payments.superglass.json')))).toContain('raw.example.com')
  })
})
