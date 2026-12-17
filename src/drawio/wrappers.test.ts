import { describe, expect, it, vi } from 'vitest'
import type { LeftOut } from './kinds'
import { DRAWIO_LIMITS } from './limits'
import { arrow, box, cell, drawn, file, geometry, holdsOfEveryFixture, ONE_PAGE, opened, page, read, refused, wrapped } from './testing/file'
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

  it('keeps a label that names a detail between percent signs as it is written, where the wrapper does not say placeholders 1', async () => {
    for (const says of ['', 'placeholders="0"', 'placeholders="true"']) {
      const answer = await opened(drawn(wrapped('object', `label="%team% api" ${says} team="Payments" id="u"`, shape(0, 0))))
      expect([answer.labels, answer.leftOut]).toEqual([['%team% api'], [{ kind: 'links', count: 1 }]])
      expect(JSON.stringify(answer.doc) + openedSays('plan.drawio', ONE_PAGE, answer.leftOut)).not.toContain('Payments')
    }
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

/** A wrapper that says placeholders 1, with its label, its values and its cell. */
const filled = (id: string, label: string, values: string, inside = shape(0, 0), name = 'object'): string => wrapped(name, `label="${label}" placeholders="1" ${values} id="${id}"`, inside)

/** The marks of an HTML label as an attribute writes them. */
const escaped = (html: string): string => html.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

describe('a draw.io shape whose label is written with placeholders', () => {
  it('shows a name, a type in square brackets and a description, each on its line, in place of the three placeholders', async () => {
    const label = escaped('<font><b>%c4Name%</b></font><div>[%c4Type%]</div><br><div><font>%c4Description%</font></div>')
    const values = 'c4Name="Ledger API" c4Type="Container" c4Description="Settles the invoices of a day"'
    const first = wrapped('object', `placeholders="1" ${values} label="${label}" id="a"`, shape(0, 0, '1', 'html=1;rounded=1;'))
    const second = wrapped('UserObject', `label="${label}" ${values} id="b" placeholders="1"`, shape(0, 200, '1', 'html=1;'))
    const { labels, leftOut } = await opened(drawn(first, second))
    expect(labels).toEqual(Array.from({ length: 2 }, () => 'Ledger API\n[Container]\n\nSettles the invoices of a day'))
    expect(leftOut).toEqual([])
  })

  it('shows the values in the words of a connector', async () => {
    const flow = filled('f', '%does%&#10;[%by%]', 'does="Reads the ledger" by="JSON over HTTPS"', line('a', 'b'))
    const { edges, leftOut } = await opened(drawn(box('a', 'Orders', 0, 0), box('b', 'Billing', 0, 200), flow))
    expect([edges.map((edge) => edge.label), leftOut]).toEqual([['Reads the ledger\n[JSON over HTTPS]'], []])
  })

  it('finds a value on the nearest shape above where the shape has none of its own: a container, a layer and the first cell', async () => {
    const first = wrapped('object', 'label="" site="Harbour" tier="Bronze" id="0"', cell(''))
    const layer = wrapped('object', 'label="Deck" tier="Silver" id="1"', cell('parent="0"'))
    const rack = wrapped('object', 'label="Rack" tier="Gold" id="r"', shape(0, 0))
    const inRack = filled('a', '%tier% at %site%', '', shape(10, 10, 'r'))
    const itsOwn = filled('b', '%tier% at %site%', 'tier="Plain"', shape(10, 80, 'r'))
    const onDeck = filled('c', '%tier% at %site%', '', shape(300, 0))
    const { labels } = await opened(`<mxGraphModel><root>${first}${layer}${rack}${inRack}${itsOwn}${onDeck}</root></mxGraphModel>`)
    expect(labels).toEqual(['Rack', 'Gold at Harbour', 'Plain at Harbour', 'Silver at Harbour'])
  })

  it('reads a value as the label that holds it is read: an HTML label drops the tags of a value, a plain one keeps its marks', async () => {
    const values = `team="${escaped('<i>Payments</i> &amp; <script>hidden()</script>Ledger')}"`
    const { labels } = await opened(drawn(filled('a', '%team% api', values, shape(0, 0, '1', 'html=1;')), filled('b', '%team% api', values, shape(0, 200))))
    expect(labels).toEqual(['Payments & Ledger api', '<i>Payments</i> &amp; <script>hidden()</script>Ledger api'])
  })

  it('cleans a value as the same words of a plain label are cleaned, and counts it the same way', async () => {
    const words = `Pay&#${0x202e};ments&#${0x85};desk &#${0xe0041};end`
    const { labels, leftOut } = await opened(drawn(filled('a', '%team%', `team="${words}"`), box('b', words, 0, 200)))
    const plain = await opened(drawn(box('b', words, 0, 200)))
    expect([labels[0], counted(leftOut)]).toEqual([plain.labels[0], { notRead: 2 * plain.count('notRead') }])
  })

  it('reads a value that names a placeholder, or itself, no second time', async () => {
    const { labels, leftOut } = await opened(drawn(filled('a', '%team% / %echo%', 'team="Payments" echo="%team% %echo% %label%"')))
    expect([labels, leftOut]).toEqual([['Payments / %team% %echo% %label%'], []])
  })

  it('keeps a placeholder that finds no value as written and leaves out a name that draw.io fills in, and counts each such shape once', async () => {
    const { labels, leftOut } = await opened(drawn(filled('a', '%team% %tier% %squad%', 'team="Payments"'), filled('b', 'Sheet %page% of %date%', '', shape(0, 200)), filled('c', '%team%', 'team="Ledger"', shape(0, 400))))
    expect([labels, leftOut]).toEqual([['Payments %tier% %squad%', 'Sheet  of ', 'Ledger'], [{ kind: 'notRead', count: 2 }]])
  })

  it('counts the links and details of a shape whose label shows not all of them, and of a shape above whose value a label shows', async () => {
    const some = filled('a', '%team% api', `team="Payments" ${DETAILS}`)
    const above = wrapped('object', 'label="Rack" tier="Gold" id="r"', shape(0, 200))
    const { labels, leftOut, doc } = await opened(drawn(some, above, filled('b', '%tier%', '', shape(10, 10, 'r'))))
    expect([labels, leftOut]).toEqual([['Payments api', 'Rack', 'Gold'], [{ kind: 'links', count: 2 }]])
    expect(JSON.stringify(doc)).not.toMatch(/quorum|vault|finance|desk|tooltip|placeholders/i)
  })

  it('holds the bounds of a label after the values stand in it: 100 values of 10,000 characters are cut as any label', async () => {
    const long = 'v'.repeat(10_000)
    const values = Array.from({ length: 50 }, (_, at) => `v${at}="${long}"`).join(' ')
    const label = Array.from({ length: 100 }, (_, at) => `%v${at % 50}%`).join(' ')
    const { labels, leftOut } = await opened(drawn(filled('a', label, values), filled('b', '%team%', 'team="Ledger"', shape(0, 200))))
    expect([labels.map((one) => one.length), labels[1], counted(leftOut)]).toEqual([[DRAWIO_LIMITS.labelCharacters, 6], 'Ledger', { links: 1, notRead: 1 }])
  })

  it('holds as many values of a shape as its bound says: a placeholder of one more stays as written, and is counted', async () => {
    const values = Array.from({ length: DRAWIO_LIMITS.valuesOfAShape + 1 }, (_, at) => `v${at}="Value ${at}"`).join(' ')
    const last = DRAWIO_LIMITS.valuesOfAShape
    const { labels, leftOut } = await opened(drawn(filled('a', `%v0% %v${last - 1}% %v${last}%`, values)))
    expect([labels, leftOut]).toEqual([[`Value 0 Value ${last - 1} %v${last}%`], [{ kind: 'links', count: 1 }, { kind: 'notRead', count: 1 }]])
  })

  it('looks up as many placeholders of a file as its bound says: those after them stay as written, and their shape is counted', async () => {
    const each = DRAWIO_LIMITS.placeholders / 10
    const shapes = Array.from({ length: 11 }, (_, at) => filled(`s${at}`, `${'%t%'.repeat(each)}${at}`, 't=""', shape(0, at)))
    const { labels, leftOut } = await opened(drawn(...shapes))
    expect([labels.slice(0, 10), labels[10].slice(0, 9), counted(leftOut)]).toEqual([Array.from({ length: 10 }, (_, at) => `${at}`), '%t%%t%%t%', { links: 1, notRead: 1 }])
  })

  it('counts a shape after the placeholders that are looked up only where its label holds one', async () => {
    const each = DRAWIO_LIMITS.placeholders / 10
    const spent = Array.from({ length: 10 }, (_, at) => filled(`s${at}`, `${'%t%'.repeat(each)}${at}`, 't=""', shape(0, at)))
    const { labels, leftOut } = await opened(drawn(...spent, filled('plain', 'Ledger 50% full', '', shape(0, 20)), filled('named', 'Ledger %t%', '', shape(0, 30))))
    expect([labels.slice(10), leftOut]).toEqual([['Ledger 50% full', 'Ledger %t%'], [{ kind: 'notRead', count: 1 }]])
  })

  it('holds no more bytes of the values of a page than its bound says, and holds them again for the next page', async () => {
    const most = Math.floor(DRAWIO_LIMITS.valueBytesOfAPage / 60_004)
    const heavy = Array.from({ length: most + 1 }, (_, at) => filled(`s${at}`, '%bulk%', `bulk="${at % 10}${'b'.repeat(59_999)}"`, shape(0, at)))
    const { labels, pages } = await opened(file(page(...heavy), page(filled('n', '%own%', 'own="Next page"'))))
    expect([labels[0].length, labels[most - 1].slice(0, 2), labels[most], pages[1].doc.nodes.n1.label]).toEqual([DRAWIO_LIMITS.labelCharacters, `${(most - 1) % 10}b`, '%bulk%', 'Next page'])
  })

  holdsOfEveryFixture()
})
