import { describe, expect, it } from 'vitest'
import { READS } from '../look/palette'
import { contrast } from '../model/colors'
import { conceptById, createEdge, createNode, DEFAULT_SETTINGS, SHIPPED_PACKS } from '../model/defaults'
import type { NodeStyle, ShapeKind } from '../model/types'
import { parseDocument } from '../model/validate'
import { DRAWIO_LIMITS } from './limits'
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

  it('draws a shape that other shapes stand on as a zone whatever its outline, with those shapes where they stood on it, and counts one whose own drawing is not kept', async () => {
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
    expect(leftOut).toEqual([
      { kind: 'icons', count: 1 },
      { kind: 'nowZones', count: 1 },
    ])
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
    expect(nodes.map((node) => node.style)).toEqual([...forms.slice(0, 7).map(() => own('box')), { ...own('box'), fill: '#fff', stroke: '#fff' }, own('box')])
    expect(edges[0].style).toEqual(createEdge({ source: 'n1', target: 'n2' }).style)
    expect(leftOut).toEqual([{ kind: 'styles', count: 10 }])
    // Without the id of the drawing: it is made by chance and may spell one of these words.
    expect(JSON.stringify({ ...doc, id: '' })).not.toMatch(/red|light-dark|rgb|url|javascript|ggg|12345/)
  })

  it('counts nothing where a style names no colour of its own: none, default or nothing', async () => {
    const { nodes, leftOut } = await opened(drawn(box('a', 'Alpha', 0, 0, 'fillColor=default;strokeColor=default;fontColor=default;'), box('b', 'Beta', 0, 100, 'fillColor=;fontColor=none;')))
    expect(nodes.map((node) => node.style)).toEqual([own('box'), own('box')])
    expect(leftOut).toEqual([])
  })

  /** A box of each style, in the order given. */
  const boxes = (...styles: string[]) => opened(drawn(...styles.map((style, at) => box(`s${at}`, `Item ${at}`, 0, 100 * at, style))))

  it('fills a shape whose fill is said as the colour of its line with that colour, in six digits or in three, the line said before the fill or after it, and counts nothing', async () => {
    const { nodes, leftOut } = await boxes('strokeColor=#6c8ebf;fillColor=strokeColor;', 'fillColor=strokeColor;strokeColor=#6c8ebf;', 'fillColor=strokeColor;strokeColor=#ABC;', 'fillColor= strokeColor ;strokeColor=#6c8ebf;', 'ellipse;fillColor=strokeColor;strokeColor=#6c8ebf;')
    expect(nodes.map((node) => node.style)).toEqual([
      { ...own('box'), fill: '#6c8ebf', stroke: '#6c8ebf' },
      { ...own('box'), fill: '#6c8ebf', stroke: '#6c8ebf' },
      { ...own('box'), fill: '#ABC', stroke: '#ABC' },
      { ...own('box'), fill: '#6c8ebf', stroke: '#6c8ebf' },
      { ...own('ellipse'), fill: '#6c8ebf', stroke: '#6c8ebf' },
    ])
    expect(nodes[4].kind).toBe('ellipse')
    expect(leftOut).toEqual([])
  })

  it('takes such a fill and its line as each is said last: the line that holds, and a written fill that is said after the word', async () => {
    const { nodes, leftOut } = await boxes('strokeColor=#b85450;strokeColor=#6c8ebf;fillColor=strokeColor;', 'fillColor=#fff2cc;fillColor=strokeColor;strokeColor=#6c8ebf;', 'fillColor=strokeColor;fillColor=#fff2cc;strokeColor=#6c8ebf;')
    expect(nodes.map((node) => node.style.fill)).toEqual(['#6c8ebf', '#6c8ebf', '#fff2cc'])
    expect(leftOut).toEqual([])
  })

  it('leaves the fill of such a shape to the app where the style names no line or names it by default or by nothing: it opens in the usual fill of its kind, and nothing is counted', async () => {
    const { nodes, leftOut } = await boxes('fillColor=strokeColor;', 'fillColor=strokeColor;strokeColor=default;', 'fillColor=strokeColor;strokeColor=;')
    expect(nodes.map((node) => node.style)).toEqual([own('box'), own('box'), own('box')])
    expect(leftOut).toEqual([])
  })

  it('reads such a fill with a line of none as no fill: the shape opens as one that says none for both', async () => {
    const { nodes, leftOut } = await boxes('fillColor=strokeColor;strokeColor=none;', 'fillColor=none;strokeColor=none;')
    expect([nodes[0].kind, nodes[0].style]).toEqual([nodes[1].kind, nodes[1].style])
    expect(nodes[0].kind).toBe('text')
    expect(leftOut).toEqual([])
  })

  it('keeps no fill where the line of such a shape is in a form that is not taken, and counts the shape once, by its line', async () => {
    const { nodes, leftOut } = await boxes('fillColor=strokeColor;strokeColor=red;', 'fillColor=strokeColor;strokeColor=rgb(1,2,3);', 'fillColor=strokeColor;strokeColor=light-dark(#ffffff,#000000);')
    expect(nodes.map((node) => node.style)).toEqual([own('box'), own('box'), own('box')])
    expect(leftOut).toEqual([{ kind: 'styles', count: 3 }])
  })

  it('keeps no colour of such a style that lost a reference of XML, and counts the style as not read alone', async () => {
    const { nodes, leftOut } = await boxes('fillColor=strokeColor;strokeColor=#6c8&bogus;ebf;', 'fillColor=strokeColor;rounded=0&bogus;;')
    expect(nodes.map((node) => node.style)).toEqual([own('box'), own('box')])
    expect(leftOut).toEqual([{ kind: 'notRead', count: 2 }])
  })

  it('draws the words of such a shape that names no line as those of a shape that says no fill at all, and counts the same', async () => {
    const asItsLine = await boxes('fillColor=strokeColor;', 'fillColor=strokeColor;fontColor=#ffffff;', 'fillColor=strokeColor;fontColor=#333333;')
    const unsaid = await boxes('rounded=0;', 'fontColor=#ffffff;', 'fontColor=#333333;')
    expect(asItsLine.nodes.map((node) => node.style)).toEqual(unsaid.nodes.map((node) => node.style))
    expect(asItsLine.leftOut).toEqual(unsaid.leftOut)
  })

  it('reads the word under no other key: a line said as its fill, and words said as the line or as the fill, are dropped and counted', async () => {
    const { nodes, leftOut } = await boxes('strokeColor=fillColor;fillColor=#fff2cc;', 'fontColor=strokeColor;strokeColor=#6c8ebf;', 'fontColor=fillColor;fillColor=#fff2cc;')
    expect(nodes.map((node) => node.style)).toEqual([
      { ...own('box'), fill: '#fff2cc' },
      { ...own('box'), stroke: '#6c8ebf' },
      { ...own('box'), fill: '#fff2cc' },
    ])
    expect(leftOut).toEqual([{ kind: 'styles', count: 3 }])
  })

  it('writes the word by which a fill is said as its line into no diagram, kept or not', async () => {
    const { doc } = await boxes('fillColor=strokeColor;', 'fillColor=strokeColor;strokeColor=#6c8ebf;', 'fillColor=strokeColor;strokeColor=red;')
    expect(JSON.stringify(doc)).not.toContain('strokeColor')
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
        box('a', 'Black', 0, 0, 'text;fontColor=#000000;'),
        box('b', 'Grey', 0, 100, 'text;fontColor=#666;'),
        box('c', 'Coral', 0, 200, 'text;fontColor=#ea6b66;'),
        lane('d', 0, 'strokeColor=#000000;fontColor=#FFFFFF;fillColor=#dae8fc;'),
        lane('e', 300, 'strokeColor=#6c8ebf;fontColor=#6c8ebf;'),
      ),
    )
    expect(nodes.map((node) => [node.kind, node.style.fill, node.style.stroke, node.style.textColor])).toEqual([
      ['text', own('text').fill, 'auto', 'auto'],
      ['text', own('text').fill, 'auto', 'auto'],
      ['text', own('text').fill, 'auto', '#ea6b66'],
      ['zone', '#dae8fc', 'auto', 'auto'],
      ['zone', own('zone').fill, '#6c8ebf', '#6c8ebf'],
    ])
  })

  it('takes a size of words from the smallest that the stage reads well to the largest that a person could set, and counts any other that is said; bold and slanted words from a number of two digits at the most', async () => {
    const sizes = ['fontSize=7.9;', 'fontSize=8;', 'fontSize=200;', 'fontSize=201;', 'fontSize=1e999;', 'fontSize=large;', 'fontSize=-12;', `fontSize=${'1'.repeat(40)};`, 'fontSize=6;', 'fontSize=;', `fontStyle=${'9'.repeat(12)};`, 'fontStyle=-1;', 'fontStyle=5;']
    const { nodes, leftOut } = await opened(drawn(...sizes.map((style, at) => box(`s${at}`, `Item ${at}`, 0, 100 * at, style))))
    const usual = own('box').fontSize
    expect(nodes.map((node) => [node.style.fontSize, node.style.bold, node.style.italic])).toEqual([
      [usual, true, false],
      [8, true, false],
      [200, true, false],
      [usual, true, false],
      [usual, true, false],
      [usual, true, false],
      [usual, true, false],
      [usual, true, false],
      [usual, true, false],
      [usual, true, false],
      [usual, false, false],
      [usual, false, false],
      [usual, true, false],
    ])
    expect(DRAWIO_LIMITS.leastTextSize).toBe(8)
    expect(leftOut).toEqual([{ kind: 'styles', count: 7 }])
  })

  it('reads a size of words only as plain decimal digits, with one point at the most: a sign, an exponent or another base is no size, and is counted', async () => {
    const sizes = ['20', '20.5', '024', '+20', '1e2', '0x14', '0b10100', '.5e2', '20.']
    const { nodes, leftOut } = await opened(drawn(...sizes.map((size, at) => box(`s${at}`, `Item ${at}`, 0, 100 * at, `fontSize=${size};`))))
    const usual = own('box').fontSize
    expect(nodes.map((node) => node.style.fontSize)).toEqual([20, 20.5, 24, usual, usual, usual, usual, usual, usual])
    expect(leftOut).toEqual([{ kind: 'styles', count: 6 }])
  })

  it('draws a head that a style names with no word as the usual of that end, none at the start and an arrow at the end, and counts nothing', async () => {
    const { edges, leftOut } = await opened(drawn(box('a', 'Alpha', 0, 0), box('b', 'Beta', 300, 0), arrow('p', 'a', 'b', 'startArrow=;endArrow=;'), arrow('q', 'a', 'b', 'startArrow=classic;endArrow=;')))
    expect(edges.map((edge) => [edge.style.arrowStart, edge.style.arrowEnd])).toEqual([
      ['none', 'arrow'],
      ['arrow', 'arrow'],
    ])
    expect(leftOut).toEqual([])
  })

  it('keeps no colour and no size of words of a style that lost a reference of XML: the two halves of a value are never joined, and the style is counted as not read', async () => {
    const { nodes, edges, leftOut } = await opened(
      drawn(
        box('a', 'Alpha', 0, 0, 'rounded=1;fillColor=#abc&bogus;def;strokeColor=#ab&bogus;c;fontColor=#fff&bogus;fff;fontSize=1&bogus;50;'),
        box('b', 'Beta', 300, 0, 'fillColor=#dae8fc;fontSize=20;'),
        arrow('p', 'a', 'b', 'strokeColor=#7ea&bogus;6e0;dashed=1;'),
      ),
    )
    expect(nodes.map((node) => [node.kind, node.style])).toEqual([
      ['roundedBox', own('roundedBox')],
      ['box', { ...own('box'), fill: '#dae8fc', fontSize: 20 }],
    ])
    expect([edges[0].style.color, edges[0].style.dash]).toEqual(['auto', 'dashed'])
    expect(leftOut).toEqual([{ kind: 'notRead', count: 2 }])
  })

  it('keeps the colour of words only where a person can read them on what they stand on, by the contrast that the app asks of words: on a face against its fill, on the canvas against the canvas of a new diagram; else the app draws its ink, and the shape is counted', async () => {
    const lane = cell('id="z" value="Lane" style="swimlane;fontColor=#0b0f1a;fillColor=#0b0f1b;" vertex="1" parent="1"', geometry(0, 600, 200, 200))
    const { doc, nodes, leftOut } = await opened(
      drawn(
        box('a', 'Same', 0, 0, 'fillColor=#336699;fontColor=#336699;'),
        box('b', 'Near', 0, 100, 'fillColor=#336699;fontColor=#3a6fa3;'),
        box('c', 'Reads', 0, 200, 'fillColor=#336699;fontColor=#ffffff;'),
        box('d', 'Night', 0, 300, 'text;fontColor=#0b0f1a;'),
        box('e', 'Sky', 0, 400, 'text;fontColor=#7ea6e0;'),
        lane,
      ),
    )
    expect(nodes.map((node) => [node.kind, node.style.fill, node.style.textColor])).toEqual([
      ['box', '#336699', 'auto'],
      ['box', '#336699', 'auto'],
      ['box', '#336699', '#ffffff'],
      ['text', own('text').fill, 'auto'],
      ['text', own('text').fill, '#7ea6e0'],
      ['zone', '#0b0f1b', 'auto'],
    ])
    expect(leftOut).toEqual([{ kind: 'styles', count: 4 }])
    expect(doc.settings.background).toBe(DEFAULT_SETTINGS.background)
    expect([contrast('#3a6fa3', '#336699'), contrast('#0b0f1a', DEFAULT_SETTINGS.background)].every((one) => one < READS.words)).toBe(true)
    expect([contrast('#ffffff', '#336699'), contrast('#7ea6e0', DEFAULT_SETTINGS.background)].every((one) => one >= READS.words)).toBe(true)
  })

  it('keeps the colour of a connector only where it reads on the canvas of a new diagram, as a line, and as words where the connector has a label; else the app draws its ink, and the connector is counted', async () => {
    const { edges, leftOut } = await opened(
      drawn(
        box('a', 'Alpha', 0, 0),
        box('b', 'Beta', 300, 0),
        arrow('p', 'a', 'b', 'strokeColor=#0b0f1a;'),
        arrow('q', 'a', 'b', 'strokeColor=#b85450;'),
        arrow('r', 'a', 'b', 'strokeColor=#b85450;', 'sends'),
        arrow('s', 'a', 'b', 'strokeColor=#7ea6e0;', 'answers'),
      ),
    )
    expect(edges.map((edge) => edge.style.color)).toEqual(['auto', '#b85450', 'auto', '#7ea6e0'])
    expect(leftOut).toEqual([{ kind: 'styles', count: 2 }])
    const rust = contrast('#b85450', DEFAULT_SETTINGS.background)
    expect(rust >= READS.line && rust < READS.words).toBe(true)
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

  /** A connector from Alpha to Beta of each style, in the order given. */
  const lines = (...styles: string[]) =>
    opened(drawn(box('a', 'Alpha', 0, 0), box('b', 'Beta', 300, 0), ...styles.map((style, at) => arrow(`c${at}`, 'a', 'b', style))))

  const USUAL = createEdge({ source: 'n1', target: 'n2' })

  it('keeps the width of a connector that is wider than the line of the app, up to the widest that a diagram holds; one that is as thin or thinner opens as the line of the app, and none is counted', async () => {
    const { edges, leftOut } = await lines('', 'strokeWidth=;', 'strokeWidth=1;', 'strokeWidth=2.5;', 'strokeWidth=3;', 'strokeWidth=4;', 'strokeWidth=20;', 'strokeWidth=60.5;', 'strokeWidth=100;', 'strokeWidth=7;strokeWidth=9;')
    expect(USUAL.style.width).toBe(2.5)
    expect(edges.map((edge) => edge.style.width)).toEqual([2.5, 2.5, 2.5, 2.5, 3, 4, 20, 60.5, 100, 9])
    expect(leftOut).toEqual([])
  })

  it('cuts a width past the widest to the widest and takes none that is nought or no plain number: no sign, no exponent, no other base, no word, no longer number than is read; each is counted', async () => {
    const cut = ['100.5', '250', '9'.repeat(DRAWIO_LIMITS.numberCharacters)]
    const notTaken = ['0', '0.0', '-5', '+5', '1e2', '0x20', 'NaN', 'Infinity', '1,5', '5px', '.5', '5.', `${'0'.repeat(DRAWIO_LIMITS.numberCharacters)}5`]
    const { edges, leftOut } = await lines(...[...cut, ...notTaken].map((said) => `strokeWidth=${said};`))
    expect(edges.map((edge) => edge.style.width)).toEqual([...cut.map(() => 100), ...notTaken.map(() => USUAL.style.width)])
    expect(leftOut).toEqual([{ kind: 'styles', count: cut.length + notTaken.length }])
  })

  it('reads as the widest line the widest that a diagram holds: a diagram with a wider connector is repaired when it is read', async () => {
    const { doc } = await lines('strokeWidth=100;')
    const wider = JSON.parse(JSON.stringify(doc)) as typeof doc
    wider.edges.e1.style.width += 0.5
    expect([parseDocument(JSON.parse(JSON.stringify(doc))).repairs, parseDocument(wider).repairs]).toEqual([0, 1])
  })

  it('keeps how see-through a connector is, from a fifth of solid up, as a share to the hundredth; one that the file hides more shows a fifth and is counted, and a share that is no plain number up to 100 is not taken, and counted', async () => {
    const kept = await lines('', 'opacity=;', 'opacity=100;', 'opacity=40;', 'opacity=33.333;', 'opacity=20;')
    expect(kept.edges.map((edge) => edge.style.opacity)).toEqual([1, 1, 1, 0.4, 0.33, 0.2])
    expect(kept.leftOut).toEqual([])
    const lost = await lines('opacity=19;', 'opacity=0;', 'opacity=140;', 'opacity=-3;', 'opacity=5e1;', 'opacity=half;')
    expect(lost.edges.map((edge) => edge.style.opacity)).toEqual([0.2, 0.2, 1, 1, 1, 1])
    expect(lost.leftOut).toEqual([{ kind: 'styles', count: 6 }])
  })

  it('draws a connector as a curve where the file says curved=1, as it says it last; any other is the line with elbows that a new connector has, also the route that fans out of its shape, which the file draws with straight pieces', async () => {
    const { edges, leftOut } = await lines(
      '',
      'curved=1;',
      'edgeStyle=entityRelationEdgeStyle;',
      'edgeStyle=orthogonalEdgeStyle;curved=1;',
      'curved=0;',
      'curved=yes;',
      'edgeStyle=orthogonalEdgeStyle;',
      'edgeStyle=elbowEdgeStyle;elbow=vertical;',
      'curved=1;curved=0;',
      'edgeStyle=entityRelationEdgeStyle;curved=1;',
      'curved=1;edgeStyle=entityRelationEdgeStyle;',
      'edgeStyle=entityRelationEdgeStyle;curved=1;curved=0;',
      'curved=0;edgeStyle=entityRelationEdgeStyle;',
    )
    expect(USUAL.routing).toBe('orthogonal')
    expect(edges.map((edge) => edge.routing)).toEqual(['orthogonal', 'curved', 'orthogonal', 'curved', 'orthogonal', 'orthogonal', 'orthogonal', 'orthogonal', 'orthogonal', 'curved', 'curved', 'orthogonal', 'orthogonal'])
    expect(leftOut).toEqual([])
  })

  it('gives a connector that the file draws filled the colour of its body, which is its fill, and where the fill is not kept that of its rim, by the rule of a line; the fill of any other connector is not its colour, and a filled one is counted only where neither is kept and one of the two does not read', async () => {
    const { edges, leftOut } = await lines(
      'shape=filledEdge;fillColor=#d5e8d4;strokeColor=#82b366;strokeWidth=30;',
      'shape=filledEdge;strokeColor=#82b366;',
      'shape=filledEdge;fillColor=none;strokeColor=#82b366;',
      'fillColor=#d5e8d4;strokeColor=#82b366;',
      'shape=filledEdge;fillColor=#ffffff;strokeColor=#82b366;',
      'shape=filledEdge;fillColor=#0b0f1a;strokeColor=#82b366;',
      'shape=filledEdge;fillColor=#000000;strokeColor=#00ff00;',
      'shape=filledEdge;fillColor=#808080;',
      'shape=filledEdge;fillColor=#808080;strokeColor=#000000;',
      'shape=filledEdge;fillColor=#0b0f1a;',
      'shape=filledEdge;fillColor=#0b0f1a;strokeColor=#000000;',
      'shape=filledEdge;fillColor=#ffffff;strokeColor=#0b0f1a;',
    )
    expect(edges.map((edge) => edge.style.color)).toEqual(['#d5e8d4', '#82b366', '#82b366', '#82b366', '#82b366', '#82b366', '#00ff00', 'auto', 'auto', 'auto', 'auto', 'auto'])
    expect(edges[0].style.width).toBe(30)
    expect(leftOut).toEqual([{ kind: 'styles', count: 3 }])
  })

  it('gives a filled connector whose fill is said as the colour of its line that colour as its body, and the ink of the app where it names no line', async () => {
    const { edges, leftOut } = await lines('shape=filledEdge;fillColor=strokeColor;strokeColor=#82b366;', 'shape=filledEdge;fillColor=strokeColor;')
    expect(edges.map((edge) => edge.style.color)).toEqual(['#82b366', 'auto'])
    expect(leftOut).toEqual([])
  })

  it('keeps no width and no see-through of a style that lost a reference of XML, and counts the style as not read alone', async () => {
    const { edges, leftOut } = await lines('strokeWidth=4&bogus;0;opacity=4&bogus;0;curved=1;', 'strokeWidth=40;opacity=40;fillColor=#abc&bogus;def;')
    expect(edges.map((edge) => [edge.style.width, edge.style.opacity, edge.routing])).toEqual([
      [USUAL.style.width, 1, 'curved'],
      [USUAL.style.width, 1, 'orthogonal'],
    ])
    expect(leftOut).toEqual([{ kind: 'notRead', count: 2 }])
  })

  it('makes of as many connectors as a file may hold, each of which says every look, a diagram whose every width and share is a number within the bounds of a diagram', async () => {
    const said = ['strokeWidth=100;opacity=40;curved=1;', 'strokeWidth=1e400;opacity=NaN;', 'shape=filledEdge;fillColor=#d5e8d4;strokeWidth=99999;opacity=0;']
    const { edges } = await lines(...Array.from({ length: DRAWIO_LIMITS.ofEach }, (_, at) => said[at % said.length]))
    expect(edges.length).toBe(DRAWIO_LIMITS.ofEach)
    expect(edges.every(({ style: { width, opacity } }) => width >= USUAL.style.width && width <= 100 && opacity >= 0.2 && opacity <= 1)).toBe(true)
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

  it('counts as not read the label that a cell of its own would give a connector that is not drawn: one that ends on no shape, and a hidden one', async () => {
    const on = (id: string, connector: string): string => cell(`id="${id}" value="sends" style="edgeLabel;" vertex="1" connectable="0" parent="${connector}"`, '<mxGeometry relative="1" as="geometry"/>')
    const loose = await opened(drawn(box('a', 'Alpha', 0, 0), cell('id="p" edge="1" parent="1" source="a"'), on('p1', 'p')))
    expect([loose.edges.length, loose.leftOut]).toEqual([
      0,
      [
        { kind: 'looseConnectors', count: 1 },
        { kind: 'notRead', count: 1 },
      ],
    ])
    const hidden = await opened(drawn(box('a', 'Alpha', 0, 0), box('b', 'Beta', 300, 0), cell('id="q" edge="1" parent="1" source="a" target="b" visible="0"'), on('q1', 'q')))
    expect([hidden.edges.length, hidden.leftOut]).toEqual([0, [{ kind: 'notRead', count: 2 }]])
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
      ['shape=mxgraph.gcp2.route_53;', undefined],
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

  it('draws an icon that other shapes stand on as a zone and counts it; the frame of a group, which a zone of ours has the name of, is a zone in the colours of its file whether or not it holds a shape, and is not counted', async () => {
    const group = (id: string, y: number): string => cell(`id="${id}" value="Private ${id}" style="shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.group_security_group;strokeColor=#7AA116;fillColor=none;" vertex="1" parent="1"`, geometry(0, y, 400, 300))
    const { nodes, leftOut } = await opened(drawn(group('g', 0), box('a', 'Inside', 10, 20, 'shape=mxgraph.aws4.lambda;', 'g'), cell('id="h" value="Holder" style="shape=mxgraph.aws4.lambda;" vertex="1" parent="1"', geometry(0, 500, 400, 300)), box('b', 'Held', 10, 20, '', 'h'), group('e', 1000)))
    expect(nodes.map((node) => [node.label, node.kind === 'zone', node.concept])).toEqual([
      ['Private g', true, undefined],
      ['Inside', false, 'aws-lambda'],
      ['Holder', true, undefined],
      ['Held', false, undefined],
      ['Private e', true, undefined],
    ])
    expect([nodes[0].style.stroke, nodes[4].style.stroke]).toEqual(['#7AA116', '#7AA116'])
    expect(leftOut).toEqual([{ kind: 'nowZones', count: 1 }])
  })

  it('finds a shape by the words of the name of its service, whatever their order, their case and the marks between them, with or without the words of the maker', () => {
    expect(['mxgraph.aws4.route_53', 'mxgraph.aws4.Route-53', 'mxgraph.aws4.amazon_route_53', 'mxgraph.aws4.53_route'].map(ourShapeOf)).toEqual(Array(4).fill('aws-route-53'))
    expect(['mxgraph.azure.blob_storage', 'mxgraph.azure.storage_blob', 'mxgraph.azure.azure_blob_storage'].map(ourShapeOf)).toEqual(Array(3).fill('azure-blob-storage'))
    expect(['mxgraph.gcp2.bigquery', 'mxgraph.gcp2.google_bigquery'].map(ourShapeOf)).toEqual(Array(2).fill('gcp-bigquery'))
  })

  it('finds by a general name the general shape of the pack Architecture, never a part of a service that has the same name: a service of the cloud has its names first, then a general shape, then a part', async () => {
    expect(['mxgraph.aws4.database', 'mxgraph.azure.database', 'mxgraph.aws4.queue', 'mxgraph.aws4.storage', 'mxgraph.gcp2.gateway', 'mxgraph.aws4.table', 'mxgraph.aws4.web_app'].map(ourShapeOf)).toEqual(['database', 'database', 'queue', 'storage', 'gateway', 'table', 'client'])
    expect(['mxgraph.aws4.api_gateway', 'mxgraph.aws4.sqs', 'mxgraph.aws4.lambda'].map(ourShapeOf)).toEqual(['aws-api-gateway', 'aws-simple-queue-service', 'aws-lambda'])
    expect(['mxgraph.aws4.lambda_function', 'mxgraph.aws4.bucket'].map(ourShapeOf)).toEqual(['aws-res-lambda-lambda-function', 'aws-res-simple-storage-service-bucket'])
    // A general name is one only in the set of a cloud: the table of a floor plan is no table of a database.
    expect(ourShapeOf('mxgraph.floorplan.table')).toBeUndefined()
    const { nodes, leftOut } = await opened(drawn(cell('id="d" value="Orders" style="shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.database;" vertex="1" parent="1"', geometry(0, 0, 78, 78))))
    const { kind, style, art } = createNode({ concept: 'database', layerId: 'l1' })
    expect(nodes[0]).toMatchObject({ label: 'Orders', concept: 'database', kind, style, art })
    expect(leftOut).toEqual([])
  })

  it('finds every shape of the pack Architecture by its own id, and each is a shape of that pack', () => {
    const pack = SHIPPED_PACKS.find((one) => one.id === 'architecture')
    expect(pack?.shapes.length).toBeGreaterThan(10)
    expect(pack?.shapes.map((shape) => ourShapeOf(`mxgraph.gcp2.${shape.id}`))).toEqual(pack?.shapes.map((shape) => shape.id))
  })

  it('finds a shape by a name that its set writes another way: with no mark between its words, with a figure at its end, in the older set of AWS; and by an everyday word that the file of a shape says it is found by', () => {
    expect(['mxgraph.aws3d.elasticLoadBalancing', 'mxgraph.aws3d.dynamoDb', 'mxgraph.aws3d.internetGateway', 'mxgraph.aws4.auto_scaling2', 'mxgraph.aws4.database2'].map(ourShapeOf)).toEqual([
      'aws-elastic-load-balancing',
      'aws-dynamodb',
      'aws-res-vpc-internet-gateway',
      'aws-auto-scaling',
      'database',
    ])
    expect(['mxgraph.aws4.mobile', 'mxgraph.aws4.server', 'mxgraph.gcp2.lambda', 'mxgraph.azure.aks'].map(ourShapeOf)).toEqual(['client', 'service', 'function', 'azure-kubernetes-service'])
    // A name is tried as it is written first, and without its figure it finds no part of a service.
    expect(['mxgraph.aws4.route_53', 'mxgraph.aws4.ec2', 'mxgraph.aws4.bucket', 'mxgraph.aws4.bucket2'].map(ourShapeOf)).toEqual(['aws-route-53', 'aws-ec2', 'aws-res-simple-storage-service-bucket', undefined])
  })

  it('finds none for a name of no cloud, of another cloud, for a word that an object has of itself, for no name and for a name past the characters that are read', () => {
    const own = ['constructor', '__proto__', 'toString', 'hasOwnProperty']
    expect(['', 'lambda', 'mxgraph.lambda', 'mxgraph.azure.route_53', 'mxgraph.aws4.', ...own.map((word) => `mxgraph.aws4.${word}`), `mxgraph.aws4.lambda${' x'.repeat(100)}`].map(ourShapeOf)).toEqual(Array(10).fill(undefined))
  })

  it('names only shapes that the catalogue has', () => {
    for (const name of ['lambda', 'ec2', 'storage_blob', 'cloud_run']) for (const set of ['mxgraph.aws4.', 'mxgraph.azure.', 'mxgraph.gcp2.']) expect(conceptById(ourShapeOf(set + name))?.id).toBe(ourShapeOf(set + name))
  })

  holdsOfEveryFixture()
})
