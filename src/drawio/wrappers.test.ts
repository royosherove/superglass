import { describe, expect, it, vi } from 'vitest'
import type { LeftOut } from './kinds'
import { DRAWIO_LIMITS } from './limits'
import { arrow, box, cell, drawn, geometry, holdsOfEveryFixture, ONE_PAGE, opened, read, refused, wrapped } from './testing/file'
import { openedSays } from './words'

/** The cell inside a wrapper as the editor writes it, with no id and no value of its own: a shape at a place. */
const shape = (x: number, y: number, parent = '1', style = ''): string => cell(`style="${style}" vertex="1" parent="${parent}"`, geometry(x, y))

/** The cell inside a wrapper that is a connector. */
const line = (source: string, target: string): string => cell(`edge="1" parent="1" source="${source}" target="${target}"`, '<mxGeometry relative="1" as="geometry"/>')

const counted = (leftOut: readonly LeftOut[]): Record<string, number> => Object.fromEntries(leftOut.map((one) => [one.kind, one.count]))

const DETAILS = 'link="https://quorum.example/vault" tooltip="Finance desk"'

describe('a draw.io file whose shapes carry a link or details', () => {
  it('reads a shape inside a UserObject or an object by the id and the label of that element', async () => {
    const { nodes, counts, leftOut } = await opened(drawn(wrapped('UserObject', 'label="Billing" id="u"', shape(40, 20)), wrapped('object', 'label="Ledger" id="o"', shape(240, 20, '1', 'ellipse;'))))
    expect(nodes.map((node) => [node.label, node.kind, node.position, node.size.width, node.size.depth])).toEqual([
      ['Billing', 'box', { x: 100, z: 50 }, 120, 60],
      ['Ledger', 'ellipse', { x: 300, z: 50 }, 120, 60],
    ])
    expect(counts).toEqual({ pages: 1, shapes: 2, connectors: 0 })
    expect(leftOut).toEqual([])
  })

  it('joins a connector to a wrapped shape and reads a wrapped connector with its words', async () => {
    const { edges, counts, leftOut } = await opened(drawn(box('a', 'Orders', 0, 0), wrapped('UserObject', 'label="Billing" id="u"', shape(200, 0)), arrow('e', 'a', 'u'), wrapped('object', 'label="settles" id="f"', line('u', 'a'))))
    expect(edges.map((edge) => [edge.source.nodeId, edge.target.nodeId, edge.label ?? ''])).toEqual([
      ['n1', 'n2', ''],
      ['n2', 'n1', 'settles'],
    ])
    expect(counts).toEqual({ pages: 1, shapes: 2, connectors: 2 })
    expect(leftOut).toEqual([])
  })

  it('stands a child of a wrapped shape at its added place', async () => {
    const { nodes, leftOut } = await opened(drawn(wrapped('UserObject', 'label="Vault" id="u"', shape(300, 400)), box('b', 'Inside', 10, 20, '', 'u')))
    expect(nodes.map((node) => [node.label, node.position])).toEqual([
      ['Vault', { x: 360, z: 430 }],
      ['Inside', { x: 370, z: 450 }],
    ])
    expect(leftOut).toEqual([])
  })

  it('keeps the words of an HTML label of a wrapper and a line break written as a numbered reference', async () => {
    const html = wrapped('UserObject', 'label="&lt;b&gt;Bold&lt;/b&gt; words" id="u"', shape(0, 0, '1', 'html=1;'))
    const { labels, leftOut } = await opened(drawn(html, wrapped('object', 'label="Upper&#10;Lower" id="o"', shape(0, 100))))
    expect([labels, leftOut]).toEqual([['Bold words', 'Upper\nLower'], []])
  })

  it('reads a wrapped first cell and a wrapped layer as any first cell and layer, and counts the details of each', async () => {
    const shapes = box('a', 'Orders', 0, 0) + box('b', 'Billing', 0, 100, '', '2')
    const first = wrapped('object', 'label="" squad="Quorum" id="0"', cell(''))
    const layer = wrapped('UserObject', 'label="Lower deck" tooltip="Finance desk" id="1"', cell('parent="0"'))
    const second = wrapped('object', 'label="Upper deck" id="2"', cell('parent="0"'))
    const answer = await opened(`<mxGraphModel><root>${first}${layer}${second}${shapes}</root></mxGraphModel>`)
    const plain = await opened(`<mxGraphModel><root><mxCell id="0"/><mxCell id="1" value="Lower deck" parent="0"/><mxCell id="2" value="Upper deck" parent="0"/>${shapes}</root></mxGraphModel>`)
    expect([answer.labels, answer.nodes.map((node) => node.position), answer.doc.layers]).toEqual([['Orders', 'Billing'], plain.nodes.map((node) => node.position), plain.doc.layers])
    expect(counted(answer.leftOut)).toEqual({ ...counted(plain.leftOut), links: 2 })
  })

  it('counts the links and details of a wrapper once, however many it has, and none for an id and a label alone', async () => {
    const many = wrapped('UserObject', `label="Billing" ${DETAILS} tags="zephyr" squad="Quorum" id="u"`, shape(0, 0))
    const flow = wrapped('object', 'label="settles" link="https://quorum.example/flow" id="f"', line('u', 'o'))
    const { labels, edges, leftOut } = await opened(drawn(many, wrapped('object', 'label="Ledger" id="o"', shape(0, 100)), flow))
    expect([labels, edges.length, leftOut]).toEqual([['Billing', 'Ledger'], 1, [{ kind: 'links', count: 2 }]])
    expect(openedSays('plan.drawio', ONE_PAGE, leftOut)).toContain(' Left out: links and details of 2 shapes.')
    expect(openedSays('plan.drawio', ONE_PAGE, (await opened(drawn(many))).leftOut)).toContain(' Left out: links and details of 1 shape.')
    // A shape that is not drawn because it is hidden is counted as any hidden shape is, and its details beside it.
    const hidden = 'vertex="1" parent="1" visible="0"'
    const wrappedHidden = await opened(drawn(box('a', 'Orders', 0, 0), wrapped('object', `label="Hush" ${DETAILS} id="h"`, cell(hidden, geometry(0, 100)))))
    const plainHidden = await opened(drawn(box('a', 'Orders', 0, 0), cell(`id="h" value="Hush" ${hidden}`, geometry(0, 100))))
    expect([wrappedHidden.labels, counted(wrappedHidden.leftOut)]).toEqual([['Orders'], { ...counted(plainHidden.leftOut), links: 1 }])
  })

  it('keeps no word of a link, a tooltip or another detail, and no name of a detail, in the diagram or in the sentence', async () => {
    const details = `${DETAILS} tags="zephyr" placeholders="1" squad="Payments" runbook="data:text/plain,Mallow"`
    const answer = await opened(drawn(wrapped('UserObject', `label="Billing" ${details} id="u"`, shape(0, 0)), wrapped('object', `label="settles" ${details} id="f"`, line('u', 'u'))))
    expect([answer.labels, answer.edges.map((edge) => edge.label)]).toEqual([['Billing'], ['settles']])
    const out = JSON.stringify(answer.doc) + openedSays('plan.drawio', ONE_PAGE, answer.leftOut)
    expect(out).not.toMatch(/quorum|example|vault|https|finance|desk|zephyr|payments|mallow|tooltip|"tags|placeholders|squad|runbook|data:/i)
  })

  it('keeps a label that names a detail between per cent signs as it is written', async () => {
    const answer = await opened(drawn(wrapped('object', 'label="%team% api" placeholders="1" team="Payments" id="u"', shape(0, 0))))
    expect([answer.labels, answer.leftOut]).toEqual([['%team% api'], [{ kind: 'links', count: 1 }]])
    expect(JSON.stringify(answer.doc) + openedSays('plan.drawio', ONE_PAGE, answer.leftOut)).not.toContain('Payments')
  })

  it('counts a wrapper with no cell once, with words in it or without, and a connector to its id ends on no shape', async () => {
    const answer = await opened(drawn(box('a', 'Orders', 0, 0), wrapped('UserObject', `label="Billing" ${DETAILS} id="u"`), wrapped('object', 'label="Ledger" id="o"', 'Vault'), arrow('e', 'a', 'u')))
    expect([answer.labels, answer.edges.length, counted(answer.leftOut)]).toEqual([['Orders'], 0, { notRead: 2, looseConnectors: 1 }])
  })

  it('counts a wrapper inside a wrapper and a second cell in one wrapper once each', async () => {
    const inner = wrapped('UserObject', 'label="Inner" id="v"', shape(0, 100))
    const nested = await opened(drawn(box('a', 'Orders', 0, 0), wrapped('object', 'label="Outer" id="u"', inner)))
    expect([nested.labels, nested.leftOut]).toEqual([['Orders'], [{ kind: 'notRead', count: 1 }]])
    const twice = await opened(drawn(wrapped('UserObject', 'label="Billing" id="u"', shape(0, 0) + shape(0, 100))))
    expect([twice.labels, twice.nodes[0].position, twice.leftOut]).toEqual([['Billing'], { x: 60, z: 30 }, [{ kind: 'notRead', count: 1 }]])
  })

  it('reads a wrapper with no id as a shape that nothing names, and the first of two cells with one id', async () => {
    const unnamed = await opened(drawn(wrapped('object', 'label="Billing"', shape(0, 0))))
    expect([unnamed.labels, unnamed.leftOut]).toEqual([['Billing'], []])
    const second = wrapped('UserObject', `label="Billing" ${DETAILS} id="u"`, shape(0, 100))
    const after = await opened(drawn(box('u', 'Orders', 0, 0), second, box('b', 'Inside', 10, 10, '', 'u')))
    expect([after.labels, after.nodes[1].position, after.leftOut]).toEqual([['Orders', 'Inside'], { x: 70, z: 40 }, [{ kind: 'notRead', count: 1 }]])
    const before = await opened(drawn(wrapped('object', 'label="Billing" id="u"', shape(0, 100)), box('u', 'Orders', 0, 0), box('b', 'Inside', 10, 10, '', 'u')))
    expect([before.labels, before.nodes[1].position, before.leftOut]).toEqual([['Billing', 'Inside'], { x: 70, z: 140 }, [{ kind: 'notRead', count: 1 }]])
  })

  it('does not read a wrapper inside a cell, inside a geometry or beside the root, nor one spelled in other capitals', async () => {
    const inCell = cell('id="a" value="Orders" vertex="1" parent="1"', geometry(0, 0) + wrapped('object', 'label="Ledger" id="o"', shape(0, 100)))
    const inGeometry = cell('id="b" value="Billing" vertex="1" parent="1"', `<mxGeometry x="0" y="200" width="120" height="60" as="geometry">${wrapped('UserObject', 'label="Vault" id="v"', shape(0, 300))}</mxGeometry>`)
    const capitals = wrapped('userobject', 'label="Quay" id="q"', shape(0, 400)) + wrapped('Object', 'label="Mallow" id="m"', shape(0, 500))
    const answer = await opened(`<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${inCell}${inGeometry}${capitals}</root>${wrapped('object', 'label="Zephyr" id="z"', shape(0, 600))}</mxGraphModel>`)
    expect([answer.labels, answer.leftOut]).toEqual([['Orders', 'Billing'], [{ kind: 'notRead', count: 4 }]])
  })

  it('does not read an id or a value that the cell inside a wrapper writes, and counts each that is not empty', async () => {
    const own = cell('id="inner" value="Vault" vertex="1" parent="1"', geometry(0, 0))
    const answer = await opened(drawn(wrapped('UserObject', 'label="Billing" id="u"', own), box('b', 'Inside', 10, 10, '', 'u'), arrow('e', 'inner', 'b')))
    expect([answer.labels, answer.nodes[1].position, answer.edges.length, counted(answer.leftOut)]).toEqual([['Billing', 'Inside'], { x: 70, z: 40 }, 0, { notRead: 2, looseConnectors: 1 }])
  })

  it('keeps no word of a wrapper in the cell or the wrapper after it', async () => {
    const cells = [wrapped('UserObject', `label="Billing" ${DETAILS} id="u"`), wrapped('object', 'id="o"', shape(0, 0)), wrapped('object', `label="Ledger" ${DETAILS} id="p"`, shape(0, 100)), cell('vertex="1" parent="1"', geometry(0, 200))]
    const answer = await opened(drawn(...cells, arrow('e', 'u', 'o')))
    expect([answer.labels, answer.edges.length, counted(answer.leftOut)]).toEqual([['', 'Ledger', ''], 0, { notRead: 1, links: 1, looseConnectors: 1 }])
  })

  it('counts a wrapped first cell that is a shape once, and words in the cell inside a wrapper once', async () => {
    const first = wrapped('object', 'label="Ground" id="0"', cell('vertex="1"', geometry(0, 0)))
    const shaped = await opened(`<mxGraphModel><root>${first}<mxCell id="1" parent="0"/>${box('a', 'Orders', 0, 0)}</root></mxGraphModel>`)
    expect([shaped.labels, shaped.leftOut]).toEqual([['Orders'], [{ kind: 'notRead', count: 1 }]])
    const worded = await opened(drawn(box('a', 'Orders', 0, 0), wrapped('UserObject', 'label="Billing" id="g"', cell('style="group" vertex="1" parent="1"', 'Vault'))))
    expect([worded.labels, worded.count('notRead')]).toEqual([['Orders'], 1])
  })

  it('refuses one wrapped shape more than a file may have, with the counts of the whole file', async () => {
    const shapes = Array.from({ length: DRAWIO_LIMITS.ofEach + 1 }, (_, at) => wrapped('object', `label="" id="s${at}"`, shape(at, 0)))
    expect(await refused(drawn(...shapes, arrow('e', 's0', 's1')))).toEqual({ kind: 'tooMany', shapes: DRAWIO_LIMITS.ofEach + 1, connectors: 1 })
  })

  it('holds no more ids than a file may have of each for 30,000 wrappers with a cell and 30,000 with none', async () => {
    const kept = vi.spyOn(Map.prototype, 'set')
    const cells = Array.from({ length: 30_000 }, (_, at) => wrapped('object', `id="x${at}"`, cell('parent="1"')) + wrapped('UserObject', `id="xn${at}"`))
    await read(drawn(...cells))
    const ids = new Set(kept.mock.calls.map(([key]) => key).filter((key) => typeof key === 'string' && key.startsWith('x')))
    kept.mockRestore()
    expect(ids.size).toBe(DRAWIO_LIMITS.ofEach)
  })

  it('takes an id and the name of a detail that an object has of itself as a word like any other', async () => {
    const own = ['__proto__', 'constructor', 'toString']
    const before = Object.getOwnPropertyNames(Object.prototype)
    const shapes = own.map((id, at) => wrapped('UserObject', `label="Item ${at}" ${own.map((name) => `${name}="Quorum"`).join(' ')} id="${id}"`, shape(0, 100 * at)))
    const { doc, labels, edges, leftOut } = await opened(drawn(...shapes, arrow('e', '__proto__', 'constructor'), arrow('g', 'toString', '__proto__')))
    expect([labels, edges.map((edge) => [edge.source.nodeId, edge.target.nodeId]), leftOut]).toEqual([
      ['Item 0', 'Item 1', 'Item 2'],
      [
        ['n1', 'n2'],
        ['n3', 'n1'],
      ],
      [{ kind: 'links', count: 3 }],
    ])
    expect(JSON.stringify(doc)).not.toMatch(/__proto__|constructor|toString|Quorum/)
    expect(Object.getOwnPropertyNames(Object.prototype)).toEqual(before)
  })

  it('counts a detail that one wrapper says 10,000 times once', async () => {
    const said = Array.from({ length: 10_000 }, () => 'tooltip="Finance desk"').join(' ')
    const { labels, leftOut } = await opened(drawn(wrapped('UserObject', `label="Billing" ${said} id="u"`, shape(0, 0))))
    expect([labels, leftOut]).toEqual([['Billing'], [{ kind: 'links', count: 1 }]])
  })

  holdsOfEveryFixture()
})
