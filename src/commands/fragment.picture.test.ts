import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

/**
 * A picture at the two doors for outside data: the clipboard takes the pictures a file takes, and no others.
 * Every picture here is asked of BOTH doors, so that the two rules cannot part again unseen.
 */

/** A drawing whose one shape has this picture, whatever the picture is. */
function drawingWith(picture: string): ArchDocument {
  const doc = createDocument('Test')
  doc.nodes.shot = createNode({ id: 'shot', kind: 'image', layerId: doc.layers[0].id, label: 'Screenshot', x: 40, z: 80, imageSrc: picture })
  return doc
}

/** The shape as a file gives it back: saved, then opened. */
function opened(doc: ArchDocument): NodeItem {
  return parseDocument(serializeDocument(doc)).doc.nodes.shot
}

/** The shape as the clipboard gives it back: copied, then pasted. */
function pasted(doc: ArchDocument): NodeItem {
  return parseFragment(serializeFragment(buildFragment(doc, ['shot'], doc.layers[0].id)!))!.nodes[0]
}

describe('the picture of a pasted shape', () => {
  it.each([
    ['a PNG in base64', 'data:image/png;base64,iVBORw0KGgo='],
    ['an SVG in base64', 'data:image/svg+xml;base64,PHN2Zy8+'],
    ['a header written in capitals', 'DATA:IMAGE/PNG;BASE64,iVBORw0KGgo='],
  ])('comes in where a file takes it: %s', (_what, picture) => {
    const doc = drawingWith(picture)
    expect(opened(doc).imageSrc).toBe(picture)
    expect(pasted(doc)).toEqual(doc.nodes.shot)
  })

  it.each([
    ['an SVG written out, not in base64', 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'],
    ['an SVG as utf8 text', 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"/>'],
    ['a header that names no kind of picture', 'data:image/;base64,AAAA'],
    ['a payload that breaks out of an attribute', 'data:image/png;base64,AAAA" onerror="alert(1)'],
    ['an empty payload', 'data:image/png;base64,'],
    ['a page that says it is base64', 'data:text/html;base64,PGI+'],
  ])('is left behind where a file refuses it, and the shape comes in with everything else: %s', (_what, picture) => {
    const doc = drawingWith(picture)
    expect(opened(doc).imageSrc).toBeUndefined()
    const { imageSrc: _refused, ...rest } = doc.nodes.shot
    const shape = pasted(doc)
    expect(shape).not.toHaveProperty('imageSrc')
    expect(shape).toEqual(rest)
  })
})
