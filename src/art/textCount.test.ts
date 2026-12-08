import { describe, expect, it } from 'vitest'
import { unitsLookedAt } from './testing/lookedAt'
import { brokenBound, countText } from './textCount'

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
/** So many groups one in the other, around one rectangle. */
const nested = (groups: number, opens = '<g>'): string => `${SVG}${opens.repeat(groups)}<rect/>${'</g>'.repeat(groups)}</svg>`

describe('the count of a picture\'s text', () => {
  it.each([
    ['a picture with nothing in it', `${SVG}</svg>`, 1, 0],
    ['three shapes side by side', `${SVG}<rect/><circle r="4"/><path d="M0 0h9"/></svg>`, 4, 1],
    ['a rectangle in two groups', nested(2), 4, 3],
    ['a shape that closes with a tag of its own', `${SVG}<rect></rect><g><rect></rect></g></svg>`, 4, 2],
    ['an XML declaration and an instruction before the picture', `<?xml version="1.0"?><?page <g> ?>${SVG}<rect/></svg>`, 3, 1],
  ])('counts the elements that begin and how many stand around the deepest: %s', (_, text, elements, deepest) => {
    expect(countText(text)).toEqual({ elements, deepest, declares: false })
  })

  it.each([
    ['a name that begins with an underscore', '<_g>'],
    ['with a colon', '<:g>'],
    ['with a letter that is not English', '<élan>'],
    ['with a capital', '<G>'],
  ])('counts an element by any unit that a name can begin with: %s', (_, opens) => {
    expect(countText(nested(600, opens).replaceAll('</g>', `</${opens.slice(1)}`))).toMatchObject({ elements: 602, deepest: 601 })
  })

  it('counts no element where no name follows: a "<" before a blank, a digit or a sign', () => {
    expect(countText(`${SVG}<style>a < b {} 1<2 <= <></style></svg>`)).toEqual({ elements: 2, deepest: 1, declares: false })
  })

  it.each([
    ['in a comment', (inside: string) => `<!--${inside}-->`],
    ['in a CDATA section', (inside: string) => `<style><![CDATA[${inside}]]></style>`],
    ['in an instruction', (inside: string) => `<?page ${inside}?>`],
    ['in a quoted value', (inside: string) => `<g a="${inside}"/>`],
    ['in a value between apostrophes', (inside: string) => `<g a='${inside}'/>`],
  ])('counts a "<" and a name %s as one element more, and as no depth', (_, around) => {
    const plain = countText(`${SVG}${around('')}<g><rect/></g></svg>`)
    const held = countText(`${SVG}${around('if (a<b) x()')}<g><rect/></g></svg>`)
    expect(held).toEqual({ ...plain, elements: plain.elements + 1 })
  })

  it.each([
    ['an end tag in a comment', '<g><!--</g>-->'],
    ['an end tag in a CDATA section', '<g><![CDATA[</g>]]>'],
    ['an end tag in an instruction', '<g><?page </g>?>'],
    ['a tag that seems to close itself in a quoted value', '<g a="/>">'],
    ['the same between apostrophes, with a quotation mark beside it', `<g a='"/>'>`],
    ['an end tag and a tag\'s end in a quoted value', '<g a="></g>">'],
  ])('lets nothing that only looks like an end close an element: 600 groups, each with %s, stand 600 deep', (_, opens) => {
    expect(countText(nested(600, opens)).deepest).toBe(601)
  })

  it('never counts below the picture: end tags with nothing to close leave the next group as deep as it is', () => {
    expect(countText(`${'</g>'.repeat(50)}${nested(3)}`).deepest).toBe(4)
  })

  describe('a DOCTYPE', () => {
    const ILLUSTRATOR = `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [
	<!ENTITY ns_extend "http://ns.adobe.com/Extensibility/1.0/">
	<!-- a comment with a quotation mark " and the end ]> of nothing -->
	<!ENTITY ns_ai 'http://ns.adobe.com/AdobeIllustrator/10.0/'>
]>`

    it.each([
      ['none', ''],
      ['one that names the kind of the file', '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">'],
      ['one that names plain texts, as a drawing tool writes it', ILLUSTRATOR],
      ['one whose name and text stand on lines of their own', '<!DOCTYPE svg [<!ENTITY\n\tns_ai\r\n\t"http://ns.adobe.com/AdobeIllustrator/10.0/">]>'],
    ])('declares nothing more, and the picture after it is counted as it stands: %s', (_, doctype) => {
      expect(countText(`<?xml version="1.0"?>${doctype}${nested(2)}`)).toEqual({ elements: 4, deepest: 3, declares: false })
    })

    it.each([
      ['a text that holds an element', '<!ENTITY a "<g/>">'],
      ['a text that holds the number of a "<"', '<!ENTITY a "&#60;g/&#62;">'],
      ['a text that names another', '<!ENTITY a "x"><!ENTITY b "&a;&a;">'],
      ['a text for the declarations themselves', '<!ENTITY % p "x">'],
      ['a text that is kept in another file', '<!ENTITY e SYSTEM "http://example.com/e.txt">'],
      ['a text that is kept under a public name', '<!ENTITY e PUBLIC "-//example//e" "http://example.com/e.txt">'],
      ['a file of another kind, which no parser reads', '<!ENTITY e SYSTEM "e.gif" NDATA gif>'],
      ['a text for the declarations that is kept in another file', '<!ENTITY % p SYSTEM "p.dtd">'],
      ['a name with no text', '<!ENTITY e>'],
      ['a use of such a text', '%p;'],
      ['attributes for every element of a name', '<!ATTLIST g a CDATA "v">'],
      ['what an element may hold', '<!ELEMENT g ANY>'],
      ['an end of the brackets in a quoted value, and an element after it', '<!ENTITY a "]>"><!ENTITY b "<g/>">'],
    ])('declares more than names for plain texts: %s', (_, declared) => {
      expect(countText(`<!DOCTYPE svg [${declared}]>${nested(2)}`).declares).toBe(true)
    })
  })

  it.each([
    ['names with no text', '<!ENTITYa'],
    ['names with blanks and no text', '<!ENTITY a   '],
    ['names of texts that are kept in another file', '<!ENTITY a SYSTEM "b">'],
    ['plain texts', '<!ENTITY a "b">'],
  ])('reads a DOCTYPE that never ends in one walk, 12 looks at a unit at the most, where it is full of %s', (_, piece) => {
    const text = `<!DOCTYPE svg [${piece.repeat(30_000 / piece.length)}`
    expect(unitsLookedAt(() => void countText(text))).toBeLessThanOrEqual(12 * text.length)
  })

  it.each([
    ['of 50,000 elements, 500 of them around the deepest', `${nested(499)}${'<g/>'.repeat(49_499)}`, null],
    ['of 50,001 elements', `${nested(2)}${'<g/>'.repeat(49_997)}`, 'too-many'],
    ['with 501 elements around the deepest', nested(500), 'too-deep'],
    ['whose DOCTYPE makes elements of a name', `<!DOCTYPE svg [<!ENTITY a "<g/>">]>${nested(2)}`, 'declares'],
  ])('says whether a text may be handed to a parser, and which bound it breaks: a picture %s', (_, text, broken) => {
    expect(brokenBound(text)).toBe(broken)
  })

  it('reads a text of five million units once: 250,000 groups, 248,000 of them in 2,000 others, are counted whole', () => {
    const text = `${SVG}${'<g a="b">'.repeat(2000)}${'<g a="b" c="d"/>'.repeat(248_000)}${'</g>'.repeat(2000)}</svg>`
    expect(countText(text)).toEqual({ elements: 250_001, deepest: 2001, declares: false })
  })
})
