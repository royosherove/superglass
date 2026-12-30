import { describe, expect, it } from 'vitest'
import { MOST_ADDED, treeOf } from './svgTree'
import type { SvgElement, SvgNode } from './svgTree'

/** The small tree that a picture is read from where there is no browser: which texts it takes, and what an element of it answers. */

const NS = 'xmlns="http://www.w3.org/2000/svg"'
const XLINK = 'http://www.w3.org/1999/xlink'
const picture = (inside: string, says = ''): string => `<svg ${NS}${says}>${inside}</svg>`
const elements = (text: string): readonly SvgElement[] => treeOf(text)?.elements ?? []
const outline = (text: string): string[] => elements(text).map((el) => `${el.parentElement?.localName ?? ''}>${el.localName}`)
const nodes = (el: SvgElement): SvgNode[] => Array.from(el.childNodes)

describe('the tree of a picture', () => {
  it('holds every element in the order of the text, each under the one it stands in', () => {
    expect(outline(picture('<g><rect/><circle></circle></g><path/>'))).toEqual(['>svg', 'svg>g', 'g>rect', 'g>circle', 'svg>path'])
  })

  it('answers what a browser answers of an element: its names, its values, its children, what is beside it', () => {
    const [root, group, rect] = elements(picture('<g id="a"  fill=\'#fff\'>one<rect/>two<b/></g>', ' viewBox="0 0 9 9"'))
    expect(root.getAttribute('viewBox')).toBe('0 0 9 9')
    expect(root.getAttribute('viewbox')).toBeNull()
    expect(group.getAttributeNames()).toEqual(['id', 'fill'])
    expect([group.attributes.length, group.childElementCount, group.children.length]).toEqual([2, 2, 2])
    expect(nodes(group).map((node) => [node.nodeType, node.nodeValue])).toEqual([[3, 'one'], [1, null], [3, 'two'], [1, null]])
    expect(rect.nextSibling?.nodeValue).toBe('two')
    expect([root.parentElement, root.parentNode?.nodeType, root.parentNode?.firstChild === root]).toEqual([null, 9, true])
  })

  it('reads a name with a prefix by what the prefix stands for, wherever it is declared', () => {
    const [, use, near] = elements(`<svg ${NS} xmlns:x="${XLINK}"><use x:href="#a"/><use xmlns:x="urn:other" x:href="#b"/></svg>`)
    expect(use.getAttributeNS(XLINK, 'href')).toBe('#a')
    expect(near.getAttributeNS(XLINK, 'href')).toBeNull()
    expect(elements(`<s:svg xmlns:s="http://www.w3.org/2000/svg"><s:rect/></s:svg>`).map((el) => el.localName)).toEqual(['svg', 'rect'])
  })

  it('reads references, line ends and blanks as XML has them', () => {
    const [root] = elements(picture('&#65;&#x42;&amp;&lt;\r\nend', ' data-a="1\t2\n3&quot;"'))
    expect(root.firstChild?.nodeValue).toBe('AB&<\nend')
    expect(root.getAttribute('data-a')).toBe('1 2 3"')
  })

  it('keeps the text of a CDATA section as it stands, and nothing of a comment or an instruction', () => {
    const [root] = elements(`<?xml version="1.0"?><!-- a > b -->${picture('<!-- <g/> --><?php <g/> ?><![CDATA[<g>&]]>')}<!-- after -->\n`)
    expect(nodes(root).map((node) => [node.nodeType, node.nodeValue])).toEqual([[4, '<g>&']])
  })

  it('takes the plain names of a DOCTYPE, as drawing tools write them, and follows no address of it', () => {
    const typed = `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://192.0.2.1/svg11.dtd" [ <!-- <!ENTITY a "no"> --> <!ENTITY a "http://www.w3.org/2000/svg"> <!ENTITY a "second"> ]>`
    expect(treeOf(`${typed}<svg xmlns="&a;"/>`)?.root.getAttribute('xmlns')).toBe('http://www.w3.org/2000/svg')
  })

  it('lets the names of a DOCTYPE add only so many letters, all together', () => {
    const named = (times: number): string => `<!DOCTYPE svg [<!ENTITY a "${'x'.repeat(1000)}">]>${picture('&a;'.repeat(times))}`
    expect(treeOf(named(MOST_ADDED / 1000))).not.toBeNull()
    expect(treeOf(named(MOST_ADDED / 1000 + 1))).toBeNull()
  })

  it('goes as deep as a text does with no call for each level', () => {
    const deep = 100_000
    expect(elements(picture('<g>'.repeat(deep) + '</g>'.repeat(deep)))).toHaveLength(deep + 1)
  })
})

describe('a text that is no XML has no tree', () => {
  it.each([
    ['nothing', ''],
    ['words alone', 'just some words'],
    ['another top element', '<html/>'],
    ['an end tag that does not match', picture('<g></a>')],
    ['an end tag in other letters', picture('<g></G>')],
    ['an element that never ends', `<svg ${NS}><g>`],
    ['two top elements', `${picture('')}${picture('')}`],
    ['words behind the picture', `${picture('')}more`],
    ['a value with no quotation marks', picture('<g id=a/>')],
    ['an attribute with no value', picture('<g id/>')],
    ['an attribute said twice', picture('<g id="a" id="b"/>')],
    ['two attributes with nothing between them', picture('<g id="a"fill="b"/>')],
    ['a "<" in a value', picture('<g id="<"/>')],
    ['a "<" that opens nothing', picture('a < b')],
    ['an "&" alone', picture('salt & pepper')],
    ['a name that nobody declared', picture('&nbsp;')],
    ['a character that XML has not', picture('&#0;')],
    ['a control character', picture(String.fromCodePoint(7))],
    ['half a pair of a character, by its number', picture('&#xd800;')],
    ['a prefix that nobody declared', picture('<use xlink:href="#a"/>')],
    ['a comment with two dashes in it', picture('<!-- a -- b -->')],
    ['a comment that never ends', picture('<!-- a')],
    ['the end of a CDATA section with no beginning', picture(']]>')],
    ['a declaration that is not at the start', ` <?xml version="1.0"?>${picture('')}`],
    ['a DOCTYPE behind the picture', `${picture('')}<!DOCTYPE svg>`],
    ['a tag that never closes', `<svg ${NS}`],
  ])('%s', (_what, text) => {
    expect(treeOf(text)).toBeNull()
  })
})
