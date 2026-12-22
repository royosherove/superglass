import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import { VIEWER_ADDRESS } from './blockAddress.mjs'
import { BLOCK_ATTRIBUTE, DIAGRAM_KEY } from './blockForm'
import { blockPage } from './blockPage'
import { HOSTILE, marks, WRITTEN_AS_TEXT } from './blockTestkit'
import { makeBlock } from './makeBlock'
import type { BlockMade } from './makeBlock'

/** The whole page that holds a block: what it is to the letter, and that a name of a stranger stays text in it. */

/** A made-up drawing with a name. */
const tideTable = (name: string): object => ({ name, nodes: { pier: { id: 'pier', label: 'Pier' } } })
const blockOf = (name: string): string => (makeBlock(tideTable(name)) as BlockMade).block
const pageOf = (name: string): string => blockPage(name, blockOf(name))

/** The elements of a page as a browser reads it, by their names in the order of the page. */
const elementsOf = (page: string): string[] => [...new JSDOM(page).window.document.querySelectorAll('*')].map((element) => element.localName)
/** What stands between the two tags of an element that the page holds once. */
const written = (page: string, tag: string): string => page.slice(page.indexOf(`<${tag}>`) + tag.length + 2, page.indexOf(`</${tag}>`))

const UNNAMED = 'Untitled diagram'

describe('the page of a block', () => {
  it('is a whole page to the letter: the doctype, the language, the charset, the viewport, the name twice, the block, and nothing else', () => {
    const block = blockOf('Tide table')
    expect(blockPage('Tide table', block)).toBe(
      [
        '<!doctype html>',
        '<html lang="en">',
        '<head>',
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        '<title>Tide table</title>',
        '</head>',
        '<body>',
        '<h1>Tide table</h1>',
        block,
        '</body>',
        '</html>',
        '',
      ].join('\n'),
    )
  })

  it('reads in a browser as a title, a heading, the element of the diagram and the one script line, in the order of the block', () => {
    const page = new JSDOM(pageOf('Tide table')).window.document
    expect([page.compatMode, page.documentElement.lang, page.characterSet, page.title]).toEqual(['CSS1Compat', 'en', 'UTF-8', 'Tide table'])
    expect([...page.body.children].map((child) => child.localName)).toEqual(['h1', 'div', 'script'])
    expect(page.querySelector('h1')!.textContent).toBe('Tide table')
    expect(JSON.parse(page.querySelector('div')!.getAttribute(BLOCK_ATTRIBUTE.written)!)).toEqual({ [DIAGRAM_KEY]: tideTable('Tide table') })
  })

  it('names no address but the one of the viewer, and brings no style sheet and no other script', () => {
    const text = pageOf('Tide table')
    expect(text.match(/[a-z][a-z0-9+.-]*:\/\/[^"' <>]*/gi)).toEqual([VIEWER_ADDRESS])
    const page = new JSDOM(text).window.document
    expect(page.querySelectorAll('link, style, img, iframe, a, base, form, object, embed, [style]')).toHaveLength(0)
    expect([...page.scripts].map((script) => script.src)).toEqual([VIEWER_ADDRESS])
  })

  it('holds the block to the letter whatever its options', () => {
    const block = (makeBlock(tideTable('Tide table'), { view: '3d', height: 480 }) as BlockMade).block
    expect(blockPage('Tide table', block).split('\n').slice(9, -3).join('\n')).toBe(block)
  })
})

describe('the name of a drawing in the page', () => {
  const plain = elementsOf(pageOf('Tide table'))

  it.each(HOSTILE)('%s: is text in the title and in the heading, and the page has the elements of a plain name', (_what, name) => {
    const page = pageOf(name)
    for (const tag of ['title', 'h1']) expect(written(page, tag)).toMatch(new RegExp(`^${WRITTEN_AS_TEXT}$`))
    expect(page).toMatch(/^[\n -~]*$/)
    expect(elementsOf(page)).toEqual(plain)
  })

  it('writes each of the five marks of markup by its number, and a browser reads them back as the name', () => {
    const name = `Tide ${marks(0x3c, 0x3e, 0x26, 0x22, 0x27)} table`
    const page = pageOf(name)
    expect(written(page, 'title')).toBe('Tide &#x3c;&#x3e;&#x26;&#x22;&#x27; table')
    const read = new JSDOM(page).window.document
    expect([read.title, read.querySelector('h1')!.textContent]).toEqual([name, name])
  })

  it('stands whole at 5,000 letters, once in the title and once in the heading', () => {
    const name = 'k'.repeat(5000)
    const page = pageOf(name)
    expect([written(page, 'title'), written(page, 'h1')]).toEqual([name, name])
    expect(page.length - blockOf(name).length).toBe(pageOf('k').length - blockOf('k').length + 2 * 4999)
  })

  it('is on one line without its control characters', () => {
    const page = pageOf(`Tide${marks(0x0a, 0x0d)}table${marks(0, 1, 8, 0x1b, 0x7f, 0x9f)}`)
    expect([written(page, 'title'), written(page, 'h1')]).toEqual(['Tide table', 'Tide table'])
  })

  it.each([
    ['empty', ''],
    ['of blanks alone', '   '],
    ['of control characters alone', marks(0, 0x0a, 0x1b)],
  ])('%s: the page says that the diagram has no name', (_what, name) => {
    const page = pageOf(name)
    expect([written(page, 'title'), written(page, 'h1')]).toEqual([UNNAMED, UNNAMED])
  })
})
