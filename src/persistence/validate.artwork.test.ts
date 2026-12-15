import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseArtwork, readArtwork, serializeArtwork } from '../art/parse'
import { artworkFromText, registerShapeTheme } from '../art/registry'
import { conceptById, conceptLook, createDocument, createEdge, createLayer, createNode, DEFAULT_NODE_STYLE, KINDS } from '../model/defaults'
import { applyShapeTheme, shapeThemeOf } from '../model/themes'
import type { ArchDocument, NodeItem, SubDiagram } from '../model/types'
import { DocumentError, LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { ARTWORK, at, clone, expectSound, FULL, handwritten, isPlainArtwork, random, saved, SMALL_ARTWORK, withPlainArtwork } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * `parseDocument` and `serializeDocument` on shape themes and artwork shapes: the diagram's theme
 * (`settings.shapeTheme`), shapes drawn with built-in artwork (`art`) and shapes that carry their own (`artSvg`).
 */

/** The example artwork as a person drew it: valid, and not written the way the app writes artwork. */
const ROBOT = readFileSync(fileURLToPath(new URL('../art/testing/robot.svg', import.meta.url)), 'utf8')
const PLAIN_ROBOT = serializeArtwork(parseArtwork(ROBOT).artwork!)

// A theme this build has, for the duration of this file: artwork for three concepts.
registerShapeTheme({ id: 'toys', name: 'Toys', description: 'For tests.' }, { 'always-on-agent': ROBOT, slack: ARTWORK, 'unit-tests': SMALL_ARTWORK })

/** An artwork shape as terse as a person would write it by hand. */
const art = (extra: Raw = {}): Raw => ({ layerId: 'l_1', kind: 'art', label: 'Drawn', position: { x: 0, z: 0 }, ...extra })

/** Reads a hand-written diagram holding the one shape `a`, and returns that shape and the warnings. */
function readShape(shape: Raw): { node: NodeItem; warnings: string[] } {
  const { doc, warnings } = expectSound(handwritten({ nodes: { a: shape } }))
  return { node: doc.nodes.a, warnings: warnings.filter((w) => !w.includes('filled in the missing')) }
}

/* ------------------------------------------------------------- shape theme */

describe('parseDocument reads the shape theme', () => {
  /** A diagram that is in order but for what it says of its shape theme. */
  const themed = (shapeTheme?: unknown) => {
    const input = clone(saved(createDocument('Themed'))) as unknown as Raw
    if (shapeTheme === undefined) delete at(input, 'settings').shapeTheme
    else at(input, 'settings').shapeTheme = shapeTheme
    return expectSound(input)
  }

  it('reads a document that says nothing as one drawn with the basic shapes, and does not call that a repair', () => {
    const { doc, warnings, repairs } = themed()
    expect(doc.settings.shapeTheme).toBe('classic')
    expect(warnings).toEqual([])
    expect(repairs).toBe(0)
    // Null is how JSON says "not there".
    expect(themed(null).doc.settings.shapeTheme).toBe('classic')
    expect(themed(null).warnings).toEqual([])
  })

  it('keeps a theme this build has', () => {
    const { doc, warnings } = themed('toys')
    expect(doc.settings.shapeTheme).toBe('toys')
    expect(shapeThemeOf(doc)).toBe('toys')
    expect(warnings).toEqual([])
  })

  it('keeps a theme this build does not have: a newer build may, and until then the diagram is classic', () => {
    for (const id of ['pictograms-2', 'my.theme', 'Team_42', 'a', 'x'.repeat(40)]) {
      const { doc, warnings } = themed(id)
      expect(doc.settings.shapeTheme).toBe(id)
      expect(shapeThemeOf(doc)).toBe('classic')
      expect(warnings).toEqual([])
    }
  })

  it('reads anything that is not a short, plain id as the classic theme, and says so', () => {
    const unusable = [5, true, '', ' ', 'two words', 'x'.repeat(41), '__proto__', 'constructor', 'toString', '<script>', 'a/b', 'né', '.', '..', '-x', {}, ['toys']]
    for (const value of unusable) {
      const { doc, warnings } = themed(value)
      expect(doc.settings.shapeTheme, String(value)).toBe('classic')
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toMatch(/^Settings: "shapeTheme" was .*, not the id of a shape theme; ignored\.$/)
    }
  })

  it('writes the theme with the other settings, and reads it back', () => {
    const doc = createDocument('Themed')
    doc.settings.shapeTheme = 'toys'
    const text = serializeDocument(doc)
    expect(text).toContain('"labelMode": "flat",\n    "shapeTheme": "toys",\n    "sim": {')
    const back = parseDocument(text)
    expect(back.warnings).toEqual([])
    expect(back.doc).toEqual(doc)
  })
})

/* --------------------------------------------------------- artwork shapes */

describe('parseDocument reads artwork shapes', () => {
  it('keeps artwork written the way the app writes it, character for character', () => {
    for (const text of [ARTWORK, SMALL_ARTWORK, PLAIN_ROBOT]) {
      const { node, warnings } = readShape(art({ artSvg: text }))
      expect(node.kind).toBe('art')
      expect(node.artSvg).toBe(text)
      expect(node).not.toHaveProperty('art')
      expect(warnings).toEqual([])
    }
  })

  it('rewrites artwork drawn by hand the way the app writes it: the same picture, and nothing to report', () => {
    const { node, warnings } = readShape(art({ artSvg: ROBOT }))
    expect(node.artSvg).toBe(PLAIN_ROBOT)
    expect(node.artSvg).not.toBe(ROBOT)
    expect(artworkFromText(node.artSvg!)).toEqual(artworkFromText(ROBOT))
    expect(warnings).toEqual([])
    // Comments, an XML declaration, Windows line ends and loose spacing are nothing to report either.
    const loose = `<?xml version="1.0"?>\r\n<!-- a robot -->\r\n${ROBOT.replace(/\n/g, '\r\n').replace(/ fill=/g, '\tfill = ')}`
    const again = readShape(art({ artSvg: loose }))
    expect(again.node.artSvg).toBe(PLAIN_ROBOT)
    expect(again.warnings).toEqual([])
  })

  it('what it keeps reads back as exactly itself, even where the artwork format rounds', () => {
    // An opacity that rounds to 1 is written once more and then left out: the text settles in two readings.
    const rounding = '<svg viewBox="0 0 40.00049 40"><rect width="20.5" height="20" fill="#ABC" opacity="0.99996" stroke="#000" stroke-width="0.10004"/></svg>'
    const { node, warnings } = readShape(art({ artSvg: rounding }))
    expect(warnings).toEqual([])
    expect(node.artSvg).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">\n' +
        '  <rect width="20.5" height="20" fill="#aabbcc" stroke="#000000" stroke-width="0.1" stroke-linecap="round" stroke-linejoin="round" data-role="body"/>\n' +
        '</svg>\n',
    )
    expect(serializeArtwork(parseArtwork(node.artSvg!).artwork!)).toBe(node.artSvg)
  })

  it('keeps the id of built-in artwork this build has', () => {
    const { node, warnings } = readShape(art({ art: 'toys/slack', concept: 'slack' }))
    expect(node).toMatchObject({ kind: 'art', art: 'toys/slack', concept: 'slack' })
    expect(node).not.toHaveProperty('artSvg')
    expect(warnings).toEqual([])
  })

  it('keeps the id of a picture its theme has not drawn when the concept has a glyph: the picture of the Icon tiles stands in', () => {
    // The theme of this file has drawn no inbox, and an inbox has a glyph (docs/design/ai-factory-spec.md, 7.2).
    const { node, warnings } = readShape(art({ art: 'toys/inbox', concept: 'inbox' }))
    expect(node).toMatchObject({ kind: 'art', art: 'toys/inbox', concept: 'inbox' })
    expect(node).not.toHaveProperty('artSvg')
    expect(warnings).toEqual([])
    expect(node.size).toEqual(createNode({ concept: 'inbox', theme: 'toys', layerId: 'l_1' }).size)
    // A concept with no glyph has nothing standing in: its basic shape and a warning, as ever.
    const plain = readShape(art({ art: 'toys/database', concept: 'database' }))
    expect(plain.node.kind).toBe('cylinder')
    expect(plain.node).not.toHaveProperty('art')
    expect(plain.warnings).toEqual([
      'Shape "a": the artwork "toys/database" is not part of this version of Superglass; drew it as its concept\'s basic shape instead.',
    ])
  })

  it('fills in a missing size and style from the artwork, as createNode does', () => {
    const named = readShape(art({ art: 'toys/always-on-agent', concept: 'always-on-agent' })).node
    const made = createNode({ concept: 'always-on-agent', theme: 'toys', layerId: 'l_1' })
    expect(made.kind).toBe('art')
    expect(named.size).toEqual(made.size)
    expect(named.style).toEqual(made.style)
    expect(named.size).toEqual({ width: 96, depth: 96, height: 24 })

    const own = readShape(art({ artSvg: SMALL_ARTWORK })).node
    expect(own.size).toEqual({ width: 40, depth: 40, height: KINDS.art.size.height })
    expect(own.style).toEqual({ ...DEFAULT_NODE_STYLE, ...KINDS.art.style, fill: '#45b6ff' })
    // What the file does say is kept.
    const sized = readShape(art({ artSvg: SMALL_ARTWORK, size: { width: 200, depth: 100, height: 5 }, style: { fill: '#ff0000' } })).node
    expect(sized.size).toEqual({ width: 200, depth: 100, height: 5 })
    expect(sized.style.fill).toBe('#ff0000')
  })

  it('takes a shape that names no kind but carries artwork for an artwork shape', () => {
    const { doc, warnings } = expectSound(handwritten({ nodes: { a: { layerId: 'l_1', label: 'A', position: { x: 0, z: 0 }, artSvg: ROBOT } } }))
    expect(doc.nodes.a.kind).toBe('art')
    expect(doc.nodes.a.artSvg).toBe(PLAIN_ROBOT)
    expect(warnings).toEqual(['Shape "a": filled in the missing "kind", "lift", "size", "rotation" and "style".'])
  })

  it('keeps an id this build does not have next to artwork of the shape\'s own, which is what is drawn', () => {
    const { node, warnings } = readShape(art({ art: 'pictograms-2/slack', artSvg: ARTWORK, concept: 'slack' }))
    expect(node).toMatchObject({ kind: 'art', art: 'pictograms-2/slack', artSvg: ARTWORK })
    expect(warnings).toEqual([])
  })

  it('draws an artwork shape whose artwork this build does not have as its concept\'s basic shape', () => {
    const written = art({
      art: 'pictograms-2/slack',
      concept: 'slack',
      label: 'Team chat',
      position: { x: 120, z: -40 },
      rotation: 30,
      lift: 4,
      size: { width: 96, depth: 96, height: 24 },
      style: { fill: '#123456', stroke: 'auto', strokeWidth: 0, textColor: 'auto', fontSize: 13, bold: false, italic: false, opacity: 1 },
    })
    const { node, warnings } = readShape(written)
    const basic = conceptLook(conceptById('slack')!, 'classic')
    expect(basic.kind).not.toBe('art')
    expect(node.kind).toBe(basic.kind)
    expect(node.size).toEqual(basic.size)
    expect(node.style).toEqual(basic.style)
    expect(node).not.toHaveProperty('art')
    // It is still the same shape in the same place.
    expect(node).toMatchObject({ concept: 'slack', label: 'Team chat', position: { x: 120, z: -40 }, rotation: 30, lift: 4 })
    expect(warnings).toEqual([
      'Shape "a": the artwork "pictograms-2/slack" is not part of this version of Superglass; drew it as its concept\'s basic shape instead.',
    ])
  })

  it('draws it as a rounded box when it has no concept either, keeping its size and colours', () => {
    const style = { fill: '#123456', stroke: 'auto', strokeWidth: 0, textColor: 'auto', fontSize: 13, bold: false, italic: false, opacity: 0.5 }
    const { node, warnings } = readShape(art({ art: 'pictograms-2/slack', size: { width: 96, depth: 72, height: 24 }, style }))
    expect(node.kind).toBe('roundedBox')
    expect(node.size).toEqual({ width: 96, depth: 72, height: 24 })
    expect(node.style).toEqual(style)
    expect(node).not.toHaveProperty('art')
    expect(warnings).toEqual(['Shape "a": the artwork "pictograms-2/slack" is not part of this version of Superglass; drew it as a rounded box instead.'])
  })

  it('does the same for an artwork shape with no artwork at all', () => {
    expect(readShape(art()).warnings).toEqual(['Shape "a": it is an artwork shape with no artwork; drew it as a rounded box instead.'])
    const withConcept = readShape(art({ concept: 'database' }))
    expect(withConcept.node.kind).toBe('cylinder')
    expect(withConcept.warnings).toEqual(['Shape "a": it is an artwork shape with no artwork; drew it as its concept\'s basic shape instead.'])
  })

  it('accepts as the id of built-in artwork only two plain ids joined by a slash', () => {
    const malformed = [5, true, '', 'slack', '/slack', 'toys/', 'toys/slack/x', '../slack', './slack', 'toys/..', 'toys/../x', 'toys slack', 'toys/__proto__', 'constructor/slack', `${'t'.repeat(41)}/slack`, `toys/${'c'.repeat(81)}`, '<b>/x', {}, ['toys/slack']]
    for (const id of malformed) {
      // Alone, it leaves the shape with nothing to draw.
      const alone = readShape(art({ art: id }))
      expect(alone.node.kind, String(id)).toBe('roundedBox')
      expect(alone.warnings).toHaveLength(1)
      expect(alone.warnings[0]).toMatch(/^Shape "a": "art" was .*, not the id of an artwork; drew it as a rounded box instead\.$/)
      // Next to artwork of the shape's own, it is dropped and the shape stays as it is.
      const beside = readShape(art({ art: id, artSvg: ARTWORK }))
      expect(beside.node.kind).toBe('art')
      expect(beside.node).not.toHaveProperty('art')
      expect(beside.warnings).toHaveLength(1)
      expect(beside.warnings[0]).toMatch(/^Shape "a": "art" was .*, not the id of an artwork; ignored\.$/)
    }
  })

  it('falls back on the built-in artwork when the shape\'s own cannot be used', () => {
    const { node, warnings } = readShape(art({ art: 'toys/slack', artSvg: 'not artwork at all' }))
    expect(node).toMatchObject({ kind: 'art', art: 'toys/slack' })
    expect(node).not.toHaveProperty('artSvg')
    expect(warnings).toEqual(['Shape "a": "artSvg" could not be used as artwork (There is no <svg> element); ignored.'])
  })

  it('drops artwork from shapes that are not artwork shapes', () => {
    const { node, warnings } = readShape({ layerId: 'l_1', kind: 'cylinder', label: 'DB', position: { x: 0, z: 0 }, art: 'toys/slack', artSvg: ARTWORK })
    expect(node.kind).toBe('cylinder')
    expect(node).not.toHaveProperty('art')
    expect(node).not.toHaveProperty('artSvg')
    expect(warnings).toEqual([
      'Shape "a": "art" is for artwork shapes, and this is not one; ignored.',
      'Shape "a": "artSvg" is for artwork shapes, and this is not one; ignored.',
    ])
    // A kind this build does not know is a rounded box, whatever it carried.
    const unknown = readShape({ layerId: 'l_1', kind: 'hologram', label: '', position: { x: 0, z: 0 }, artSvg: ARTWORK })
    expect(unknown.node.kind).toBe('roundedBox')
    expect(unknown.node).not.toHaveProperty('artSvg')
  })

  it('holds the shapes of the diagrams inside shapes to the same, and says which diagram', () => {
    const inside = {
      name: 'Inside',
      layers: [{ id: 'l_1', name: 'Layer 1', visible: true, locked: false, color: '#5b8cff' }],
      groundLayerId: 'l_1',
      nodes: {
        own: art({ artSvg: ROBOT }),
        named: art({ art: 'toys/unit-tests', concept: 'unit-tests' }),
        gone: art({ art: 'pictograms-2/slack', concept: 'slack' }),
        hostile: art({ artSvg: '<svg viewBox="0 0 20 20" onload="alert(1)"><script>alert(1)</script><rect width="9" height="9" fill="#f00" onclick="x()"/></svg>' }),
        box: { layerId: 'l_1', kind: 'box', label: '', position: { x: 0, z: 0 }, artSvg: ARTWORK },
      },
      edges: {},
      views: [],
    }
    const { doc, warnings } = expectSound(handwritten({ diagrams: { g_in: inside } }))
    const nodes = doc.diagrams!.g_in.nodes
    expect(nodes.own.artSvg).toBe(PLAIN_ROBOT)
    expect(nodes.named).toMatchObject({ kind: 'art', art: 'toys/unit-tests' })
    expect(nodes.gone.kind).toBe(conceptById('slack')!.kind)
    expect(nodes.hostile.artSvg).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20">\n  <rect width="9" height="9" fill="#ff0000" data-role="body"/>\n</svg>\n',
    )
    expect(nodes.box).not.toHaveProperty('artSvg')
    expect(warnings.filter((w) => !w.includes('filled in the missing'))).toEqual([
      'Shape "gone" in diagram "g_in": the artwork "pictograms-2/slack" is not part of this version of Superglass; drew it as its concept\'s basic shape instead.',
      'Shape "hostile" in diagram "g_in": "artSvg" was rewritten as plain artwork: The "onclick" attribute of a <rect> element is not part of the artwork format and was ignored (and 1 more).',
      'Shape "box" in diagram "g_in": "artSvg" is for artwork shapes, and this is not one; ignored.',
    ])
  })
})

/* ---------------------------------------------------------------- hostile */

describe('parseDocument is not fooled by hostile artwork', () => {
  const FORBIDDEN = /script|onload|onclick|onerror|onfocus|onmouse|href|url\(|style|foreignObject|iframe|image|data:|http|file:|<!|<\?|&|entity|<use|animate|<set|<a\b|<g\b|text|xlink|xml:/i

  /** Whatever the text, the shape ends up with plain artwork or with none, and nothing of the attack is left. */
  function expectHarmless(text: unknown): NodeItem {
    const { node } = readShape(art({ artSvg: text, concept: 'slack' }))
    if (node.kind === 'art') {
      expect(isPlainArtwork(node.artSvg)).toBe(true)
      // The one address artwork holds is the SVG namespace on its first line.
      expect(node.artSvg!.replace('<svg xmlns="http://www.w3.org/2000/svg" ', '<svg ')).not.toMatch(FORBIDDEN)
    } else {
      expect(node).not.toHaveProperty('artSvg')
    }
    expect(JSON.stringify(node)).not.toMatch(/alert|evil|javascript/)
    return node
  }

  const rect = '<rect x="1" y="1" width="8" height="8" fill="#00ff00"/>'
  const svg = (inner: string, root = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"${root}>${inner}</svg>`

  it('scripts, event handlers and styles never survive', () => {
    const attacks = [
      svg(`<script>alert(1)</script>${rect}`),
      svg(`<script href="https://evil.example/x.js"/>${rect}`),
      svg(`<SCRIPT>alert(1)</SCRIPT>${rect}`),
      svg(rect, ' onload="alert(1)"'),
      svg(rect, ' ONLOAD = \'alert(1)\''),
      svg('<rect x="1" y="1" width="8" height="8" fill="#00ff00" onclick="alert(1)" onmouseover="alert(2)" onfocus=alert(3) />'),
      svg(`<style>rect { fill: url("https://evil.example/x") } @import "https://evil.example/x.css";</style>${rect}`),
      svg('<rect width="8" height="8" style="fill:red;background:url(javascript:alert(1))" fill="#00ff00"/>'),
      svg(`<animate attributeName="href" values="javascript:alert(1)"/><set attributeName="onmouseover" to="alert(1)"/>${rect}`),
      svg(`<foreignObject><iframe src="javascript:alert(1)"></iframe><body onload="alert(1)"/></foreignObject>${rect}`),
      svg(`<a href="javascript:alert(1)">${rect}</a>`),
      svg(`${rect}<text>evil <tspan onclick="alert(1)">text</tspan></text>`),
      svg(`<!-- --><script>alert(1)</script><!-- -->${rect}`),
      svg(`<![CDATA[<script>alert(1)</script>]]>${rect}`),
      svg(`<scr<!-- -->ipt>alert(1)</scr<!-- -->ipt>${rect}`),
      svg(`<rect width="8" height="8" fill="#00ff00"\u0000onclick="alert(1)"/>`),
    ]
    for (const attack of attacks) {
      const node = expectHarmless(attack)
      expect(node.kind, attack).toBe('art')
      expect(node.artSvg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 20 20">\n {2}<rect [^<>]*fill="#00ff00" data-role="body"\/>\n<\/svg>\n$/)
    }
  })

  it('references to anything outside the artwork never survive', () => {
    const attacks = [
      svg(`<image href="https://evil.example/track.png" width="5" height="5"/>${rect}`),
      svg(`<image xlink:href="data:image/svg+xml;base64,PHN2Zy8+" width="5" height="5"/>${rect}`),
      svg(`<use href="https://evil.example/sprite.svg#x"/><use xlink:href="#a"/>${rect}`),
      svg('<rect width="8" height="8" fill="url(https://evil.example/paint.svg#p)"/>'),
      svg('<rect width="8" height="8" fill="#00ff00" stroke="url(#gradient)" filter="url(#f)" mask="url(#m)" clip-path="url(#c)"/>'),
      svg(`<defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient><filter id="f"><feImage href="https://evil.example/x"/></filter></defs>${rect}`),
      svg(`<path d="M0 0 L5 5 url(https://evil.example)" fill="#ff0000"/>${rect}`),
      svg(`<rect width="8" height="8" fill="#00ff00" xmlns:xlink="http://www.w3.org/1999/xlink" xml:base="https://evil.example/"/>`),
      `<?xml version="1.0"?><?xml-stylesheet href="https://evil.example/x.css"?><!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd"><!ENTITY lol "&lol;&lol;">]>${svg(`<rect width="8" height="8" fill="#00ff00" id="&xxe;"/>`)}`,
    ]
    for (const attack of attacks) {
      const node = expectHarmless(attack)
      expect(node.kind, attack).toBe('art')
      expect(parseArtwork(node.artSvg!).artwork!.elements.every((e) => e.tag === 'rect')).toBe(true)
    }
  })

  it('text that is no artwork leaves the shape as its basic shape, with one warning that names it', () => {
    const useless: unknown[] = [
      '',
      'hello',
      '<svg></svg>',
      svg(''),
      svg('<script>alert(1)</script>'),
      '<html><body onload="alert(1)"><svg viewBox="0 0 2 2"><rect width="1" height="1"/></svg></body></html>',
      '<svg viewBox="0 0 99999 20"><rect width="5" height="5"/></svg>',
      svg('<path d="javascript:alert(1)" fill="#ff0000"/>'),
      5,
      true,
      {},
      ['<svg/>'],
    ]
    for (const text of useless) {
      const { node, warnings } = readShape(art({ artSvg: text, concept: 'slack' }))
      expect(node.kind).toBe(conceptById('slack')!.kind)
      expect(node).not.toHaveProperty('artSvg')
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toMatch(/^Shape "a": "artSvg" (could not be used as artwork \(.*\)|was .*, not artwork); drew it as its concept's basic shape instead\.$/)
    }
  })

  it('enormous artwork is refused before it is read, and a great many elements are cut short', () => {
    const big = svg(`<path d="${'M0 0 L5 5 '.repeat(1900)}" fill="#ff0000"/>`.repeat(16))
    expect(big.length).toBeGreaterThan(LIMITS.artwork)
    const refused = readShape(art({ artSvg: big }))
    expect(refused.node.kind).toBe('roundedBox')
    expect(refused.warnings).toEqual([
      `Shape "a": "artSvg" was too large to be artwork (${big.length.toLocaleString('en-US')} characters; the most is 300,000); drew it as a rounded box instead.`,
    ])

    // A path longer than the artwork format allows is dropped; the rest of the picture stays.
    const longPath = readShape(art({ artSvg: svg(`<path d="${'M0 0 L5 5 '.repeat(2500)}" fill="#ff0000"/>${rect}`) }))
    expect(parseArtwork(longPath.node.artSvg!).artwork!.elements.map((e) => e.tag)).toEqual(['rect'])
    expect(longPath.warnings).toHaveLength(1)

    const many = readShape(art({ artSvg: svg(rect.repeat(5000)) }))
    expect(parseArtwork(many.node.artSvg!).artwork!.elements).toHaveLength(60)
    expect(many.warnings).toEqual(['Shape "a": "artSvg" was rewritten as plain artwork: Only the first 60 elements were kept.'])
  })

  it('deep nesting costs nothing and changes nothing', () => {
    const depth = 20_000
    const nested = svg(`${'<g>'.repeat(depth)}${rect}${'</g>'.repeat(depth)}`)
    const { node, warnings } = readShape(art({ artSvg: nested }))
    expect(node.kind).toBe('art')
    expect(isPlainArtwork(node.artSvg)).toBe(true)
    expect(warnings).toEqual(['Shape "a": "artSvg" was rewritten as plain artwork: <g> is not part of the artwork format and was ignored.'])
    expectHarmless(`${'<svg viewBox="0 0 20 20">'.repeat(5000)}${rect}`)
  })

  it('control characters and odd whitespace never reach the artwork that is kept', () => {
    const odd = svg('<path d="M1 1\u000cL9 1\u000bL9 9 L1 9 Z﻿" fill="#00ff00"/><polygon points="1,1\r\n9,1 9,9" fill="#ff0000"/>')
    const { node, warnings } = readShape(art({ artSvg: odd }))
    expect(node.kind).toBe('art')
    // oxlint-disable-next-line no-control-regex -- looking for exactly what must not be there
    expect(node.artSvg).not.toMatch(/[^ -~\n\t]/)
    expect(isPlainArtwork(node.artSvg)).toBe(true)
    expect(node.artSvg).toContain('d="M1 1 L9 1 L9 9 L1 9 Z"')
    expect(warnings).toEqual([])
    // Where it cannot be whitespace it is simply not artwork.
    expect(readShape(art({ artSvg: svg('<path d="M1 1\u0000L9 9\u0007Z" fill="#00ff00"/>') })).node.kind).toBe('roundedBox')
  })

  it('whatever is done to artwork text, the document stays sound', () => {
    const r = random(1122)
    const noise = ['<', '>', '"', "'", '/', '=', '<script>', '</svg>', '<svg ', '<!--', '-->', '<?', '?>', '<!DOCTYPE', ' onload="x"', 'url(#a)', '&lt;', '\u0000', '\n', ' ', '1e999', '-', 'NaN', 'viewBox="0 0 1 1"', 'fill="red"', '🙂']
    let kept = 0
    for (let i = 0; i < 600; i++) {
      let text = r.pick([ARTWORK, SMALL_ARTWORK, ROBOT])
      for (let n = 1 + r.int(4); n > 0; n--) {
        const where = r.int(text.length)
        text = r.int(2) === 0 ? text.slice(0, where) + r.pick(noise) + text.slice(where) : text.slice(0, where) + text.slice(where + 1 + r.int(12))
      }
      if (expectHarmless(text).kind === 'art') kept++
    }
    expect(kept).toBeGreaterThan(300)
  })
})

/* ------------------------------------------------------------------ limits */

describe('parseDocument keeps count of artwork', () => {
  /** Valid artwork of very nearly the given length. */
  const sized = (length: number) => {
    const head = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">\n'
    const tail = '</svg>\n'
    const path = (d: number) => `  <path d="M0 0${' L5 5'.repeat((d - 40) / 5)}" fill="#ff0000"/>\n`
    const paths = Math.ceil((length - head.length - tail.length) / 19_000)
    return head + path(Math.floor((length - head.length - tail.length) / paths)).repeat(paths).replace('fill="#ff0000"', 'fill="#ff0000" data-role="body"') + tail
  }

  it('accepts artwork up to the limit', () => {
    const text = sized(LIMITS.artwork)
    expect(text.length).toBeLessThanOrEqual(LIMITS.artwork)
    expect(text.length).toBeGreaterThan(LIMITS.artwork - 2000)
    const { node, warnings } = readShape(art({ artSvg: text }))
    expect(warnings).toEqual([])
    expect(node.artSvg).toBe(text)
  })

  it('holds what it keeps to the limit, not only what was written', () => {
    // Written tersely, this fits. Written out plainly every stroke names its width, caps and joins, and it does not.
    const lines = '<line x1="0" y1="0" x2="5" y2="5" stroke="#000"/>'.repeat(44)
    const path = `<path d="M0 0${' L5 5'.repeat(3960)}" fill="#f00"/>`
    const text = `<svg viewBox="0 0 40 40">${path.repeat(15)}${lines}</svg>`
    expect(text.length).toBeLessThanOrEqual(LIMITS.artwork)
    expect(serializeArtwork(parseArtwork(text).artwork!).length).toBeGreaterThan(LIMITS.artwork)
    const { node, warnings } = readShape(art({ artSvg: text }))
    expect(node.kind).toBe('roundedBox')
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/^Shape "a": "artSvg" was too large to be artwork \(30\d,\d{3} characters; the most is 300,000\); drew it as a rounded box instead\.$/)
  })

  it('reads a picture that many shapes share once, and the shapes share the text', () => {
    const text = sized(200_000)
    const nodes: Raw = {}
    for (let i = 0; i < 300; i++) nodes[`n_${i}`] = art({ artSvg: text })
    const started = performance.now()
    const { doc, warnings } = parseDocument(handwritten({ nodes }))
    expect(performance.now() - started).toBeLessThan(2000)
    expect(warnings.filter((w) => !w.includes('filled in the missing'))).toEqual([])
    expect(Object.values(doc.nodes).every((node) => node.kind === 'art' && node.artSvg === text)).toBe(true)
  })

  it('refuses a document with more artwork than a file could hold, however it arrives', () => {
    const text = sized(LIMITS.artwork)
    // Half of the shapes in the main diagram and half inside a shape: the allowance is the document's.
    const half = Math.floor(LIMITS.text / text.length / 2)
    const document = (each: number) => {
      const shapes = (): Raw => Object.fromEntries(Array.from({ length: each }, (_, i) => [`n_${i}`, art({ artSvg: text })]))
      const layers = [{ id: 'l_1', name: 'Layer 1', visible: true, locked: false, color: '#5b8cff' }]
      return handwritten({ nodes: shapes(), diagrams: { g_1: { name: 'Inside', layers, groundLayerId: 'l_1', nodes: shapes(), edges: {}, views: [] } } })
    }
    const fits = parseDocument(document(half)).doc
    expect(Object.keys(fits.nodes)).toHaveLength(half)
    expect(Object.values(fits.diagrams!.g_1.nodes).every((node) => node.artSvg === text)).toBe(true)
    expect(() => parseDocument(document(half + 1))).toThrow(DocumentError)
    expect(() => parseDocument(document(half + 1))).toThrow('This diagram has more artwork in its shapes than Superglass can open.')
  })
})

/* -------------------------------------------------------------- round trips */

describe('themed diagrams and artwork shapes survive a round trip', () => {
  /**
   * A diagram as the app builds one in the "toys" theme: concept shapes drawn with the theme's artwork, concept
   * shapes the theme has no artwork for, plain shapes and shapes with artwork of their own, in the main diagram
   * and in two diagrams inside shapes (one inside the other).
   */
  function themed(): ArchDocument {
    const shapes = (prefix: string): Record<string, NodeItem> => {
      const list = [
        createNode({ id: `${prefix}_agent`, layerId: 'l_1', concept: 'always-on-agent', theme: 'toys', x: 0 }),
        createNode({ id: `${prefix}_slack`, layerId: 'l_1', concept: 'slack', theme: 'toys', x: 200, style: { fill: '#ff00ff' }, size: { width: 192 } }),
        createNode({ id: `${prefix}_db`, layerId: 'l_1', concept: 'database', theme: 'toys', x: 400 }),
        createNode({ id: `${prefix}_box`, layerId: 'l_1', label: 'Plain', x: 600 }),
        createNode({ id: `${prefix}_own`, layerId: 'l_1', artSvg: ARTWORK, label: 'Own', x: 800, rotation: 45 }),
        createNode({ id: `${prefix}_both`, layerId: 'l_1', artSvg: PLAIN_ROBOT, label: 'Own robot', x: 1000 }),
      ]
      return Object.fromEntries(list.map((node) => [node.id, node]))
    }
    const inside = (id: string, prefix: string): SubDiagram => ({
      id,
      name: `Inside ${prefix}`,
      layers: [createLayer('Layer 1', 0, 'l_1')],
      groundLayerId: 'l_1',
      nodes: shapes(prefix),
      edges: { e_1: createEdge({ id: 'e_1', source: `${prefix}_agent`, target: `${prefix}_own` }) },
      views: [],
    })
    const doc = createDocument('Toy factory')
    doc.id = 'd_toys'
    doc.settings.shapeTheme = 'toys'
    doc.layers = [createLayer('Layer 1', 0, 'l_1')]
    doc.groundLayerId = 'l_1'
    doc.nodes = shapes('n')
    doc.edges = { e_1: createEdge({ id: 'e_1', source: 'n_agent', target: 'n_own' }) }
    doc.diagrams = { g_a: inside('g_a', 'a'), g_b: inside('g_b', 'b') }
    doc.nodes.n_agent.explodesTo = 'g_a'
    doc.diagrams.g_a.nodes.a_own.explodesTo = 'g_b'
    return doc
  }

  function expectRoundTrip(doc: ArchDocument): void {
    for (const compact of [false, true]) {
      const back = parseDocument(serializeDocument(doc, { compact }))
      expect(back.warnings).toEqual([])
      expect(back.repairs).toBe(0)
      expect(back.doc).toEqual(saved(doc))
    }
  }

  it('the fixture covers artwork: a themed diagram with artwork shapes in the main diagram and inside a shape', () => {
    const doc = themed()
    expect(doc.nodes.n_agent).toMatchObject({ kind: 'art', art: 'toys/always-on-agent' })
    expect(doc.nodes.n_slack).toMatchObject({ kind: 'art', art: 'toys/slack' })
    expect(doc.nodes.n_db.kind).toBe('cylinder')
    expect(doc.nodes.n_own).toMatchObject({ kind: 'art', artSvg: ARTWORK })
    expect(doc.diagrams!.g_b.nodes.b_agent).toMatchObject({ kind: 'art', art: 'toys/always-on-agent' })
    // And so does the complete fixture that every sweep goes through.
    expect(FULL.settings.shapeTheme).not.toBe('classic')
    expect(FULL.nodes.n_art).toMatchObject({ kind: 'art', art: expect.any(String), artSvg: expect.any(String) })
    expect(FULL.diagrams.g_inside.nodes.n_art).toMatchObject({ kind: 'art', art: expect.any(String), artSvg: expect.any(String) })
  })

  it('saved and read back, it is the same document and needs no repairs', () => {
    expectRoundTrip(themed())
    expectRoundTrip(FULL as unknown as ArchDocument)
    const direct = parseDocument(themed())
    expect(direct.warnings).toEqual([])
    expect(direct.doc).toEqual(themed())
  })

  it('the same from inside a shape, and from inside a shape inside that', () => {
    const store = () => useDoc.getState()
    store().setDocument(themed())
    const fromMain = serializeDocument(store().doc)
    expect(store().enterDiagram('n_agent')).toBe(true)
    expect(Object.keys(store().doc.nodes)).toContain('a_own')
    expect(serializeDocument(store().doc)).toBe(fromMain)
    expectRoundTrip(store().doc)
    expect(store().enterDiagram('a_own')).toBe(true)
    expect(store().doc.trail).toHaveLength(2)
    expect(serializeDocument(store().doc)).toBe(fromMain)
    expectRoundTrip(store().doc)
  })

  it('after a switch of theme, in either direction, from wherever it is made', () => {
    const doc = themed()
    const classic = applyShapeTheme(doc, 'classic')
    expect(classic.settings.shapeTheme).toBe('classic')
    expect(classic.nodes.n_agent.kind).toBe('cloud')
    expect(classic.nodes.n_agent).not.toHaveProperty('art')
    expect(classic.diagrams!.g_b.nodes.b_slack).not.toHaveProperty('art')
    // Artwork of a shape's own is not the theme's to change.
    expect(classic.nodes.n_own).toBe(doc.nodes.n_own)
    expectRoundTrip(classic)
    expectRoundTrip(applyShapeTheme(classic, 'toys'))

    const store = () => useDoc.getState()
    store().setDocument(themed())
    store().enterDiagram('n_agent')
    store().setShapeTheme('classic')
    expect(store().doc.nodes.a_agent.kind).toBe('cloud')
    expectRoundTrip(store().doc)
    store().undo()
    expect(store().doc.nodes.a_agent.kind).toBe('art')
    expectRoundTrip(store().doc)
  })

  it('a shape made from artwork as it was drawn comes back with the same artwork, written plainly', () => {
    const doc = themed()
    doc.nodes.n_raw = createNode({ id: 'n_raw', layerId: 'l_1', artSvg: ROBOT, label: 'Robot' })
    doc.diagrams!.g_b.nodes.b_raw = createNode({ id: 'b_raw', layerId: 'l_1', artSvg: ROBOT, label: 'Robot' })
    expect(doc.nodes.n_raw.artSvg).toBe(ROBOT)
    const back = parseDocument(serializeDocument(doc))
    expect(back.warnings).toEqual([])
    expect(back.doc).toEqual(clone(withPlainArtwork(doc)))
    expect(back.doc.nodes.n_raw.artSvg).toBe(PLAIN_ROBOT)
    expect(back.doc.nodes.n_raw.size).toEqual(doc.nodes.n_raw.size)
    // From then on nothing changes.
    expectRoundTrip(back.doc)
  })

  it('a document in a theme this build does not have opens as classic shapes, with a warning for each shape', () => {
    const text = serializeDocument(themed()).replace(/toys/g, 'toys-2')
    const { doc, warnings } = expectSound(text)
    expect(doc.settings.shapeTheme).toBe('toys-2')
    expect(shapeThemeOf(doc)).toBe('classic')
    expect(doc.nodes.n_agent).toEqual({ ...createNode({ id: 'n_agent', layerId: 'l_1', concept: 'always-on-agent', theme: 'classic', x: 0 }), explodesTo: 'g_a' })
    // The colour and the width that were changed went with the artwork they were changes to.
    expect(doc.nodes.n_slack).toEqual(createNode({ id: 'n_slack', layerId: 'l_1', concept: 'slack', theme: 'classic', x: 200 }))
    expect(doc.nodes.n_own).toEqual(themed().nodes.n_own)
    expect(warnings).toHaveLength(6)
    expect(warnings[0]).toBe('Shape "n_agent": the artwork "toys-2/always-on-agent" is not part of this version of Superglass; drew it as its concept\'s basic shape instead.')
    expect(warnings[5]).toBe('Shape "b_slack" in diagram "g_b": the artwork "toys-2/slack" is not part of this version of Superglass; drew it as its concept\'s basic shape instead.')
  })
})

/* ------------------------------------------------------ the parser's own view */

/**
 * Artwork text is not handed to the artwork parser as it comes: the parser's regular expressions take time
 * quadratic in the length of text that nearly matches them, so `parseDocument` first boils the text down to the
 * tags and attributes those expressions would find. These tests hold it to both halves of that: the outcome is
 * the parser's own, and no text keeps it busy.
 */
describe('parseDocument reads artwork text as the artwork parser does, in one walk', () => {
  /** What the artwork parser makes of the text, asked directly: the text to keep, or null, and its complaints. */
  function direct(text: string): { text: string | null; problems: string[] } {
    // The reading by regular expressions alone, without the walk that `parseArtwork` puts in front of it: on text
    // this short it is merely slow where it is slow at all, and it is what the walk has to agree with.
    const { artwork, problems } = readArtwork(text.replace(/[^\S\n\t ]/g, ' '))
    if (!artwork) return { text: null, problems }
    const written = serializeArtwork(artwork)
    // Once is enough: what is written reads back as itself.
    expect(serializeArtwork(readArtwork(written).artwork!)).toBe(written)
    expect(serializeArtwork(parseArtwork(written).artwork!)).toBe(written)
    return { text: written, problems }
  }

  /** The warning `parseDocument` gives for artwork text with these complaints, on a shape with no concept. */
  function expectedWarnings({ text, problems }: ReturnType<typeof direct>): string[] {
    const bare = (sentence: string) => sentence.replace(/\.$/, '')
    if (text === null) return [`Shape "a": "artSvg" could not be used as artwork (${bare(problems[problems.length - 1])}); drew it as a rounded box instead.`]
    if (problems.length === 0) return []
    const more = problems.length > 1 ? ` (and ${problems.length - 1} more)` : ''
    return [`Shape "a": "artSvg" was rewritten as plain artwork: ${bare(problems[0])}${more}.`]
  }

  function expectSameAsParser(text: string): boolean {
    const expected = direct(text)
    const { node, warnings } = readShape(art({ artSvg: text }))
    expect(node.artSvg ?? null, text).toBe(expected.text)
    expect(warnings, text).toEqual(expectedWarnings(expected))
    return expected.text !== null
  }

  it('on artwork as people write it', () => {
    const texts = [
      ROBOT,
      ARTWORK,
      SMALL_ARTWORK,
      `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<!-- drawn by hand -->\n${ROBOT}`,
      '<SVG VIEWBOX="0 0 20 20"><RECT WIDTH="5" HEIGHT="5" FILL="#F00"/></SVG>',
      "<svg viewBox='0 0 20 20'><rect width = '5' height\n=\n'5' fill='#f00'/></svg>",
      '<svg width="40" height="30"><g id="layer"><circle cx="5" cy="5" r="4" fill="#123" stroke="red"/></g><text x="1">hi</text></svg>',
      '<svg viewBox="1 2 20 20" data-height="500" data-label="face"><polyline points="0,0 5,5 9,1" stroke="#000" stroke-width="900"/><ellipse rx="3" ry="2" fill="none"/><line x2="5" y2="5" stroke="#abc" opacity="2"/></svg>',
      '<svg viewBox="0 0 20 20"><rect width="5" height="5" fill="#f00" data-role="accent" data-raise="9"/><rect width="5" height="5" fill="url(#g)" data-role="body" fill-rule="evenodd"/></svg>',
      '<html><svg viewBox="0 0 20 20"><svg viewBox="0 0 5 5"><rect width="5" height="5"/></svg></svg></html>',
    ]
    for (const text of texts) expect(expectSameAsParser(text), text).toBe(true)
  })

  it('on text that is nearly markup, in every way it can go wrong', () => {
    const texts = [
      // The root: the first "<svg" that is closed at all, whatever stands in between.
      '<svg <rect width="5" height="5"/>',
      '<svg viewBox="0 0 20 20" <rect width="5" height="5" fill="#f00"/><circle r="3" fill="#00f"/></svg>',
      '<svg data-x="<" viewBox="0 0 20 20"><rect width="5" height="5"/></svg>',
      '<svg viewBox="<" viewBox="0 0 20 20" width="30<" height=\'40<\'><rect width="5" height="5"/></svg>',
      '<svg viewBox="0 0 20 <!-- --> 20"><rect width="5" height="5"/></svg>',
      '<svg-x viewBox="0 0 20 20"><rect width="5" height="5"/></svg-x>',
      '<svg:svg viewBox="0 0 20 20"><svg:rect width="5" height="5"/><rect width="6" height="6"/></svg:svg>',
      '<svgx viewBox="0 0 20 20"><rect width="5" height="5"/>',
      '<svg_ viewBox="0 0 20 20"><rect width="5" height="5"/>',
      '<svg\nviewBox="0 0 20 20"\n><rect width="5" height="5"/>',
      'no markup <svg', '<svg', '<svg>', '<svg viewBox="0 0 20 20">', '<svg viewBox="0 0 20 20"', '>',
      // Comments and their kin: removed in the parser's order, unclosed ones left alone, and never twice.
      '<svg viewBox="0 0 20 20"><!-- <rect width="5" height="5"/> --><circle r="3"/></svg>',
      '<svg viewBox="0 0 20 20"><!-- <rect width="5" height="5"/><circle r="3"/></svg>',
      '<svg viewBox="0 0 20 20"><re<!-- -->ct width="5" height="5"/></svg>',
      '<svg viewBox="0 0 20 20"><<?x?>!-- --><rect width="5" height="5"/><!-- --></svg>',
      '<svg viewBox="0 0 20 20"><?<rect width="5" height="5"/>?><circle r="3"/><?></svg>',
      '<svg viewBox="0 0 20 20"><!doctype <rect width="5" height="5"/>><circle r="3"/></svg>',
      '<!----><svg viewBox="0 0 20 20"><!--><rect width="5" height="5"/><!-- --><circle r="2"/></svg>',
      '<svg viewBox="0 0 20 20" data-x="<!--"><rect width="5" height="5" id="-->"/><circle r="2"/></svg>',
      // Tag names: where they end, and what follows them.
      '<svg viewBox="0 0 20 20"><rect- width="5" height="5"/><rect: width="5" height="5"/><circle r="2"/></svg>',
      '<svg viewBox="0 0 20 20"><rect-_ width="5" height="5"/><rect_x width="5" height="5"/><a-b_ r="1"/><circle r="2"/></svg>',
      '<svg viewBox="0 0 20 20"><rect-x width="5" height="5"/><rect:y:- width="5"/><a-:b: x="1"/><circle r="2"/></svg>',
      '<svg viewBox="0 0 20 20"><rect width="5" height="5"<circle r="2"/><rect width="5" height="5" </svg>',
      '<svg viewBox="0 0 20 20"><rect width="5" height="5" id="a>b"/><circle r="2" id=\'<\'/><line x2="5" stroke="#000"/></svg>',
      '<svg viewBox="0 0 20 20">< rect width="5" height="5"/><1rect/><rect\twidth="5"\nheight="5"/></svg>',
      // Attributes: what counts as one.
      '<svg viewBox="0 0 20 20"><rect width=5 height="5" fill=#f00 x="1"y="2"z/></svg>',
      '<svg viewBox="0 0 20 20"><rect xwidth="5" width="6" 5height="7" height="8" WIDTH="9"/></svg>',
      '<svg viewBox="0 0 20 20"><rect width="5\' height=\'6" fill="#f00"/><rect width=\'5" height="6\' fill="#00f"/></svg>',
      '<svg viewBox="0 0 20 20"><rect a=b width="5" c="d height="6" e=\'f\' fill="#f00"/></svg>',
      '<svg viewBox="0 0 20 20"><rect width="5" height="6" fill="#f00" x=/><circle r="2" cx="3"//></svg>',
      '<svg viewBox="0 0 20 20"><rect :="1" _a.b-c:d="2" -x="3" .y="4" width="5" height="5"/></svg>',
      '<svg viewBox="0 0 20 20"><rect width="5" height="5" fill="#f00" fill="#00f" width="9"/></svg>',
    ]
    for (const text of texts) expectSameAsParser(text)
  })

  it('on text thrown together at random', () => {
    const r = random(2026)
    const pieces = [
      '<svg', '<SVG', '<svg-x', ' viewBox="0 0 20 20"', " viewBox='0 0 9 9'", ' width="30"', ' height="30"', '>', '/>', '</svg>', '<rect', '<circle', '<path', '<line',
      '<g>', '</g>', '<a-', '<b:', '<script>', ' width="5"', ' height="5"', ' r="3"', ' d="M0 0L5 5 9 1Z"', ' x2="4"', ' fill="#f00"', " stroke='#000'", ' fill="red"',
      ' onclick="x()"', ' data-role="body"', ' opacity="0.5"', '<!--', '-->', '<?', '?>', '<!DOCTYPE', '<!', '<', '>', '"', "'", '=', ' ', '\n', '/', '_', '-', ':', 'x', '1', 'viewBox', 'fill',
    ]
    let artworks = 0
    for (let i = 0; i < 4000; i++) {
      let text = r.int(3) === 0 ? '' : '<svg viewBox="0 0 20 20">'
      for (let n = 2 + r.int(22); n > 0; n--) text += r.pick(pieces)
      if (expectSameAsParser(text)) artworks++
    }
    // Enough of them are artwork for both outcomes to have been compared many times over.
    expect(artworks).toBeGreaterThan(200)

    // And real artwork, damaged a little.
    const noise = ['<', '>', '"', "'", '=', '/', ' ', '<!--', '-->', '<?', '?>', '-', '_', ':', '<svg ', 'x']
    for (let i = 0; i < 1500; i++) {
      let text = r.pick([ARTWORK, SMALL_ARTWORK, ROBOT])
      for (let n = 1 + r.int(5); n > 0; n--) {
        const where = r.int(text.length)
        text = r.int(2) === 0 ? text.slice(0, where) + r.pick(noise) + text.slice(where) : text.slice(0, where) + text.slice(where + 1 + r.int(6))
      }
      expectSameAsParser(text)
    }
  })

  it('takes no time over text made to keep the artwork parser busy', () => {
    // Each of these, at this size, holds the artwork parser itself for between three seconds and three quarters
    // of a minute. Nothing here may come anywhere near that: the bound is generous only so that a busy machine
    // does not fail the test.
    const n = LIMITS.artwork - 100
    const head = '<svg viewBox="0 0 20 20">'
    const traps: Record<string, string> = {
      'comments never closed': '<!--'.repeat(n / 4),
      'processing instructions never closed': '<?'.repeat(n / 2),
      'document types never closed': '<!DOCTYPE'.repeat(n / 9),
      'roots never closed': '<svg'.repeat(n / 4),
      'a long name in the root': `<svg viewBox="0 0 20 20" ${'a'.repeat(n)}>`,
      'a long name in an element': `${head}<rect ${'a'.repeat(n)}/></svg>`,
      'a tag name full of word boundaries, never closed': `${head}<a${'-a'.repeat(n / 2)}`,
      'many tags never closed': `${head}${'<a-b-c-d-e-f '.repeat(n / 13)}`,
      'names and equals signs without values': `${head}<rect ${'a= '.repeat(n / 3)}/></svg>`,
      'quotes never closed': `${head}<rect ${'a="'.repeat(n / 6)}${"b='".repeat(n / 6)}/></svg>`,
      'a name before a long run of spaces': `${head}<rect a${' '.repeat(n)}/></svg>`,
      'deep nesting': `${head}${'<g>'.repeat(n / 7)}<rect width="5" height="5"/>${'</g>'.repeat(n / 7)}</svg>`,
      'a great many elements': `${head}${'<rect width="5" height="5"/>'.repeat(n / 28)}</svg>`,
      'a great many refused elements': `${head}${'<x-y z="1"/>'.repeat(n / 12)}</svg>`,
    }
    for (const [name, text] of Object.entries(traps)) {
      expect(text.length, name).toBeLessThanOrEqual(LIMITS.artwork)
      const started = performance.now()
      const { node } = readShape(art({ artSvg: text }))
      // By the clock: each text is made to keep a pattern busy inside the engine of the language, where a test cannot count.
      expect(performance.now() - started, name).toBeLessThan(1500)
      if (node.kind === 'art') expect(isPlainArtwork(node.artSvg), name).toBe(true)
    }
    // A document full of them: twenty megabytes of traps is read in the time it takes to walk through it.
    const nodes: Raw = {}
    Object.values(traps).forEach((text, i) => {
      for (let copy = 0; copy < 5; copy++) nodes[`n_${i}_${copy}`] = art({ artSvg: `${text}${copy}` })
    })
    const started = performance.now()
    expectSound(handwritten({ nodes }))
    expect(performance.now() - started).toBeLessThan(8000)
  })
})
