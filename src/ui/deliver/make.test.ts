import { describe, expect, it } from 'vitest'
import { picturesAsked } from '../../api/document'
import { idsOf, idWritten } from '../../api/document/testkit'
import { loadSample } from '../../samples'
import { makeDocument } from './make'

const MADE = '2026-11-27T04:00:00.000Z'

describe('the design document as the page makes it, with its pictures', async () => {
  const doc = loadSample('ai-software-factory')
  if (!doc) throw new Error('no example')
  const { document, html, markdown } = await makeDocument(doc, { made: MADE })

  it('lays every picture the document asks for inside the one file', () => {
    expect(picturesAsked(document)).toHaveLength(12)
    expect(html.match(/<g id="p\d+-whole">/g), 'a picture in parts is written once').toHaveLength(8)
    expect(html.match(/<figure><svg/g), 'the three overviews whole (the drawing, two diagrams inside with several layers); eight of the nine others in two parts each and one whole').toHaveLength(20)
  })

  it('puts the label font into the first picture alone', () => {
    expect(html.match(/@font-face/g)?.length).toBeLessThanOrEqual(4)
    expect(html.indexOf('@font-face')).toBeLessThan(html.indexOf('</figure>'))
  })

  it('holds no script and no address of anything outside', () => {
    expect(html).not.toMatch(/<script|https?:\/\//i)
  })

  it('holds no id of the drawing, in its pictures either', () => {
    expect(idsOf(doc).filter((id) => /[0-9_]/.test(id) && idWritten(html, id))).toEqual([])
  })

  it('writes the text with no picture', () => {
    expect(markdown).not.toMatch(/<svg|<figure/)
  })

  it('makes only the sections that are wanted', async () => {
    const short = await makeDocument(doc, { made: MADE, sections: ['title', 'short'] })
    expect(short.document.sections.map((section) => section.id)).toEqual(['title', 'short'])
    expect(short.html).not.toContain('<svg')
  })
})
