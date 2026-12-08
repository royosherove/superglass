import { describe, expect, it } from 'vitest'
import { lengthsMadeIn } from './testing/made'
import { textBytes } from './testing/zipFile'
import { XML_LIMITS, XmlWalk } from './xml'
import type { Held, XmlListener } from './xml'

/** What is in hand, as words; `…` after it where it is not whole. */
const said = (held: Held): string => new TextDecoder().decode(held.bytes.subarray(0, held.length)) + (held.whole ? '' : '…')

/** Writes down what a walk tells: `<name`, `name=value`, `>` when the attributes are told, `/` when the element ends. */
function writer(told: string[]): XmlListener {
  const tell = (line: string): boolean => told.push(line) > 0
  return { begins: (name) => tell(`<${said(name)}`), attribute: (name, value) => tell(`${said(name)}=${said(value)}`), begun: () => tell('>'), ends: () => tell('/') }
}

/** Walks XML in pieces of so many bytes: what was told, whether it was taken to its end, and whether it ended where XML may. */
function walked(xml: string, piece = xml.length): { told: string[]; taken: boolean; whole: boolean } {
  const told: string[] = []
  const walk = new XmlWalk(writer(told))
  const bytes = textBytes(xml)
  let taken = true
  for (let at = 0; at < bytes.length && taken; at += piece) taken = walk.take(bytes.subarray(at, at + piece))
  return { told, taken, whole: walk.whole() }
}

const MODEL = `<?xml version="1.0" encoding="UTF-8"?>
<!-- written by a case -->
<model unit="millimeter" xmlns:m='http://example.test/material'>
  <resources>
    <m:colorgroup id = "7"><m:color color="#FF0000"/></m:colorgroup>
    <object id="1"><![CDATA[ <not an="element"/> ]]><mesh/></object>
  </resources>
</model>
`

describe('XML is walked as bytes', () => {
  const TOLD = ['<model', 'unit=millimeter', 'xmlns:m=http://example.test/material', '>', '<resources', '>', '<colorgroup', 'id=7', '>', '<color', 'color=#FF0000', '>', '/', '/', '<object', 'id=1', '>', '<mesh', '>', '/', '/', '/', '/']

  it('each element with its attributes, an element without its prefix, an attribute as it is written', () => {
    expect(walked(MODEL)).toEqual({ told: TOLD, taken: true, whole: true })
  })

  it.each([1, 2, 3, 7, 64])('the same whatever pieces the bytes arrive in: %d at a time', (piece) => {
    expect(walked(MODEL, piece)).toEqual({ told: TOLD, taken: true, whole: true })
  })

  it('holds nothing of the length of what it walks: a megabyte of elements makes no array', async () => {
    const long = textBytes(`<list>${'<row number="12.5" name="a row of the list"/>'.repeat(25_000)}</list>`)
    let rows = 0
    const counter: XmlListener = { begins: () => ++rows > 0, attribute: () => true, begun: () => true, ends: () => true }
    let walk: XmlWalk | undefined
    const madeFirst = await lengthsMadeIn(() => {
      walk = new XmlWalk(counter)
    })
    const made = await lengthsMadeIn(() => {
      for (let at = 0; at < long.length; at += 65_536) walk!.take(long.subarray(at, at + 65_536))
    })
    expect(long.length).toBeGreaterThan(1_000_000)
    expect(rows).toBe(25_001)
    expect(madeFirst).toEqual([XML_LIMITS.nameBytes, XML_LIMITS.valueBytes, XML_LIMITS.depth, XML_LIMITS.textBytes])
    expect(made).toEqual([])
  })

  it('the five references that XML itself has are read in a value', () => {
    expect(walked(`<a says="&lt;b&gt; &amp; &quot;c&quot; &apos;d&apos;"/>`).told).toEqual(['<a', `says=<b> & "c" 'd'`, '>', '/'])
  })

  it.each(['&nbsp;', '&#65;', '&#x41;', '&thousand;', '&a;'])('any other reference is not grown: %s leaves its value not whole', (reference) => {
    expect(walked(`<a says="1${reference}2"/>`)).toEqual({ told: ['<a', 'says=12…', '>', '/'], taken: true, whole: true })
  })

  it('a value longer than is kept is told as not whole, and one as long as is kept is whole', () => {
    expect(walked(`<a says="${'9'.repeat(XML_LIMITS.valueBytes + 1)}"/>`).told[1]).toBe(`says=${'9'.repeat(XML_LIMITS.valueBytes)}…`)
    expect(walked(`<a says="${'9'.repeat(XML_LIMITS.valueBytes)}"/>`).told[1]).toBe(`says=${'9'.repeat(XML_LIMITS.valueBytes)}`)
  })

  it('a name longer than is kept is told as not whole', () => {
    const long = 'n'.repeat(XML_LIMITS.nameBytes + 1)
    expect(walked(`<${long} ${long}="1"></${long}>`).told).toEqual([`<${'n'.repeat(XML_LIMITS.nameBytes)}…`, `${'n'.repeat(XML_LIMITS.nameBytes)}…=1`, '>', '/'])
  })
})

describe('what stands in an element is told to a listener that asks for it', () => {
  /** As `writer`, and what an element holds, in quotes, before the element's end. */
  const hearer = (told: string[]): XmlListener => ({ ...writer(told), holds: (words) => told.push(`"${said(words)}"`) > 0 })

  function heard(xml: string, piece = xml.length): string[] {
    const told: string[] = []
    const walk = new XmlWalk(hearer(told))
    const bytes = textBytes(xml)
    for (let at = 0; at < bytes.length; at += piece) walk.take(bytes.subarray(at, at + piece))
    return told
  }

  const VERTEX = '<v>\n  <x>1.5</x>\n  <y> -2e3 </y>\n  <z>\n0\n</z>\n</v>'
  const TOLD = ['<v', '>', '<x', '>', '"1.5"', '/', '<y', '>', '"-2e3"', '/', '<z', '>', '"0"', '/', '/']

  it('a number between two tags, without the blanks around it, just before its element ends', () => {
    expect(heard(VERTEX)).toEqual(TOLD)
  })

  it.each([1, 2, 3, 5])('the same whatever pieces the bytes arrive in: %d at a time', (piece) => {
    expect(heard(VERTEX, piece)).toEqual(TOLD)
  })

  it(`${XML_LIMITS.textBytes} bytes are kept whole; one more, or a second word, is told as not whole`, () => {
    const digits = '1'.repeat(XML_LIMITS.textBytes)
    expect(heard(`<x>${digits}</x>`)).toContain(`"${digits}"`)
    expect(heard(`<x>${digits}2</x>`)).toContain(`"${digits}…"`)
    expect(heard('<x>1 2</x>')).toContain('"1…"')
  })

  it('only an element that holds no element is told what stands in it: what stands before or after an inner element is not told', () => {
    expect(heard('<a><b/>after</a>')).toEqual(['<a', '>', '<b', '>', '/', '/'])
    expect(heard('<a>before<b/></a>')).toEqual(['<a', '>', '<b', '>', '/', '/'])
    expect(heard('<a>1<b>5</b>2</a>')).toEqual(['<a', '>', '<b', '>', '"5"', '/', '/'])
  })

  it('a comment does not part a number; a CDATA section in one leaves it not whole, and what it holds is not told', () => {
    expect(heard('<x>1<!-- and -->5</x>')).toContain('"15"')
    expect(heard('<x><![CDATA[1.5]]></x>')).toEqual(['<x', '>', '/'])
    expect(heard('<x>1<![CDATA[5]]></x>')).toContain('"1…"')
  })

  it('a listener that answers no ends the walk', () => {
    const walk = new XmlWalk({ ...writer([]), holds: () => false })
    expect(walk.take(textBytes('<x>1.5</x><y/>'))).toBe(false)
  })

  it('a listener that does not ask is told nothing of it', () => {
    expect(walked('<x>1.5</x>').told).toEqual(['<x', '>', '/'])
  })
})

describe('XML that declares anything is refused', () => {
  it.each([
    ['a document type', '<!DOCTYPE model><model/>'],
    ['a document type that names a file', '<!DOCTYPE model SYSTEM "model.dtd"><model/>'],
    ['an entity that is declared', '<!DOCTYPE model [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]><model says="&b;"/>'],
    ['a declaration inside an element', '<model><!ENTITY a "b"></model>'],
  ])('%s', (_, xml) => {
    expect(walked(xml)).toMatchObject({ taken: false, whole: false })
  })

  it('and nothing after it is told', () => {
    expect(walked('<!DOCTYPE model [<!ENTITY a "b">]><model says="&a;"/>').told).toEqual([])
  })
})

describe('bytes that are not XML are refused', () => {
  it.each([
    ['an end tag that closes another element', '<a><b></a></b>'],
    ['an end tag with nothing open', '</a>'],
    ['a second outermost element', '<a/><b/>'],
    ['a value with no quote', '<a says=1/>'],
    ['an attribute with no value', '<a says/>'],
    ['a less-than sign inside a value', '<a says="1 < 2"/>'],
    ['a reference that does not end', '<a says="1 &amp 2"/>'],
    ['a name that begins with nothing', '< a/>'],
    ['a slash that closes nothing', '<a / >'],
    ['text of two bytes a letter', 'ÿþ<\u0000a\u0000/\u0000>\u0000'],
    [`elements ${XML_LIMITS.depth + 1} deep`, '<a>'.repeat(XML_LIMITS.depth + 1)],
  ])('%s', (_, xml) => {
    expect(walked(xml).taken).toBe(false)
  })

  it(`elements ${XML_LIMITS.depth} deep are walked`, () => {
    expect(walked('<a>'.repeat(XML_LIMITS.depth) + '</a>'.repeat(XML_LIMITS.depth))).toMatchObject({ taken: true, whole: true })
  })

  it('once it is refused it stays refused', () => {
    const walk = new XmlWalk(writer([]))
    expect(walk.take(textBytes('</a>'))).toBe(false)
    expect(walk.take(textBytes('<a/>'))).toBe(false)
  })

  it('a listener that answers false ends the walk', () => {
    const told: string[] = []
    const walk = new XmlWalk({ ...writer(told), begins: (name) => said(name) !== 'b' })
    expect(walk.take(textBytes('<a><b/><c/></a>'))).toBe(false)
    expect(told).toEqual(['>'])
  })
})

describe('XML that ends too soon is not whole', () => {
  it.each(['', '<a>', '<a><b/>', '<a says="1', '<a/><!-- a comment that is not', '<a/><?pi', '  \n'])('%j', (xml) => {
    expect(walked(xml)).toMatchObject({ taken: true, whole: false })
  })

  it('what follows the outermost element may be blank, a comment or an instruction', () => {
    expect(walked('<a/>\n<!-- the end -->\n<?pi ?>\n')).toMatchObject({ taken: true, whole: true })
  })
})
