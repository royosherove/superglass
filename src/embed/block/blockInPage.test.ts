import { describe, expect, it } from 'vitest'
import { serializeDocument } from '../../model/validate'
import { loadSample, SAMPLES } from '../../samples/index'
import { TURNS_OR_BREAKS } from '../../testing/strangersName'
import { VIEWER_ADDRESS } from './blockAddress.mjs'
import { BLOCK_ATTRIBUTE, BLOCK_CLASS } from './blockForm'
import { AS_ATTRIBUTES, blockOf, bodyOf, diagramWith, EQUALS, HOSTILE, marks, WRITTEN_AS_TEXT } from './blockTestkit'
import { readBlock } from './readBlock'

/** What a page says of a block between two paragraphs of its own: the tags of its body, the element of the block and what the element's attribute holds. */
function inPage(block: string) {
  const body = bodyOf(`<p>Before.</p>${block}<p>After.</p>`)
  const div = body.children[1]
  return { body, div, tags: Array.from(body.querySelectorAll('*'), (element) => element.tagName), held: div.getAttribute(BLOCK_ATTRIBUTE.written) ?? '' }
}

const SENTENCE = /^The diagram “(.*)” shows here when this page runs its script\.$/su

describe('a block in a page, as a real parser of HTML reads it', () => {
  it.each(HOSTILE)('a diagram with %s stays one element with two attributes and no child, then one script line that the page does not wait for; the diagram reads back as it was', (_what, text) => {
    const diagram = diagramWith(text)
    const { body, div, tags, held } = inPage(blockOf(diagram, { height: 480 }).block)
    expect(tags).toEqual(['P', 'DIV', 'SCRIPT', 'P'])
    expect(div.getAttributeNames()).toEqual(['class', BLOCK_ATTRIBUTE.written])
    expect(div.className).toBe(BLOCK_CLASS.written)
    expect(readBlock(held)).toEqual({ diagram, height: 480 })
    const script = body.children[2]
    expect([script.getAttributeNames(), script.getAttribute('async'), script.getAttribute('src'), script.textContent]).toEqual([['async', 'src'], '', VIEWER_ADDRESS, ''])
    expect([body.children[0].textContent, body.children[3].textContent]).toEqual(['Before.', 'After.'])
  })

  it.each(HOSTILE)('the sentence of a diagram with %s is text on one line, with no control, no mark that turns a line and no half of a pair', (_what, text) => {
    const said = inPage(blockOf(diagramWith(text)).block).div.textContent ?? ''
    expect(said).toMatch(SENTENCE)
    expect(said).not.toMatch(TURNS_OR_BREAKS)
    // oxlint-disable-next-line no-control-regex -- the controls are what the sentence may not hold
    expect(said).not.toMatch(/[\u0000-\u001f\u007f-\u009f]|\p{Surrogate}/u)
  })

  it('the sentence says a name with markup in it letter for letter, and a long name cut at 80 characters', () => {
    const [less, greater] = [marks(0x3c), marks(0x3e)]
    const tag = `${less}b${greater}Orders${less}/b${greater} ${marks(0x26)}amp;`
    expect(inPage(blockOf({ name: tag }).block).div.textContent).toBe(`The diagram “${tag}” shows here when this page runs its script.`)
    expect(inPage(blockOf({ name: 'n'.repeat(200) }).block).div.textContent).toBe(`The diagram “${'n'.repeat(80)}…” shows here when this page runs its script.`)
    // A curly mark of the name's own cannot close the place between the sentence's marks.
    expect(inPage(blockOf({ name: 'a” b' }).block).div.textContent).toBe('The diagram “a’ b” shows here when this page runs its script.')
  })

  it('the sentence writes the marks that Markdown reads by their numbers, and a page still says the name letter for letter', () => {
    const [underscore, star, colon, slash, stop, open, close, hyphen, tilde, hash] = [0x5f, 0x2a, 0x3a, 0x2f, 0x2e, 0x28, 0x29, 0x2d, 0x7e, 0x23].map((point) => marks(point))
    const name = `${underscore}a${underscore} ${star}${star}b${star}${star} http${colon}${slash}${slash}c${stop}d www${stop}e${stop}f ${open}c${close} g${hyphen}${hyphen}h ${tilde}i${tilde} ${hash}j, k; l! m?`
    const { div, block } = blockOf({ name })
    expect(div.slice(div.lastIndexOf(marks(0x27, 0x3e)) + 2)).toMatch(new RegExp(`^${WRITTEN_AS_TEXT}</div>$`))
    expect(inPage(block).div.textContent).toBe(`The diagram “${name}” shows here when this page runs its script.`)
  })

  it('a diagram without a name that can be said has a sentence without one', () => {
    for (const diagram of [{}, { name: 7 }, { name: '   ' }, { name: marks(0, 0x1b) }, Object.create({ name: 'Inherited' }) as object]) {
      expect(inPage(blockOf(diagram).block).div.textContent).toBe('A diagram shows here when this page runs its script.')
    }
  })

  it.each(HOSTILE.filter(([, text]) => !/\p{Surrogate}/u.test(text)))('a block that a hand wrote in double quotation marks, with %s, reads as the same diagram', (_what, text) => {
    // As a writer of HTML writes any text into a double-quoted attribute: the ampersand and the double mark as references, the rest as it is.
    const diagram = diagramWith(text)
    const written = JSON.stringify({ diagram, view: '2d' }).replaceAll(marks(0x26), `${marks(0x26)}amp;`).replaceAll(marks(0x22), `${marks(0x26)}quot;`)
    const { tags, held } = inPage(`<div class="${BLOCK_CLASS.written}" ${BLOCK_ATTRIBUTE.written}="${written}"></div>`)
    expect(tags).toEqual(['P', 'DIV', 'P'])
    expect(readBlock(held)).toEqual({ diagram, view: '2d' })
  })
})

describe('a block as the value of an attribute of a tag of the page', () => {
  /** A tag of a page with one attribute in single quotation marks: the name of the attribute, the tag up to its value and what follows the value. */
  const HOLDERS: readonly (readonly [attribute: string, opens: string, closes: string])[] = [
    ['srcdoc', "<iframe srcdoc='", "'></iframe>"],
    ['value', "<input value='", "'>"],
    ['title', "<p title='", "'>A paragraph.</p>"],
  ]

  it.each(HOLDERS)('laid inside single quotation marks as the %s of a tag, the block gives that tag no attribute with a value from a label', (attribute, opens, closes) => {
    const tag = bodyOf(`${opens}${blockOf(diagramWith(AS_ATTRIBUTES), { view: '3d' }).block}${closes}`).children[0]
    const names = tag.getAttributeNames()
    // The block's own single mark ends the attribute of the page: what follows it is read as names of attributes.
    expect(names.length).toBeGreaterThan(1)
    expect(names.filter((name) => name !== attribute && tag.getAttribute(name) !== '')).toEqual([])
  })
})

describe('a block that was made before the equals sign was written by its number', () => {
  it('opens to the same drawing as the block made anew', () => {
    const diagram = { format: 'made-up', name: `Stock ${EQUALS} counted`, nodes: [{ id: 'n1', label: `in ${EQUALS} out`, note: `a${EQUALS}b` }] }
    const { block } = blockOf(diagram, { height: 480 })
    const before = block.replaceAll('\\u003d', EQUALS)
    expect(before).not.toBe(block)
    expect(readBlock(inPage(before).held)).toEqual(readBlock(inPage(block).held))
    expect(readBlock(inPage(before).held)).toEqual({ diagram, height: 480 })
  })
})

describe('the block of every example of the app', () => {
  it('reads back, through a page, as the diagram that its file holds, to the byte', () => {
    const differs: string[] = []
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)
      if (!doc) throw new Error(`The example ${id} gives no diagram.`)
      const inFile = JSON.parse(serializeDocument(doc)) as object
      const read = readBlock(inPage(blockOf(inFile).block).held)
      if ('refused' in read || JSON.stringify(read.diagram) !== JSON.stringify(inFile) || serializeDocument(read.diagram as typeof doc) !== serializeDocument(doc)) differs.push(id)
    }
    expect(differs).toEqual([])
    // The row reads the examples that there are.
    expect(SAMPLES.length).toBeGreaterThan(10)
  })
})
