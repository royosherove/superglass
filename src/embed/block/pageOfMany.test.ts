import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import { SCRIPT_LINE_BESIDE } from './besideNames'
import { VIEWER_FILE } from './blockAddress.mjs'
import { BLOCK_ATTRIBUTE } from './blockForm'
import { blockOf, HOSTILE, marks, WRITTEN_AS_TEXT } from './blockTestkit'
import { SCRIPT_LINE } from './makeBlock'
import { NOT_ON_THE_PAGE, pageOfMany } from './pageOfMany'
import type { DiagramOnPage } from './pageOfMany'

/** The page with several diagrams: what it is to the letter, its list of names, and that a name of a stranger stays text in it. */

const drawn = (name: string): DiagramOnPage => ({ name, element: blockOf({ name, nodes: {} }).div })
const BAKERY = [drawn('Oven rota'), drawn('Shop floor'), drawn('Orders')]
const pageOf = (names: readonly string[], title = 'A bakery'): string => pageOfMany(title, names.map(drawn), SCRIPT_LINE_BESIDE)
const read = (page: string): Document => new JSDOM(page).window.document
const elementsOf = (page: string): string[] => [...read(page).querySelectorAll('*')].map((element) => element.localName)
/** What stands between the first pair of these tags. */
const written = (page: string, tag: string): string => page.slice(page.indexOf(`<${tag}>`) + tag.length + 2, page.indexOf(`</${tag}>`))

describe('the page of several diagrams', () => {
  it('is a whole page to the letter: the title twice, the list of the names, each diagram under its name, and one script line', () => {
    const [oven, shop] = BAKERY
    const style = written(pageOf([]), 'style')
    expect(pageOfMany('A bakery', [oven, shop], SCRIPT_LINE_BESIDE)).toBe(
      [
        '<!doctype html>',
        '<html lang="en">',
        '<head>',
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        '<title>A bakery</title>',
        `<style>${style}</style>`,
        '</head>',
        '<body>',
        '<h1>A bakery</h1>',
        '<nav aria-label="Diagrams">',
        '<ol>',
        '<li><a href="#d-1">Oven rota</a></li>',
        '<li><a href="#d-2">Shop floor</a></li>',
        '</ol>',
        '</nav>',
        '<section id="d-1">',
        '<h2>Oven rota</h2>',
        'element' in oven ? oven.element : '',
        '</section>',
        '<section id="d-2">',
        '<h2>Shop floor</h2>',
        'element' in shop ? shop.element : '',
        '</section>',
        SCRIPT_LINE_BESIDE,
        '</body>',
        '</html>',
        '',
      ].join('\n'),
    )
  })

  it('each name in the list leads to the diagram of that name', () => {
    const page = read(pageOfMany('A bakery', BAKERY, SCRIPT_LINE_BESIDE))
    const led = [...page.querySelectorAll('nav a')].map((link) => [link.textContent, page.querySelector(`${link.getAttribute('href')} h2`)?.textContent])
    expect(led).toEqual(['Oven rota', 'Shop floor', 'Orders'].map((name) => [name, name]))
    expect([...page.querySelectorAll('section > div')].map((div) => JSON.parse(div.getAttribute(BLOCK_ATTRIBUTE.written)!).diagram.name)).toEqual(['Oven rota', 'Shop floor', 'Orders'])
  })

  it('two diagrams of one name are two places on the page', () => {
    const page = read(pageOf(['Orders', 'Orders']))
    expect([...page.querySelectorAll('nav a')].map((link) => link.getAttribute('href'))).toEqual(['#d-1', '#d-2'])
  })

  it('takes the script line that it is handed, once, and asks for nothing else', () => {
    expect([...read(pageOf(['Orders', 'Till'])).scripts].map((script) => script.getAttribute('src'))).toEqual([VIEWER_FILE])
    expect(pageOfMany('A bakery', BAKERY, SCRIPT_LINE).split(SCRIPT_LINE)).toHaveLength(2)
    const page = pageOf(['Orders', 'Till'])
    expect(read(page).querySelectorAll('link, img, iframe, base, form, object, embed, [style]')).toHaveLength(0)
    expect(page).not.toMatch(/https?:|url\(|@import/)
  })

  it('a diagram that is not on the page has its place, its name and the reason', () => {
    const page = read(pageOfMany('A bakery', [drawn('Oven rota'), { name: 'Mill' }], SCRIPT_LINE_BESIDE))
    expect(page.querySelector('#d-2 h2')!.textContent).toBe('Mill')
    expect(page.querySelector('#d-2 p')!.textContent).toBe(NOT_ON_THE_PAGE)
    expect(page.querySelectorAll('#d-2 div')).toHaveLength(0)
  })
})

describe('the names on the page', () => {
  const plain = elementsOf(pageOf(['Oven rota', 'Orders']))

  it.each(HOSTILE)('%s: is text in the title, the list and the heading, and the page has the elements of plain names', (_what, name) => {
    const page = pageOf([name, name], name)
    const asText = new RegExp(`^${WRITTEN_AS_TEXT}$`)
    for (const tag of ['title', 'h1', 'h2']) expect(written(page, tag)).toMatch(asText)
    for (const [, inTheList] of page.matchAll(/<a href="#d-\d+">(.*)<\/a>/g)) expect(inTheList).toMatch(asText)
    expect(page).toMatch(/^[\n -~]*$/)
    expect(elementsOf(page)).toEqual(plain)
  })

  it('a long name is cut in the list and whole over its diagram', () => {
    const name = 'k'.repeat(500)
    const page = read(pageOf([name]))
    expect(page.querySelector('nav a')!.textContent).toBe(`${'k'.repeat(80)}…`)
    expect(page.querySelector('h2')!.textContent).toBe(name)
  })

  it.each([
    ['empty', ''],
    ['of control characters alone', marks(0, 0x0a, 0x1b)],
  ])('%s: the page says that the diagram has no name, and a title that is so is Diagrams', (_what, name) => {
    const page = read(pageOf([name], name))
    expect([page.title, page.querySelector('h1')!.textContent]).toEqual(['Diagrams', 'Diagrams'])
    expect([page.querySelector('nav a')!.textContent, page.querySelector('h2')!.textContent]).toEqual(['Untitled diagram', 'Untitled diagram'])
  })
})
