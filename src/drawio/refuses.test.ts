import { describe, expect, it } from 'vitest'
import { arrow, box, bytesOf, cell, drawn, geometry, holdsOfEveryFixture, opened, page, refused, wrapped } from './testing/file'

const mark = (...codes: number[]): string => String.fromCodePoint(...codes)

/** A file with one value written as these bytes, which are no UTF-8, where a row says. */
function withBytes(text: string, at: string, bytes: number[]): Uint8Array {
  const [before, after] = text.split(at)
  return Uint8Array.from([...bytesOf(before), ...bytes, ...bytesOf(after)])
}
const NOT_UTF8 = [0xc3, 0x28, 0xff]

describe('a draw.io file in a form that is not read as it is written', () => {
  it('refuses a file with a document type, and one that names an entity that it declares', async () => {
    expect(await refused(`<!DOCTYPE mxfile [<!ENTITY more "Alpha">]>${drawn(box('a', '&more;', 0, 0))}`)).toEqual({ kind: 'notDrawio' })
    expect(await refused(`<mxfile><!DOCTYPE mxfile [<!ENTITY more "Alpha">]><diagram>${page(box('a', 'Alpha', 0, 0))}</diagram></mxfile>`)).toEqual({ kind: 'damaged' })
  })

  it('keeps a label that names an entity without it, and counts it', async () => {
    const { labels, leftOut } = await opened(drawn(box('a', 'Alpha&more;Beta', 0, 0)))
    expect(labels).toEqual(['AlphaBeta'])
    expect(leftOut).toEqual([{ kind: 'notRead', count: 1 }])
  })

  it('refuses a file whose end tag does not match as damaged, and one with an element after its outermost one', async () => {
    expect(await refused(drawn(box('a', 'Alpha', 0, 0)).replace('</root>', '</boot>'))).toEqual({ kind: 'damaged' })
    expect(await refused(`${drawn(box('a', 'Alpha', 0, 0))}<mxfile/>`)).toEqual({ kind: 'damaged' })
  })

  it('reads a file with words after its outermost element, and one that begins with a byte order mark, a declaration and a comment', async () => {
    expect((await opened(`${drawn(box('a', 'Alpha', 0, 0))}\n trailing words`)).labels).toEqual(['Alpha'])
    const marked = Uint8Array.from([0xef, 0xbb, 0xbf, ...bytesOf(`<?xml version="1.0" encoding="UTF-16"?><!-- drawn by hand -->${drawn(box('a', 'Alpha', 0, 0))}`)])
    expect((await opened(marked)).labels).toEqual(['Alpha'])
  })

  it('does not read a label, a style or an id whose bytes are no UTF-8, and counts each', async () => {
    const label = await opened(withBytes(drawn(box('a', 'HERE', 0, 0, 'ellipse;')), 'HERE', NOT_UTF8))
    expect([label.labels, label.nodes[0].kind, label.leftOut]).toEqual([[''], 'ellipse', [{ kind: 'notRead', count: 1 }]])
    const style = await opened(withBytes(drawn(box('a', 'Alpha', 0, 0, 'ellipse;HERE')), 'HERE', NOT_UTF8))
    expect([style.labels, style.nodes[0].kind, style.leftOut]).toEqual([['Alpha'], 'box', [{ kind: 'notRead', count: 1 }]])
    const id = await opened(withBytes(drawn(box('HERE', 'Alpha', 0, 0), box('b', 'Beta', 0, 100), arrow('e', 'b', 'b')), 'HERE', NOT_UTF8))
    expect([id.labels, id.edges.length, id.leftOut]).toEqual([['Alpha', 'Beta'], 1, [{ kind: 'notRead', count: 1 }]])
  })

  it('keeps the ids of a file in a map: an id or a key of a style that an object has of itself is a word like any other', async () => {
    const own = ['__proto__', 'constructor', 'toString', 'hasOwnProperty']
    const shapes = own.map((id, at) => box(id, `Item ${at}`, 0, 100 * at, `${id}=1;${id};`, at === 0 ? '1' : own[at - 1]))
    const { doc, nodes, edges, leftOut } = await opened(drawn(...shapes, arrow('valueOf', '__proto__', 'constructor'), arrow('e', 'toString', 'hasOwnProperty')))
    expect(Object.keys(doc.nodes)).toEqual(['n1', 'n2', 'n3', 'n4'])
    expect(nodes.map((node) => node.position.z)).toEqual([30, 130, 330, 630])
    expect(edges.map((edge) => [edge.id, edge.source.nodeId, edge.target.nodeId])).toEqual([
      ['e1', 'n1', 'n2'],
      ['e2', 'n3', 'n4'],
    ])
    // Each of the first three holds the next and is a zone; the last is another outline.
    expect(nodes.map((node) => node.kind)).toEqual(['zone', 'zone', 'zone', 'box'])
    expect(leftOut).toEqual([
      { kind: 'nowZones', count: 3 },
      { kind: 'otherShapes', count: 1 },
    ])
    expect(JSON.stringify(doc)).not.toMatch(/__proto__|constructor|toString|hasOwnProperty|valueOf/)
  })

  it('reads the first of two cells with one id and of two cells with no parent, and counts the second', async () => {
    const twice = await opened(drawn(box('a', 'First', 0, 0), box('a', 'Again', 0, 100), box('b', 'Beta', 10, 10, '', 'a')))
    expect([twice.labels, twice.nodes[1].position, twice.leftOut]).toEqual([['First', 'Beta'], { x: 70, z: 40 }, [{ kind: 'notRead', count: 1 }]])
    const first = await opened(`<mxGraphModel><root><mxCell id="0"/><mxCell id="9"/><mxCell id="1" parent="0"/>${box('a', 'Alpha', 0, 0)}${box('b', 'Beta', 0, 0, '', '9')}</root></mxGraphModel>`)
    expect([first.labels, first.leftOut]).toEqual([
      ['Alpha', 'Beta'],
      [
        { kind: 'merged', count: 1 },
        { kind: 'notRead', count: 1 },
      ],
    ])
  })

  it('keeps of a label and of the name of a file what a diagram keeps: no control character, and in the name no mark that turns the direction of a text', async () => {
    const named = `Al${mark(0x202e)}pha${mark(0x7)}${mark(0x1b)}[31m`
    const label = `Al${mark(0x202e)}pha${mark(0x7)}Be${mark(0)}&#0;ta${mark(0x9)}end`
    const { doc, labels } = await opened(bytesOf(drawn(cell(`id="a" value="${label}" vertex="1" parent="1"`, geometry(0, 0)))), `${named}${mark(0)}.drawio`)
    expect(doc.name).toBe('Alpha[31m')
    expect(labels).toEqual([`Al${mark(0x202e)}phaBeta${mark(0x9)}end`])
  })

  it('names a diagram of a file whose name shows nothing as a new diagram is named', async () => {
    const { doc } = await opened(drawn(box('a', 'Alpha', 0, 0)), `${mark(0x202e, 0x7)}.drawio`)
    expect(doc.name).toBe('Untitled diagram')
  })

  it('does not read a label or an id of a wrapper whose bytes are no UTF-8, and counts each', async () => {
    const inside = cell('vertex="1" parent="1"', geometry(0, 0))
    const label = await opened(withBytes(drawn(wrapped('UserObject', 'label="HERE" id="u"', inside)), 'HERE', NOT_UTF8))
    expect([label.labels, label.leftOut]).toEqual([[''], [{ kind: 'notRead', count: 1 }]])
    const id = await opened(withBytes(drawn(wrapped('object', 'label="Alpha" id="HERE"', inside), box('b', 'Beta', 0, 100), arrow('e', 'b', 'b')), 'HERE', NOT_UTF8))
    expect([id.labels, id.edges.length, id.leftOut]).toEqual([['Alpha', 'Beta'], 1, [{ kind: 'notRead', count: 1 }]])
  })

  holdsOfEveryFixture()
})
