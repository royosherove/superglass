import { describe, expect, it } from 'vitest'
import { conceptById, createEdge, createNode } from '../model/defaults'
import type { NodeStyle, ShapeKind } from '../model/types'
import { ourShapeOf } from './ours'
import { arrow, box, cell, drawn, geometry, holdsOfEveryFixture, opened } from './testing/file'

describe('a shape of a draw.io file as the kind of shape that says the same', () => {
  it('draws an outline that a diagram has a shape for as that shape, by the key shape or by the first word, and counts none of them', async () => {
    const outlines: Array<[style: string, kind: string]> = [
      ['', 'box'],
      ['rounded=1;', 'roundedBox'],
      ['shape=rect;', 'box'],
      ['shape=process;rounded=1;', 'roundedBox'],
      ['shape=mxgraph.flowchart.process;', 'box'],
      ['ellipse;', 'ellipse'],
      ['shape=mxgraph.flowchart.start_2;', 'ellipse'],
      ['rhombus;', 'diamond'],
      ['shape=mxgraph.flowchart.decision;', 'diamond'],
      ['shape=hexagon;', 'hexagon'],
      ['shape=parallelogram;', 'parallelogram'],
      ['shape=cylinder3;', 'cylinder'],
      ['shape=cylinder;', 'cylinder'],
      ['shape=datastore;', 'cylinder'],
      ['shape=mxgraph.flowchart.database;', 'cylinder'],
      ['shape=cloud;', 'cloud'],
      ['shape=umlActor;', 'person'],
      ['shape=note;', 'note'],
      ['text;html=1;', 'text'],
      ['swimlane;', 'zone'],
    ]
    const { nodes, leftOut } = await opened(drawn(...outlines.map(([style], at) => box(`s${at}`, `Shape ${at}`, 0, 100 * at, style))))
    expect(nodes.map((node) => node.kind)).toEqual(outlines.map(([, kind]) => kind))
    expect(nodes.map((node) => node.label)).toEqual(outlines.map((_, at) => `Shape ${at}`))
    expect(leftOut).toEqual([])
  })

  it('draws a plain shape with no fill and no line around it as words that stand free, and one with either as a box', async () => {
    const { nodes, leftOut } = await opened(
      drawn(
        box('a', 'Free', 0, 0, 'fillColor=none;strokeColor=none;'),
        box('b', 'Lined', 0, 100, 'fillColor=none;strokeColor=#000000;'),
        box('c', 'Filled', 0, 200, 'rounded=1;fillColor=#ffffff;strokeColor=none;'),
        box('d', 'Round', 0, 300, 'ellipse;fillColor=none;strokeColor=none;'),
      ),
    )
    expect(nodes.map((node) => [node.label, node.kind])).toEqual([
      ['Free', 'text'],
      ['Lined', 'box'],
      ['Filled', 'roundedBox'],
      ['Round', 'ellipse'],
    ])
    expect(leftOut).toEqual([])
  })

  it('draws a shape that other shapes stand on as a zone whatever its outline, with those shapes where they stood on it, and counts it under no kind', async () => {
    const frame = cell('id="f" value="Frame" style="shape=mxgraph.mockup.containers.window;" vertex="1" parent="1"', geometry(100, 100, 400, 300))
    const lane = cell('id="s" value="Lane" style="swimlane;startSize=30;" vertex="1" parent="1"', geometry(600, 100, 200, 300))
    const { nodes, leftOut } = await opened(drawn(frame, box('a', 'Inside', 10, 20, '', 'f'), lane, box('b', 'Step', 40, 50, 'rounded=1;', 's'), box('c', 'Alone', 0, 600, 'shape=mxgraph.mockup.containers.window;')))
    expect(nodes.map((node) => [node.label, node.kind, node.position.x, node.position.z])).toEqual([
      ['Frame', 'zone', 300, 250],
      ['Inside', 'box', 170, 150],
      ['Lane', 'zone', 700, 250],
      ['Step', 'roundedBox', 700, 180],
      ['Alone', 'box', 60, 630],
    ])
    expect(leftOut).toEqual([{ kind: 'icons', count: 1 }])
  })

  it('draws a plain box as a zone where another shape of its layer lies wholly on it, and as a box where one only reaches over it, is of another layer or is as large', async () => {
    const big = (id: string, label: string, x: number, parent = '1'): string => cell(`id="${id}" value="${label}" style="rounded=1;" vertex="1" parent="${parent}"`, geometry(x, 0, 300, 200))
    const { nodes, leftOut } = await opened(
      drawn(
        '<mxCell id="2" parent="0"/>',
        big('a', 'Board', 0),
        box('b', 'Card', 20, 20),
        big('c', 'Crossed', 1000),
        box('d', 'Rim', 1250, 20),
        big('e', 'Elsewhere', 2000, '2'),
        box('f', 'Above', 2020, 20),
        big('g', 'Twice', 3000),
        big('h', 'Same', 3000),
        cell('id="i" value="Tube" style="shape=cylinder;" vertex="1" parent="1"', geometry(4000, 0, 300, 200)),
        box('j', 'On it', 4020, 20),
      ),
    )
    expect(nodes.map((node) => [node.label, node.kind])).toEqual([
      ['Board', 'zone'],
      ['Card', 'box'],
      ['Crossed', 'roundedBox'],
      ['Rim', 'box'],
      ['Elsewhere', 'roundedBox'],
      ['Above', 'box'],
      ['Twice', 'roundedBox'],
      ['Same', 'roundedBox'],
      ['Tube', 'cylinder'],
      ['On it', 'box'],
    ])
    expect(leftOut).toEqual([])
  })

  it('draws a shape as it is where all that stands on it is hidden or a connector', async () => {
    const hidden = cell('id="h" value="Hush" vertex="1" parent="a" visible="0"', geometry(5, 5))
    const { nodes } = await opened(drawn(box('a', 'Alpha', 0, 0), hidden, box('b', 'Beta', 300, 0), cell('id="e" edge="1" parent="a" source="a" target="b"')))
    expect(nodes.map((node) => [node.label, node.kind])).toEqual([
      ['Alpha', 'box'],
      ['Beta', 'box'],
    ])
  })
})

/** The look that a shape of a kind has of itself. */
const own = (kind: ShapeKind): NodeStyle => createNode({ kind, layerId: 'l1' }).style

describe('the colours and the lines of a draw.io file', () => {
  it('keeps of a shape the fill, the line, the colour of its words, bold and slanted words and their size, and leaves what the file does not say as the kind has it', async () => {
    const { nodes, leftOut } = await opened(
      drawn(
        box('a', 'Alpha', 0, 0, 'fillColor=#dae8fc;strokeColor=#6c8ebf;fontColor=#333333;fontStyle=3;fontSize=14;'),
        box('b', 'Beta', 0, 100, 'rounded=1;fillColor=#ABC;fontStyle=0;'),
        box('c', 'Gamma', 0, 200, 'ellipse;html=1;'),
        box('d', 'Delta', 0, 300, 'fillColor=#fff2cc;strokeColor=none;'),
      ),
    )
    expect(nodes.map((node) => node.style)).toEqual([
      { ...own('box'), fill: '#dae8fc', stroke: '#6c8ebf', textColor: '#333333', bold: true, italic: true, fontSize: 14 },
      { ...own('roundedBox'), fill: '#ABC', bold: false, italic: false },
      own('ellipse'),
      { ...own('box'), fill: '#fff2cc', strokeWidth: 0 },
    ])
    expect(leftOut).toEqual([])
  })

  it('keeps a colour only in the form that a diagram takes, # and three or six digits: any other is dropped and counted, and no word of it reaches the diagram', async () => {
    const forms = ['red', 'light-dark(#ffffff,#000000)', '#12345', '#1234567', '#ggg', 'rgb(1,2,3)', 'url(javascript:1)', ' #fff ', '&quot;#fff']
    const { doc, nodes, edges, leftOut } = await opened(
      drawn(...forms.map((form, at) => box(`s${at}`, `Item ${at}`, 0, 100 * at, `fillColor=${form};strokeColor=${form};fontColor=${form};`)), cell('id="e" edge="1" parent="1" source="s0" target="s1" style="strokeColor=red;"')),
    )
    expect(nodes.map((node) => node.style)).toEqual([...forms.slice(0, 7).map(() => own('box')), { ...own('box'), fill: '#fff', stroke: '#fff', textColor: '#fff' }, own('box')])
    expect(edges[0].style).toEqual(createEdge({ source: 'n1', target: 'n2' }).style)
    expect(leftOut).toEqual([{ kind: 'styles', count: 9 }])
    expect(JSON.stringify(doc)).not.toMatch(/red|light-dark|rgb|url|javascript|ggg|12345/)
  })

  it('counts nothing where a style names no colour of its own: none, default or nothing', async () => {
    const { nodes, leftOut } = await opened(drawn(box('a', 'Alpha', 0, 0, 'fillColor=default;strokeColor=default;fontColor=default;'), box('b', 'Beta', 0, 100, 'fillColor=;fontColor=none;')))
    expect(nodes.map((node) => node.style)).toEqual([own('box'), own('box')])
    expect(leftOut).toEqual([])
  })

  it('keeps the colour of the words of a shape only with the fill that they stand on: where the fill is not kept or not said, the app draws ink that reads on its own fill', async () => {
    const { nodes } = await opened(
      drawn(
        box('a', 'Both', 0, 0, 'fillColor=#000000;fontColor=#ffffff;'),
        box('b', 'Fill dropped', 0, 100, 'fillColor=black;fontColor=#ffffff;'),
        box('c', 'No fill said', 0, 200, 'fontColor=#ffffff;'),
        box('d', 'Fill alone', 0, 300, 'fillColor=#000000;fontColor=white;'),
      ),
    )
    expect(nodes.map((node) => [node.style.fill, node.style.textColor])).toEqual([
      ['#000000', '#ffffff'],
      [own('box').fill, 'auto'],
      [own('box').fill, 'auto'],
      ['#000000', 'auto'],
    ])
  })

  it('leaves a colour of ink, black, white or a grey, to the app where it would be drawn on the canvas itself: free words, the name and the line of a zone; a colour with a hue is kept there', async () => {
    const lane = (id: string, x: number, style: string): string => cell(`id="${id}" value="Lane ${id}" style="swimlane;${style}" vertex="1" parent="1"`, geometry(x, 300, 200, 200))
    const { nodes } = await opened(
      drawn(
        box('a', 'Black', 0, 0, 'text;fontColor=#000000;fillColor=#ffffff;'),
        box('b', 'Grey', 0, 100, 'text;fontColor=#666;'),
        box('c', 'Rust', 0, 200, 'text;fontColor=#b85450;'),
        lane('d', 0, 'strokeColor=#000000;fontColor=#FFFFFF;fillColor=#dae8fc;'),
        lane('e', 300, 'strokeColor=#6c8ebf;fontColor=#6c8ebf;'),
      ),
    )
    expect(nodes.map((node) => [node.kind, node.style.fill, node.style.stroke, node.style.textColor])).toEqual([
      ['text', own('text').fill, 'auto', 'auto'],
      ['text', own('text').fill, 'auto', 'auto'],
      ['text', own('text').fill, 'auto', '#b85450'],
      ['zone', '#dae8fc', 'auto', 'auto'],
      ['zone', own('zone').fill, '#6c8ebf', '#6c8ebf'],
    ])
  })

  it('takes a size of words that a person could set, and bold and slanted words from a number of two digits at the most', async () => {
    const sizes = ['fontSize=5.9;', 'fontSize=6;', 'fontSize=200;', 'fontSize=201;', 'fontSize=1e999;', 'fontSize=large;', 'fontSize=-12;', `fontSize=${'1'.repeat(40)};`, `fontStyle=${'9'.repeat(12)};`, 'fontStyle=-1;', 'fontStyle=5;']
    const { nodes, leftOut } = await opened(drawn(...sizes.map((style, at) => box(`s${at}`, `Item ${at}`, 0, 100 * at, style))))
    const usual = own('box').fontSize
    expect(nodes.map((node) => [node.style.fontSize, node.style.bold, node.style.italic])).toEqual([
      [usual, true, false],
      [6, true, false],
      [200, true, false],
      [usual, true, false],
      [usual, true, false],
      [usual, true, false],
      [usual, true, false],
      [usual, true, false],
      [usual, false, false],
      [usual, false, false],
      [usual, true, false],
    ])
    expect(leftOut).toEqual([])
  })

  it('keeps of a connector its heads, a dashed line and its colour, unless that is a colour of ink; a head that a diagram has none of is an arrow, and counted', async () => {
    const line = (id: string, style: string): string => cell(`id="${id}" edge="1" parent="1" source="a" target="b" style="${style}"`)
    const { edges, leftOut } = await opened(
      drawn(
        box('a', 'Alpha', 0, 0),
        box('b', 'Beta', 300, 0),
        line('p', ''),
        line('q', 'dashed=1;strokeColor=#b85450;startArrow=oval;endArrow=block;'),
        line('r', 'strokeColor=#000000;endArrow=none;startArrow=classic;dashed=0;'),
        line('s', 'endArrow=open;startArrow=none;strokeColor=#FFF;'),
        line('t', 'endArrow=ERmany;'),
        line('u', 'startArrow=diamondThin;endArrow=none;'),
      ),
    )
    const usual = createEdge({ source: 'n1', target: 'n2' }).style
    expect(usual).toMatchObject({ color: 'auto', dash: 'solid', arrowStart: 'none', arrowEnd: 'arrow' })
    expect(edges.map((edge) => edge.style)).toEqual([
      usual,
      { ...usual, dash: 'dashed', color: '#b85450', arrowStart: 'dot', arrowEnd: 'arrow' },
      { ...usual, arrowStart: 'arrow', arrowEnd: 'none' },
      usual,
      usual,
      { ...usual, arrowStart: 'arrow', arrowEnd: 'none' },
    ])
    expect(leftOut).toEqual([{ kind: 'styles', count: 2 }])
  })

  it('labels a connector that has no label of its own by the first cell that stands on it as its label, and counts as not read a second such cell, a hidden one, an empty one and one on a connector that has a label', async () => {
    const on = (id: string, words: string, connector: string, more = ''): string => cell(`id="${id}" value="${words}" style="edgeLabel;html=1;" vertex="1" connectable="0" parent="${connector}"${more}`, '<mxGeometry relative="1" as="geometry"/>')
    const { edges, labels, leftOut } = await opened(
      drawn(
        box('a', 'Alpha', 0, 0),
        box('b', 'Beta', 300, 0),
        arrow('p', 'a', 'b'),
        on('p1', '&lt;b&gt;sends&lt;/b&gt;', 'p'),
        on('p2', 'twice', 'p'),
        arrow('q', 'a', 'b', '', 'named'),
        on('q1', 'spare', 'q'),
        arrow('r', 'a', 'b'),
        on('r1', 'unseen', 'r', ' visible="0"'),
        on('r2', '', 'r'),
        on('r3', 'shown', 'r'),
      ),
    )
    expect(edges.map((edge) => edge.label)).toEqual(['sends', 'named', 'shown'])
    expect(labels).toEqual(['Alpha', 'Beta'])
    expect(leftOut).toEqual([{ kind: 'notRead', count: 4 }])
  })

  it('counts a dashed line around a shape, which a shape does not carry', async () => {
    const { nodes, leftOut } = await opened(drawn(box('a', 'Alpha', 0, 0, 'dashed=1;fillColor=#dae8fc;')))
    expect([nodes[0].style, leftOut]).toEqual([{ ...own('box'), fill: '#dae8fc' }, [{ kind: 'styles', count: 1 }]])
  })
})

describe('the icon of a service of a cloud in a draw.io file as our own shape of that service', () => {
  it('draws an icon of AWS, Azure or Google Cloud as the shape of the catalogue that has the name of its service, with the label, the place and the size of the file, and counts it under no kind', async () => {
    const icons: Array<[style: string, concept: string | undefined]> = [
      ['shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.lambda;', 'aws-lambda'],
      ['shape=mxgraph.aws4.productIcon;prIcon=mxgraph.aws4.s3;', 'aws-simple-storage-service'],
      ['shape=mxgraph.aws4.simple_storage_service;', 'aws-simple-storage-service'],
      ['shape=mxgraph.aws4.ec2;fillColor=#ED7100;', 'aws-ec2'],
      ['shape=mxgraph.aws3.dynamodb;', 'aws-dynamodb'],
      ['shape=mxgraph.azure.storage_blob;', 'azure-blob-storage'],
      ['shape=mxgraph.gcp2.cloud_run;', 'gcp-cloud-run'],
      ['shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.thermostat;', undefined],
      ['shape=mxgraph.gcp2.lambda;', undefined],
      ['shape=mxgraph.floorplan.lambda;', undefined],
    ]
    const { nodes, leftOut } = await opened(drawn(...icons.map(([style], at) => cell(`id="s${at}" value="Item ${at}" style="${style}" vertex="1" parent="1"`, geometry(0, 100 * at, 78, 78)))))
    expect(nodes.map((node) => node.concept)).toEqual(icons.map(([, concept]) => concept))
    expect(nodes.map((node) => [node.label, node.position.x, node.position.z, node.size.width, node.size.depth])).toEqual(icons.map((_, at) => [`Item ${at}`, 39, 100 * at + 39, 78, 78]))
    expect(nodes.slice(7).map((node) => node.kind)).toEqual(['box', 'box', 'box'])
    expect(leftOut).toEqual([{ kind: 'icons', count: 3 }])
  })

  it('makes such a shape as the catalogue makes one that is added by hand: the same kind, colours and picture', async () => {
    const { nodes } = await opened(drawn(box('a', 'Queue worker', 0, 0, 'shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.lambda;fillColor=#ED7100;strokeColor=#ffffff;fontColor=#232F3E;fontSize=12;fontStyle=0;')))
    const { kind, style, art } = createNode({ concept: 'aws-lambda', layerId: 'l1' })
    expect(nodes[0]).toMatchObject({ concept: 'aws-lambda', kind, style, art })
  })

  it('draws an icon that other shapes stand on as a zone', async () => {
    const group = cell('id="g" value="Private" style="shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.group_security_group;" vertex="1" parent="1"', geometry(0, 0, 400, 300))
    const { nodes, leftOut } = await opened(drawn(group, box('a', 'Inside', 10, 20, 'shape=mxgraph.aws4.lambda;', 'g'), cell('id="h" value="Holder" style="shape=mxgraph.aws4.lambda;" vertex="1" parent="1"', geometry(0, 500, 400, 300)), box('b', 'Held', 10, 20, '', 'h')))
    expect(nodes.map((node) => [node.label, node.kind === 'zone', node.concept])).toEqual([
      ['Private', true, undefined],
      ['Inside', false, 'aws-lambda'],
      ['Holder', true, undefined],
      ['Held', false, undefined],
    ])
    expect(leftOut).toEqual([])
  })

  it('finds a shape by the words of the name of its service, whatever their order, their case and the marks between them, with or without the words of the maker', () => {
    expect(['mxgraph.aws4.route_53', 'mxgraph.aws4.Route-53', 'mxgraph.aws4.amazon_route_53', 'mxgraph.aws4.53_route'].map(ourShapeOf)).toEqual(Array(4).fill('aws-route-53'))
    expect(['mxgraph.azure.blob_storage', 'mxgraph.azure.storage_blob', 'mxgraph.azure.azure_blob_storage'].map(ourShapeOf)).toEqual(Array(3).fill('azure-blob-storage'))
    expect(['mxgraph.gcp2.bigquery', 'mxgraph.gcp2.google_bigquery'].map(ourShapeOf)).toEqual(Array(2).fill('gcp-bigquery'))
  })

  it('finds none for a name of no cloud, of another cloud, for a word that an object has of itself, for no name and for a name past the characters that are read', () => {
    const own = ['constructor', '__proto__', 'toString', 'hasOwnProperty']
    expect(['', 'lambda', 'mxgraph.lambda', 'mxgraph.azure.lambda', 'mxgraph.aws4.', ...own.map((word) => `mxgraph.aws4.${word}`), `mxgraph.aws4.lambda${' x'.repeat(100)}`].map(ourShapeOf)).toEqual(Array(10).fill(undefined))
  })

  it('names only shapes that the catalogue has', () => {
    for (const name of ['lambda', 'ec2', 'storage_blob', 'cloud_run']) for (const set of ['mxgraph.aws4.', 'mxgraph.azure.', 'mxgraph.gcp2.']) expect(conceptById(ourShapeOf(set + name))?.id).toBe(ourShapeOf(set + name))
  })

  holdsOfEveryFixture()
})
