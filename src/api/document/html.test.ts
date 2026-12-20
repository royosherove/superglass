import { describe, expect, it } from 'vitest'
import { jpegHead, photoAddress, SMALL_JPEG } from '../../art/testing/madePhotos'
import { documentHtml, htmlText, inlineSvg, partsAcross } from './html'
import type { DesignDocument, DocBlock } from './types'

const SVG = '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"><defs><marker id="arrow"/></defs><path marker-end="url(#arrow)"/><use xlink:href="#arrow"/></svg>'

const page = (blocks: DocBlock[], pictures: Record<string, string> = {}): string =>
  documentHtml({ name: 'A <drawing>', made: '2026-11-27T04:00:00.000Z', scenariosRun: 0, holds: { shapes: 0, layers: 1, shapesInside: 0, diagramsInside: 0, decisions: 0, toFix: null, quiet: 0 }, sections: [{ id: 'short', blocks }] } satisfies DesignDocument, pictures)

/** The page's body without its style: what the blocks wrote. */
const body = (blocks: DocBlock[], pictures: Record<string, string> = {}): string => page(blocks, pictures).split('<main>')[1].split('</main>')[0].trim()

describe('a person\'s words as HTML', () => {
  it('escapes what would make an element or end an attribute', () => {
    expect(htmlText(`<script>alert("1")</script> & 'x'`)).toBe('&lt;script&gt;alert(&quot;1&quot;)&lt;/script&gt; &amp; &#39;x&#39;')
  })

  it('makes a <br> of a line break', () => {
    expect(htmlText('one\r\ntwo\nthree')).toBe('one<br>two<br>three')
  })

  it('leaves Markdown\'s marks as the words they are', () => {
    expect(htmlText('# *x* [a](javascript:1) | b')).toBe('# *x* [a](javascript:1) | b')
  })
})

describe('a picture inside the page', () => {
  it('loses the declaration and the namespaces\' addresses', () => {
    expect(inlineSvg(SVG, 1)).not.toMatch(/<\?xml|http:/)
  })

  it('loses the attributes that carry the ids of shapes and layers', () => {
    expect(inlineSvg('<svg><g id="shape-gateway" data-id="n_gateway" data-layer-id="l_models" data-name="LLM gateway"/></svg>', 1)).toBe('<svg><g id="p1-shape-gateway"/></svg>')
  })

  it('gets ids of its own, and its references follow', () => {
    expect(inlineSvg(SVG, 2)).toBe('<svg viewBox="0 0 10 10"><defs><marker id="p2-arrow"/></defs><path marker-end="url(#p2-arrow)"/><use xlink:href="#p2-arrow"/></svg>')
  })
})

describe('the document as one HTML file', () => {
  it('is one page with a title, a style and no script', () => {
    const html = page([{ block: 'words', words: 'Said.' }])
    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).toContain('<title>A &lt;drawing&gt;: design document</title>')
    expect(html).not.toMatch(/<script|<link|@import|src="http|url\(http/i)
  })

  it('names no address when no person wrote one', () => {
    expect(page([{ block: 'picture', key: 'main', diagram: null, shows: 'From above.' }], { main: SVG })).not.toMatch(/https?:/)
  })

  it('prints upright on A4 with no room for the browser\'s head and foot, a layer on a new page and a shape\'s block whole', () => {
    const html = page([])
    expect(html).toContain('@page { size: A4 portrait; margin: 0; }')
    expect(html).toContain('h2.page, h3.page { break-before: page; }')
    expect(html).toContain('.together { break-inside: avoid; }')
  })

  it('writes a heading, a paragraph, a list and a table', () => {
    const blocks: DocBlock[] = [
      { block: 'heading', level: 2, words: 'Agents', page: true },
      { block: 'words', words: 'A | B' },
      { block: 'list', items: ['one'], ordered: true },
      { block: 'table', head: ['Scenario'], rows: [['<b>']] },
    ]
    expect(body(blocks)).toBe(
      ['<section>', '<h2 class="page">Agents</h2>', '<p>A | B</p>', '<ol><li>one</li></ol>', '<table><thead><tr><th>Scenario</th></tr></thead><tbody><tr><td>&lt;b&gt;</td></tr></tbody></table>', '</section>'].join('\n'),
    )
  })

  it('lays a picture that was handed in, with what it shows under it', () => {
    expect(body([{ block: 'picture', key: 'main', diagram: null, shows: 'From above.' }], { main: '<svg viewBox="0 0 1 1"></svg>' })).toBe('<section>\n<figure><svg role="img" aria-label="From above." viewBox="0 0 1 1"></svg><figcaption>From above.</figcaption></figure>\n</section>')
  })

  it('names a picture by what it shows, not by the drawing\'s name', () => {
    const laid = body([{ block: 'picture', key: 'main', diagram: null, shows: 'The layer "Agents", from above.' }], { main: '<svg viewBox="0 0 1 1">\n  <title>AI software factory</title>\n<rect/></svg>' })
    expect(laid).toContain('<svg role="img" aria-label="The layer &quot;Agents&quot;, from above." viewBox="0 0 1 1"><rect/></svg>')
  })

  it('shows a picture too wide for its smallest word to be read in parts from the left, the drawing written once', () => {
    const laid = body([{ block: 'picture', key: 'main', diagram: null, shows: 'From above.' }], { main: '<svg width="2000" height="100" viewBox="-500 0 2000 100" font-family="A"><text font-size="17">a</text></svg>' })
    expect(laid).toBe(
      [
        '<section>',
        '<figure><svg role="img" aria-label="From above. Part 1 of 2, from the left." width="1170" height="100" viewBox="-500 0 1170 100" font-family="A"><g id="p1-whole"><text font-size="17">a</text></g></svg><figcaption>From above. Part 1 of 2, from the left.</figcaption></figure>',
        '<figure><svg role="img" aria-label="From above. Part 2 of 2, from the left." width="1170" height="100" viewBox="330 0 1170 100" font-family="A"><use href="#p1-whole"/></svg><figcaption>From above. Part 2 of 2, from the left.</figcaption></figure>',
        '</section>',
      ].join('\n'),
    )
  })

  it('keeps the smallest word of a picture at its floor of 11 px in every part, at the column\'s 820 px', () => {
    for (const [width, least] of [[900, 17], [1267, 17], [1268, 17], [1642, 17], [2186, 15], [2290, 13], [4000, 13], [9000, 9]]) {
      const { starts, part } = partsAcross(width, least)
      expect((least * 820) / part, `${width} units`).toBeGreaterThanOrEqual(11 - 1e-9)
      expect(starts[0], `${width} units`).toBe(0)
      expect(starts.at(-1)! + part, `${width} units`).toBeCloseTo(width, 6)
    }
  })

  it('leaves an overview whole, however small its words: its layers follow it', () => {
    const wide = '<svg viewBox="0 0 5000 100"><text font-size="17">a</text></svg>'
    expect(body([{ block: 'picture', key: 'main', diagram: null, shows: 'From above.', overview: true }], { main: wide })).not.toContain('Part 1')
  })

  it('leaves a picture with no word in it whole, however wide', () => {
    expect(body([{ block: 'picture', key: 'main', diagram: null, shows: 'From above.' }], { main: '<svg viewBox="0 0 5000 100"><rect/></svg>' })).not.toContain('Part 1')
  })

  it('leaves out a picture that was not handed in', () => {
    expect(body([{ block: 'picture', key: 'main', diagram: null, shows: 'From above.' }, { block: 'words', words: 'Said.' }])).toBe('<section>\n<p>Said.</p>\n</section>')
  })

  it('gives each picture ids of its own', () => {
    const blocks: DocBlock[] = [
      { block: 'picture', key: 'a', diagram: null, shows: 'One.' },
      { block: 'picture', key: 'b', diagram: null, shows: 'Two.' },
    ]
    const html = body(blocks, { a: SVG, b: SVG })
    expect(html).toContain('id="p1-arrow"')
    expect(html).toContain('id="p2-arrow"')
  })

  it('writes the picture of an explanation that says a size, and none that says more pixels than a page draws', () => {
    const picture = (src: string): DocBlock => ({ block: 'explanation', level: 4, blocks: [{ block: 'picture', src, alt: 'The gateway' }] })
    const huge = photoAddress(jpegHead(20_000, 20_000), 'image/jpeg')
    expect(body([picture(SMALL_JPEG)])).toContain(`<p><img src="${SMALL_JPEG}" alt="The gateway"></p>`)
    expect(body([picture(huge)])).toContain('<p>(picture: The gateway) This picture is too large to draw.</p>')
    expect(page([picture(huge)])).not.toContain(huge)
  })

  it('keeps the blocks of a shape together, and an explanation as markup', () => {
    const blocks: DocBlock[] = [{ block: 'together', blocks: [{ block: 'heading', level: 3, words: 'LLM gateway' }, { block: 'explanation', level: 4, blocks: [{ block: 'text', runs: [{ text: 'One door', strong: true }, { text: ' <for> calls' }] }] }] }]
    expect(body(blocks)).toBe('<section>\n<div class="together">\n<h3>LLM gateway</h3>\n<p><strong>One door</strong> &lt;for&gt; calls</p>\n</div>\n</section>')
  })
})
