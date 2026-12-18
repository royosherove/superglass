import { describe, expect, it } from 'vitest'
import { KINDS } from '../model/defaults'
import { notMeantToRun } from '../model/notMeantToRun'
import { arrow, box, cell, drawn, file, geometry, holdsOfEveryFixture, opened, page, refused } from './testing/file'
import { openedSays } from './words'

const ROUNDED = 'rounded=1;whiteSpace=wrap;html=1;'

describe('a draw.io file read into a diagram', () => {
  it('makes one box of one shape: at its place, of its sides, as high as a box usually is, with its label', async () => {
    const { doc, nodes, counts, leftOut } = await opened(drawn(box('a', 'Alpha', 40, 20)))
    expect(nodes).toHaveLength(1)
    expect(nodes[0]).toMatchObject({ id: 'n1', kind: 'box', label: 'Alpha', position: { x: 100, z: 50 }, size: { width: 120, depth: 60, height: KINDS.box.size.height }, layerId: 'l1' })
    expect(doc.layers.map((layer) => layer.id)).toEqual(['l1'])
    expect(doc.groundLayerId).toBe('l1')
    expect(counts).toEqual({ pages: 1, shapes: 1, connectors: 0 })
    expect(leftOut).toEqual([])
  })

  it('names the diagram as the file without its ending and marks it as a picture that is not meant to run', async () => {
    const { doc } = await opened(drawn(box('a', 'Alpha', 0, 0)), 'Our plan.v2.drawio')
    expect(doc.name).toBe('Our plan.v2')
    expect(notMeantToRun(doc)).toBe(true)
  })

  it('joins two boxes by a connector with an arrow at its end and its own words', async () => {
    const { edges, counts } = await opened(drawn(box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0), arrow('c', 'a', 'b', 'edgeStyle=orthogonalEdgeStyle;html=1;', 'sends')))
    expect(edges).toHaveLength(1)
    expect(edges[0]).toMatchObject({ id: 'e1', source: { nodeId: 'n1' }, target: { nodeId: 'n2' }, label: 'sends', style: { arrowEnd: 'arrow', arrowStart: 'none' } })
    expect(counts).toEqual({ pages: 1, shapes: 2, connectors: 1 })
  })

  it('draws a connector with no arrow where the file says none, and takes one from a shape to itself', async () => {
    const { edges, leftOut } = await opened(drawn(box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0), arrow('c', 'a', 'b', 'endArrow=none;'), arrow('d', 'a', 'a')))
    expect(edges.map((edge) => [edge.source.nodeId, edge.target.nodeId, edge.style.arrowEnd])).toEqual([
      ['n1', 'n2', 'none'],
      ['n1', 'n1', 'arrow'],
    ])
    expect(leftOut).toEqual([])
  })

  it('draws a rounded shape as a rounded box, an ellipse as an ellipse and a rhombus as a diamond', async () => {
    const { nodes, leftOut } = await opened(
      drawn(box('a', 'Alpha', 0, 0, ROUNDED), box('b', 'Beta', 0, 100, 'ellipse;whiteSpace=wrap;html=1;'), box('c', 'Gamma', 0, 200, 'shape=doubleEllipse;'), box('d', 'Delta', 0, 300, 'rhombus;html=1;'), box('e', 'Epsilon', 0, 400, 'rounded=0;')),
    )
    expect(nodes.map((node) => node.kind)).toEqual(['roundedBox', 'ellipse', 'ellipse', 'diamond', 'box'])
    expect(leftOut).toEqual([])
  })

  it('stands a shape of a container where it was drawn: the corners of its parents add up, a child of a child too', async () => {
    const { nodes } = await opened(drawn(box('a', 'Outer', 100, 200, 'swimlane;'), box('b', 'Inner', 10, 20, '', 'a'), box('c', 'Innermost', 1, 2, '', 'b')))
    expect(nodes.map((node) => [node.label, node.position.x, node.position.z])).toEqual([
      ['Outer', 160, 230],
      ['Inner', 170, 250],
      ['Innermost', 171, 252],
    ])
  })

  it('keeps of an HTML label its words: tags dropped, a br a line break, a reference read once', async () => {
    const html = '&lt;div&gt;Alpha&lt;br&gt;&lt;b&gt;Beta&lt;/b&gt; &amp;amp; Gamma&amp;nbsp;&amp;lt;i&amp;gt; &amp;quot;x&amp;quot;&amp;apos;&lt;/div&gt;'
    const { labels } = await opened(drawn(box('a', html, 0, 0, 'html=1;'), box('b', 'Alpha &lt;b&gt; &amp;amp;', 0, 100)))
    expect(labels).toEqual(['Alpha\nBeta & Gamma <i> "x"\'', 'Alpha <b> &amp;'])
  })

  it('keeps a plain label of two lines by each writing of the line feed, and one of three lines', async () => {
    const { labels, leftOut } = await opened(drawn(box('a', 'Alpha&#xa;Beta', 0, 0), box('b', 'Alpha&#10;Beta', 0, 100), box('c', 'Alpha&#xA;Beta', 0, 200), box('d', 'Alpha&#10;Beta&#10;Gamma', 0, 300)))
    expect(labels).toEqual(['Alpha\nBeta', 'Alpha\nBeta', 'Alpha\nBeta', 'Alpha\nBeta\nGamma'])
    expect(leftOut).toEqual([])
  })

  it('reads a carriage return and a line feed as one line break, a tab as a tab and a character of four bytes by its number', async () => {
    const { labels, leftOut } = await opened(drawn(box('a', 'Alpha&#13;&#10;Beta&#9;Gamma', 0, 0), box('b', 'Alpha&#x1F600;', 0, 100)))
    expect(labels).toEqual(['Alpha\nBeta\tGamma', `Alpha${String.fromCodePoint(0x1f600)}`])
    expect(leftOut).toEqual([])
  })

  it('keeps a label with a numbered reference to no character without it, and counts it', async () => {
    const { labels, count } = await opened(drawn(box('a', 'Alpha&#0;Beta', 0, 0)))
    expect(labels).toEqual(['AlphaBeta'])
    expect(count('notRead')).toBe(1)
  })

  it('keeps of an HTML label whose tags are written by numbered references its words', async () => {
    const { labels, leftOut } = await opened(drawn(box('a', '&#60;div&#62;Alpha&#60;br&#62;&#x3C;b&#x3E;Beta&#60;/b&#62;&#60;/div&#62;', 0, 0, 'html=1;')))
    expect(labels).toEqual(['Alpha\nBeta'])
    expect(leftOut).toEqual([])
  })

  it('carries a label of two lines on a connector as on a shape, and finds a cell by an id that is written with a numbered reference', async () => {
    const { edges, leftOut } = await opened(drawn(box('p&#65;', 'Alpha', 0, 0), box('b', 'Beta', 0, 100), arrow('e', 'pA', 'b', '', 'Gamma&#10;Delta')))
    expect(edges.map((edge) => edge.label)).toEqual(['Gamma\nDelta'])
    expect(leftOut).toEqual([])
  })

  it('leaves out a connector that ends on no shape: a loose one, one on a group and one on a layer', async () => {
    const group = cell('id="g" style="group" vertex="1" parent="1"', geometry(0, 0))
    const loose = cell('id="x" edge="1" parent="1" source="a"', '<mxGeometry relative="1" as="geometry"/>')
    const { edges, count, leftOut } = await opened(drawn(box('a', 'Alpha', 0, 0), group, loose, arrow('y', 'a', 'g'), arrow('z', '1', 'a')))
    expect(edges).toEqual([])
    expect(count('looseConnectors')).toBe(3)
    expect(leftOut).toEqual([
      { kind: 'looseConnectors', count: 3 },
      { kind: 'merged', count: 1 },
    ])
  })

  it('makes no shape of a group and stands its children at their added places', async () => {
    const group = cell('id="g" style="group" vertex="1" parent="1"', geometry(300, 400))
    const { nodes, count } = await opened(drawn(group, box('a', 'Alpha', 10, 20, '', 'g')))
    expect(nodes.map((node) => [node.position.x, node.position.z])).toEqual([[370, 450]])
    expect(count('merged')).toBe(1)
  })

  it('counts under its kind what it does not carry: a link, a picture, an icon, another outline, what is hidden, a label of a connector, and a connector on a hidden layer between two shapes that show; a second layer and a hidden layer are layers of the diagram, with what lies on them', async () => {
    const wrapped = `<UserObject label="Wrapped" link="https://wrapped.example/" id="u">${box('', '', 0, 500)}</UserObject><object label="Also" id="o">${box('', '', 0, 600)}</object>`
    const picture = box('p', 'Photo', 0, 100, 'shape=image;image=https://pictures.example/cat.png;')
    const worded = box('q', 'Snap', 200, 100, 'image;image=data:image/png,AAAA;')
    const icon = box('i', 'Bucket', 0, 200, 'shape=mxgraph.floorplan.table;')
    const other = box('t', 'Tube', 0, 300, 'shape=trapezoid;')
    const hidden = cell('id="h" value="Hush" vertex="1" parent="1" visible="0"', geometry(0, 400))
    const under = box('k', 'Kept under', 5, 5, '', 'h')
    const secondLayer = '<mxCell id="2" value="Second" parent="0"/>'
    const hiddenLayer = '<mxCell id="3" parent="0" visible="0"/>'
    const onHidden = box('m', 'Muted', 0, 700, '', '3') + cell('id="n" edge="1" parent="3" source="a" target="b"')
    const onSecond = box('b', 'Beta', 200, 0, '', '2')
    const labelCell = cell('id="l" value="said" style="edgeLabel;" vertex="1" connectable="0" parent="e"', '<mxGeometry relative="1" as="geometry"/>')
    const answer = await opened(drawn(box('a', 'Alpha', 0, 0), secondLayer, hiddenLayer, onSecond, arrow('e', 'a', 'b'), labelCell, wrapped, picture, worded, icon, other, hidden, under, onHidden))
    expect(answer.nodes.map((node) => [node.label, node.kind])).toEqual([
      ['Alpha', 'box'],
      ['Beta', 'box'],
      ['Wrapped', 'box'],
      ['Also', 'box'],
      ['Photo', 'box'],
      ['Snap', 'box'],
      ['Bucket', 'box'],
      ['Tube', 'box'],
      ['Muted', 'box'],
    ])
    expect(answer.doc.layers.map((layer) => [layer.id, layer.name, layer.visible])).toEqual([
      ['l1', 'Layer 1', true],
      ['l2', 'Second', true],
      ['l3', 'Layer 3', false],
    ])
    expect(answer.nodes.filter((node) => node.layerId !== 'l1').map((node) => [node.label, node.layerId])).toEqual([
      ['Beta', 'l2'],
      ['Muted', 'l3'],
    ])
    expect(answer.edges.map((edge) => edge.label)).toEqual(['said'])
    expect(Object.fromEntries(answer.leftOut.map((one) => [one.kind, one.count]))).toEqual({ notRead: 3, pictures: 2, icons: 1, otherShapes: 1, links: 1 })
    expect(answer.leftOut.map((one) => one.kind)).toEqual(['notRead', 'pictures', 'icons', 'otherShapes', 'links'])
    expect(JSON.stringify(answer.doc)).not.toMatch(/example|png|https|data:/)
  })

  it('counts a first cell that is itself a shape, which is not drawn, and words that stand in a cell', async () => {
    const first = cell('id="0" value="Ground" vertex="1"', geometry(0, 0))
    const shaped = await opened(`<mxGraphModel><root>${first}<mxCell id="1" parent="0"/>${box('a', 'Alpha', 0, 0)}</root></mxGraphModel>`)
    expect([shaped.labels, shaped.leftOut]).toEqual([['Alpha'], [{ kind: 'notRead', count: 1 }]])
    const worded = await opened(drawn(box('a', 'Alpha', 0, 0), cell('id="g" style="group" vertex="1" parent="1"', 'Beta')))
    expect([worded.labels, worded.count('notRead')]).toEqual([['Alpha'], 1])
  })

  it('counts a style only where it sets a look that a person would miss', async () => {
    const usual = 'rounded=1;whiteSpace=wrap;html=1;fillColor=#dae8fc;strokeColor=#6c8ebf;fontSize=14;fontColor=#333333;shadow=0;dashed=0;rotation=0;sketch=0;gradientColor=none;'
    const plain = await opened(drawn(box('a', 'Alpha', 0, 0, usual), box('b', 'Beta', 200, 0, usual), arrow('c', 'a', 'b', 'endArrow=classic;startArrow=none;html=1;')))
    expect(plain.leftOut).toEqual([])
    const looks = ['rotation=45;', 'dashed=1;', 'gradientColor=#ffffff;', 'shadow=1;', 'sketch=1;', 'flipH=1;', 'flipV=1;']
    const missed = await opened(drawn(...looks.map((style, at) => box(`s${at}`, 'Alpha', 0, 100 * at, style)), arrow('c', 's0', 's1', 'startArrow=oval;'), arrow('d', 's0', 's1', 'endArrow=block;'), arrow('e', 's0', 's1', 'endArrow=none;')))
    // The seven looks of the shapes: the heads of the two connectors are kept.
    expect(missed.leftOut).toEqual([{ kind: 'styles', count: 7 }])
  })

  it('counts the points that a connector bends at, which it does not read', async () => {
    const bent = cell('id="c" edge="1" parent="1" source="a" target="b"', '<mxGeometry relative="1" as="geometry"><Array as="points"><mxPoint x="1" y="2"/></Array><mxPoint x="3" y="4" as="sourcePoint"/></mxGeometry>')
    const { edges, leftOut } = await opened(drawn(box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0), bent, arrow('d', 'a', 'b')))
    expect(edges).toHaveLength(2)
    expect(leftOut).toEqual([{ kind: 'notRead', count: 1 }])
  })

  it('reads each of several pages into a diagram of its own and says the one that has nothing drawn', async () => {
    const { pages, inFile, notOpened } = await opened(file(page(box('a', 'Alpha', 0, 0)), page(box('b', 'Beta', 0, 0), box('c', 'Gamma', 0, 0)), page()))
    expect(pages.map(({ number, doc, counts }) => [number, Object.values(doc.nodes).map((node) => node.label), counts])).toEqual([
      [1, ['Alpha'], { shapes: 1, connectors: 0 }],
      [2, ['Beta', 'Gamma'], { shapes: 2, connectors: 0 }],
    ])
    expect([inFile, notOpened]).toEqual([3, [{ number: 3, refused: { kind: 'nothingDrawn' } }]])
    expect(openedSays('plan.drawio', { inFile, opened: 2, notOpened }, [])).toBe("Opened 2 of the 3 pages of “plan.drawio” as tabs. Not opened: page 3, which has nothing drawn. The draw.io file stays as it is.")
  })

  it('reads a page that is the whole file', async () => {
    const { labels, counts } = await opened(page(box('a', 'Alpha', 0, 0)))
    expect(labels).toEqual(['Alpha'])
    expect(counts.pages).toBe(1)
  })

  it('opens the second page of a file whose first page has no shape, and refuses a file of which no page has one', async () => {
    const { pages, notOpened } = await opened(file(page(), page(box('a', 'Alpha', 0, 0))))
    expect([pages.map((one) => one.number), notOpened]).toEqual([[2], [{ number: 1, refused: { kind: 'nothingDrawn' } }]])
    expect(await refused(file(page(), page()))).toEqual({ kind: 'nothingDrawn' })
    expect(await refused('<mxfile><diagram/></mxfile>')).toEqual({ kind: 'nothingDrawn' })
  })

  it('refuses what is no draw.io file, and a draw.io file that ends early', async () => {
    expect(await refused('<svg xmlns="http://www.w3.org/2000/svg"><mxfile/></svg>', 'notes.xml')).toEqual({ kind: 'notDrawio' })
    expect(await refused('Alpha, Beta', 'notes.xml')).toEqual({ kind: 'notDrawio' })
    expect(await refused('', 'notes.xml')).toEqual({ kind: 'notDrawio' })
    expect(await refused(drawn(box('a', 'Alpha', 0, 0)).slice(0, -12))).toEqual({ kind: 'damaged' })
  })

  holdsOfEveryFixture()
})
