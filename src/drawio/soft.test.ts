import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import type { ShapeKind } from '../model/types'
import { styleOf } from './style'
import { arrow, box, cell, drawn, file, geometry, holdsOfEveryFixture, opened, page, read, withoutIds } from './testing/file'

/** The style words by which the shape library of draw.io writes the shapes of a threat model, with its own colours. */
const PROCESS = 'ellipse;whiteSpace=wrap;html=1;aspect=fixed;'
const MULTI = 'ellipse;shape=doubleEllipse;whiteSpace=wrap;html=1;aspect=fixed;'
const ENTITY = 'rounded=0;whiteSpace=wrap;html=1;'
const LEAF = 'rounded=0;whiteSpace=wrap;html=1;fillColor=#f5f5f5;strokeColor=#666666;'
const STORE = 'shape=partialRectangle;whiteSpace=wrap;html=1;left=0;right=0;fillColor=none;'
const OR = 'shape=xor;whiteSpace=wrap;html=1;direction=north;fillColor=#d5e8d4;strokeColor=#82b366;'
const ASSET = 'text;html=1;fillColor=#fff2cc;strokeColor=#d6b656;align=center;'
const CONTROL = 'text;html=1;fillColor=#d5e8d4;strokeColor=#82b366;align=center;'
const ACTOR = 'text;html=1;fillColor=#f8cecc;strokeColor=#b85450;align=center;'
const FRAME = 'rounded=0;whiteSpace=wrap;html=1;dashed=1;strokeColor=#FF3333;strokeWidth=2;fillColor=none;fontColor=#FF3333;fontStyle=1;align=left;verticalAlign=top;'
const DASHED = 'rounded=0;whiteSpace=wrap;html=1;dashed=1;fillColor=none;'

/** The style words in which draw.io writes the groups and the icons of a drawing of a cloud, a box in the blue of its library and a red dashed box that marks a place. */
const POINTS = 'points=[[0,0],[0.25,0],[0.5,0],[0.75,0],[1,0],[1,0.25],[1,0.5],[1,0.75],[1,1],[0.75,1],[0.5,1],[0.25,1],[0,1],[0,0.75],[0,0.5],[0,0.25]];'
const SECURITY_GROUP = 'fontStyle=0;verticalAlign=top;align=center;spacingTop=-2;fillColor=none;rounded=0;whiteSpace=wrap;html=1;strokeColor=#FF0000;strokeWidth=2;dashed=1;container=1;collapsible=0;expand=0;recursiveResize=0;'
const scalingGroup = (orange: string): string =>
  `${POINTS}shape=mxgraph.aws4.groupCenter;grIcon=mxgraph.aws4.group_auto_scaling_group;grStroke=1;strokeColor=${orange};fillColor=none;verticalAlign=top;align=center;fontColor=${orange};dashed=1;spacingTop=25;whiteSpace=wrap;html=1;`
const NETWORK = `${POINTS}outlineConnect=0;gradientColor=none;html=1;whiteSpace=wrap;fontSize=12;fontStyle=0;container=1;pointerEvents=0;collapsible=0;recursiveResize=0;shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.group_vpc2;strokeColor=#8C4FFF;fillColor=none;verticalAlign=top;align=left;spacingLeft=30;fontColor=#AAB7B8;dashed=0;`
const AVAILABILITY_ZONE = 'fillColor=none;strokeColor=#147EBA;dashed=1;verticalAlign=top;fontStyle=0;fontColor=#147EBA;whiteSpace=wrap;html=1;'
const SERVER = 'sketch=0;points=[[0,0,0],[1,1,0]];outlineConnect=0;fontColor=#232F3E;fillColor=#ED7100;strokeColor=#ffffff;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.ec2;'
const USERS = 'sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;fillColor=#232F3D;strokeColor=none;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;pointerEvents=1;shape=mxgraph.aws4.users;'
const BLUE = 'rounded=0;whiteSpace=wrap;html=1;fillColor=#dae8fc;strokeColor=#6c8ebf;'
const CYLINDER = 'shape=cylinder3;whiteSpace=wrap;html=1;boundedLbl=1;backgroundOutline=1;size=15;'
const HIGHLIGHT = `${DASHED}strokeColor=#FF0000;`

const sized = (id: string, label: string, style: string, x: number, y: number, width: number, height: number, parent = '1'): string =>
  cell(`id="${id}" value="${label}" style="${style}" vertex="1" parent="${parent}"`, geometry(x, y, width, height))

const store = (id = 's'): string => sized(id, 'Orders', STORE, 800, 0, 120, 30)

/** The look of a shape of the pack, and of a kind, as the app makes each. */
const ofThePack = (concept: string) => createNode({ concept, layerId: 'l1' }).style
const own = (kind: ShapeKind) => createNode({ kind, layerId: 'l1' }).style

/** The size at which a file draws words that say none. */
const SIZE_OF_A_FILE = 12

/** A flowchart: circles, a double circle, boxes, dashed frames and a yellow text, on a page with no sign of a threat model. */
const FLOWCHART = drawn(
  sized('a', 'Start', 'ellipse;whiteSpace=wrap;html=1;', 0, 0, 80, 80),
  sized('b', 'Twice', 'ellipse;shape=doubleEllipse;html=1;', 0, 120, 80, 80),
  sized('c', 'Order', ENTITY, 160, 0, 120, 60),
  sized('d', 'Paid', LEAF, 160, 120, 120, 60),
  sized('e', 'Later', `${DASHED}strokeColor=#3366FF;`, 400, 0, 290, 140),
  sized('f', 'Draft', DASHED, 400, 200, 290, 140),
  sized('g', 'A01', ASSET, 160, 240, 40, 20),
  sized('h', 'Pale', `${DASHED}strokeColor=#FF9999;`, 400, 400, 290, 140),
  arrow('x', 'a', 'c', '', 'next'),
  arrow('y', 'c', 'd'),
)

/** What the reader makes of a file, to the letter: the length of its answer and sixteen letters that change with any letter of it. */
async function lettersOf(fixture: string, name: string): Promise<string> {
  const text = JSON.stringify(withoutIds(await read(fixture, name)))
  return `${text.length} ${createHash('sha256').update(text).digest('hex').slice(0, 16)}`
}

/** What the reader made of the flowchart before it read a soft sign. */
const FLOWCHART_AS_IT_WAS = '3480 560bce26797215f8'

const scaled = (orange: string): string =>
  drawn(sized('g', 'Auto Scaling group', scalingGroup(orange), 0, 0, 300, 200), sized('e1', 'Web 1', SERVER, 20, 60, 48, 48, 'g'), sized('dc', 'Corporate data center', ENTITY, 400, 0, 160, 80), sized('p', 'Partners', PROCESS, 400, 200, 80, 80))

/** Drawings with no sure sign of a threat model that hold a dashed frame in a red or an orange, each with what the reader made of it before it read a soft sign. */
const NO_THREAT_MODELS: { what: string; fixture: string; asItWas: string }[] = [
  {
    what: 'a security group around a server, beside a box, a blue box, a yellow text and a circle',
    fixture: drawn(
      sized('sg', 'Security group', SECURITY_GROUP, 0, 0, 300, 200),
      sized('e1', 'Web 1', SERVER, 20, 40, 48, 48, 'sg'),
      sized('dc', 'Corporate data center', ENTITY, 400, 0, 160, 80),
      sized('off', 'Office', BLUE, 400, 120, 160, 80),
      sized('n', 'Draft', ASSET, 400, 240, 60, 30),
      sized('p', 'Partners', PROCESS, 400, 300, 80, 80),
      arrow('x', 'p', 'e1'),
    ),
    asItWas: '2703 0206d6fe30d2f6ed',
  },
  { what: 'a scaling group in the older orange around a server, beside a box and a circle', fixture: scaled('#D86613'), asItWas: '1952 bc58082a930a50e7' },
  { what: 'a scaling group in the newer orange around a server, beside a box and a circle', fixture: scaled('#ED7100'), asItWas: '1927 3236df162528e693' },
  {
    what: 'a red dashed box that marks a place on a drawing of an architecture: two boxes, a cylinder and a circle',
    fixture: drawn(
      sized('u', 'Users', PROCESS, 0, 0, 80, 80),
      sized('w', 'Web', ENTITY, 160, 0, 120, 60),
      sized('a', 'API', BLUE, 360, 0, 120, 60),
      sized('o', 'Orders', CYLINDER, 560, 0, 60, 80),
      sized('h', 'To do', HIGHLIGHT, 340, -20, 160, 100),
      arrow('x', 'u', 'w'),
      arrow('y', 'w', 'a'),
    ),
    asItWas: '2572 024000b97f2bf859',
  },
  {
    what: 'a drawing of icons and groups alone: a network, a zone, a security group around two servers, and users',
    fixture: drawn(
      sized('vpc', 'VPC', NETWORK, 100, 0, 600, 400),
      sized('az', 'Availability Zone A', AVAILABILITY_ZONE, 20, 40, 560, 340, 'vpc'),
      sized('sg', 'Security group', SECURITY_GROUP, 20, 40, 300, 200, 'az'),
      sized('e1', 'Web 1', SERVER, 20, 40, 48, 48, 'sg'),
      sized('e2', 'Web 2', SERVER, 120, 40, 48, 48, 'sg'),
      sized('u', 'Users', USERS, 0, 100, 48, 48),
      arrow('x', 'u', 'e1'),
    ),
    asItWas: '2820 58211304ca3aa7f6',
  },
  {
    what: 'a red dashed frame on a layer that the file hides, beside a circle and a box',
    fixture: drawn(cell('id="hidden" value="Notes" parent="0" visible="0"'), sized('a', 'Start', PROCESS, 0, 0, 80, 80), sized('b', 'Step', ENTITY, 0, 120, 120, 60), sized('f', 'Net', FRAME, 600, 0, 290, 140, 'hidden')),
    asItWas: '1633 e0624c8ac93fd7f8',
  },
]

describe('the plain shapes of a page that is a threat model in a draw.io file', () => {
  it('opens a plain ellipse as a Process, a double ellipse as a Multi-process and a plain rectangle as an External entity on a page with a data store: each where it stood, of its sides, turned as its file turns it and in the look of the pack, and counts none', async () => {
    const { nodes, leftOut } = await opened(
      drawn(sized('p', 'Web shop', PROCESS, 0, 0, 80, 80), sized('m', 'Payments', MULTI, 200, 0, 80, 80), sized('e', 'Rider', ENTITY, 400, 0, 120, 60), sized('t', 'Turned', `${ENTITY}rotation=90;`, 400, 200, 120, 60), store()),
    )
    expect(nodes.map((node) => [node.label, node.kind, node.concept, node.position.x, node.position.z, node.size.width, node.size.depth, node.rotation])).toEqual([
      ['Web shop', 'ellipse', 'threat-process', 40, 40, 80, 80, 0],
      ['Payments', createNode({ concept: 'threat-multi-process', layerId: 'l1' }).kind, 'threat-multi-process', 240, 40, 80, 80, 0],
      ['Rider', 'box', 'threat-external-entity', 460, 30, 120, 60, 0],
      ['Turned', 'box', 'threat-external-entity', 460, 230, 120, 60, 90],
      ['Orders', createNode({ concept: 'threat-data-store', layerId: 'l1' }).kind, 'threat-data-store', 860, 15, 120, 42.35, 0],
    ])
    expect(nodes.slice(0, 3).map((node) => node.style)).toEqual([ofThePack('threat-process'), ofThePack('threat-multi-process'), ofThePack('threat-external-entity')])
    expect(leftOut).toEqual([])
  })

  it('opens a plain rectangle as an Attack step on a page with an AND or an OR node, in the look of the pack where its fill is the grey of the library', async () => {
    const { nodes } = await opened(drawn(sized('g', 'Learn password', OR, 0, 0, 120, 80), sized('l', 'Guess', LEAF, 0, 200, 120, 80), sized('n', 'Ask', ENTITY, 200, 200, 120, 80), sized('c', 'Start', PROCESS, 400, 200, 80, 80)))
    expect(nodes.map((node) => [node.label, node.concept, node.style])).toEqual([
      ['Learn password', 'threat-or', ofThePack('threat-or')],
      ['Guess', 'threat-step', ofThePack('threat-step')],
      ['Ask', 'threat-step', ofThePack('threat-step')],
      ['Start', 'threat-process', ofThePack('threat-process')],
    ])
  })

  it('opens a dashed frame with no fill as a Trust boundary on a page with a data store, and every other dashed frame of that page with it: in the colour of its line, its name bold as the file says and, in a red that does not read as words, drawn in the ink of the app and counted once', async () => {
    const { nodes, leftOut } = await opened(drawn(sized('f', 'Internet', FRAME, 0, 0, 290, 140), sized('g', 'Office', DASHED, 0, 200, 290, 140), sized('p', 'Browser', PROCESS, 20, 40, 80, 80), store()))
    expect(nodes.slice(0, 3).map((node) => [node.label, node.kind, node.concept, node.size.width, node.size.depth, node.style])).toEqual([
      ['Internet', 'zone', 'threat-trust-boundary', 290, 140, { ...ofThePack('threat-trust-boundary'), fill: '#FF3333', stroke: '#FF3333', bold: true }],
      ['Office', 'zone', 'threat-trust-boundary', 290, 140, ofThePack('threat-trust-boundary')],
      ['Browser', 'ellipse', 'threat-process', 80, 80, ofThePack('threat-process')],
    ])
    expect(leftOut).toEqual([{ kind: 'styles', count: 1 }])
  })

  it('gives a dashed frame no meaning on a page with no sure sign, whatever the colour of its line: beside a circle, a frame in a red, an orange or a blue stays a dashed zone in its colour and the circle an ellipse', async () => {
    const madeOf = async (line: string) => (await opened(drawn(sized('f', 'Frame', `${DASHED}strokeColor=${line};`, 0, 0, 290, 140), sized('p', 'Circle', PROCESS, 20, 40, 80, 80)))).nodes.map((node) => [node.kind, node.concept, node.style.stroke])
    for (const line of ['#ff0000', '#E5383B', '#f33', '#FF9999', '#ff8800', '#3366FF']) {
      expect(await madeOf(line)).toEqual([
        ['zone', undefined, line],
        ['ellipse', undefined, own('ellipse').stroke],
      ])
    }
  })

  it('opens a small text in the yellow, the green and the red pair of the library as the Asset mark, the Security control mark and the Threat actor mark, of its sides, in small letters or in capitals, its words at 12 where the file says no size and at the size that it says', async () => {
    const { nodes, leftOut } = await opened(drawn(sized('a', 'A01', ASSET, 0, 0, 40, 20), sized('c', 'C01', CONTROL.replace('#d5e8d4', '#D5E8D4').replace('#82b366', '#82B366'), 100, 0, 30, 20), sized('t', 'TA01', `${ACTOR}fontSize=9;`, 200, 0, 40, 20), store()))
    expect(nodes.slice(0, 3).map((node) => [node.label, node.kind, node.concept, node.size.width, node.size.depth, node.style])).toEqual([
      ['A01', 'box', 'threat-asset', 40, 20, { ...ofThePack('threat-asset'), fontSize: SIZE_OF_A_FILE }],
      ['C01', 'box', 'threat-control', 30, 20, { ...ofThePack('threat-control'), fontSize: SIZE_OF_A_FILE }],
      ['TA01', 'box', 'threat-actor', 40, 20, { ...ofThePack('threat-actor'), fontSize: 9 }],
    ])
    expect(leftOut).toEqual([])
  })

  it('leaves a text that is no mark the small box in the colours of its file: one wider than 80 or deeper than 40, one whose pair is not of the library, and one with a fill alone', async () => {
    const { nodes } = await opened(
      drawn(sized('w', 'Assets', ASSET, 0, 0, 81, 20), sized('d', 'Table', ASSET, 0, 100, 80, 41), sized('o', 'Mixed', 'text;fillColor=#fff2cc;strokeColor=#82b366;', 0, 200, 40, 20), sized('f', 'Fill', 'text;fillColor=#fff2cc;', 0, 300, 40, 20), sized('m', 'A02', ASSET, 0, 400, 80, 40), store()),
    )
    expect(nodes.slice(0, 5).map((node) => [node.label, node.kind, node.concept, node.style.fill])).toEqual([
      ['Assets', 'box', undefined, '#fff2cc'],
      ['Table', 'box', undefined, '#fff2cc'],
      ['Mixed', 'box', undefined, '#fff2cc'],
      ['Fill', 'box', undefined, '#fff2cc'],
      ['A02', 'box', 'threat-asset', ofThePack('threat-asset').fill],
    ])
  })

  it('keeps the colours of a file on a shape that it reads so where the fill is neither white nor one that the library writes: the fill, the line and the words that read on it; a white fill and the grey of a leaf leave all three to the pack', async () => {
    const { nodes, leftOut } = await opened(
      drawn(
        sized('a', 'Mine', `${PROCESS}fillColor=#ffcc00;strokeColor=#aa5500;fontColor=#222222;`, 0, 0, 80, 80),
        sized('b', 'White', `${PROCESS}fillColor=#FFFFFF;strokeColor=#aa5500;fontColor=#222222;`, 100, 0, 80, 80),
        sized('c', 'Partner', `${ENTITY}fillColor=#1ba1e2;fontSize=18;fontStyle=3;`, 200, 0, 120, 60),
        sized('d', 'No line', `${MULTI}fillColor=#ffcc00;strokeColor=none;`, 400, 0, 80, 80),
        sized('e', 'Grey', `${ENTITY}fillColor=#f5f5f5;strokeColor=#aa5500;`, 600, 0, 120, 60),
        store(),
      ),
    )
    expect(nodes.slice(0, 5).map((node) => [node.concept, node.style])).toEqual([
      ['threat-process', { ...ofThePack('threat-process'), fill: '#ffcc00', stroke: '#aa5500', textColor: '#222222' }],
      ['threat-process', ofThePack('threat-process')],
      ['threat-external-entity', { ...ofThePack('threat-external-entity'), fill: '#1ba1e2', fontSize: 18, bold: true, italic: true }],
      ['threat-multi-process', { ...ofThePack('threat-multi-process'), fill: '#ffcc00', strokeWidth: 0 }],
      ['threat-external-entity', ofThePack('threat-external-entity')],
    ])
    expect(leftOut).toEqual([])
  })

  it('keeps the colour of the line of a frame, as its line and as its floor, and the colour of its name where that reads on the canvas, and gives a frame in black or in no colour the red of the pack', async () => {
    const { nodes } = await opened(drawn(sized('b', 'Blue', `${DASHED}strokeColor=#3366FF;`, 0, 0, 290, 140), sized('k', 'Black', `${DASHED}strokeColor=#000000;`, 0, 200, 290, 140), sized('r', 'Red', `${DASHED}strokeColor=#ff3333;fontColor=#ff8080;`, 0, 400, 290, 140), sized('n', 'None', DASHED, 0, 600, 290, 140), store()))
    expect(nodes.slice(0, 4).map((node) => [node.concept, node.style])).toEqual([
      ['threat-trust-boundary', { ...ofThePack('threat-trust-boundary'), fill: '#3366FF', stroke: '#3366FF' }],
      ['threat-trust-boundary', ofThePack('threat-trust-boundary')],
      ['threat-trust-boundary', { ...ofThePack('threat-trust-boundary'), fill: '#ff3333', stroke: '#ff3333', textColor: '#ff8080' }],
      ['threat-trust-boundary', ofThePack('threat-trust-boundary')],
    ])
  })

  it('reads none of them on a page with no sure sign: a flowchart of circles, a double circle, boxes, dashed frames and a yellow text opens to the letter as it did before', async () => {
    expect(await lettersOf(FLOWCHART, 'flow.drawio')).toBe(FLOWCHART_AS_IT_WAS)
    const { nodes } = await opened(FLOWCHART, 'flow.drawio')
    expect(nodes.map((node) => node.concept)).toEqual(nodes.map(() => undefined))
  })

  it.each(NO_THREAT_MODELS)('reads no shape of the pack Threat modelling on a page with no sure sign, whatever dashed frame it holds: $what opens to the letter as it did before', async ({ fixture, asItWas }) => {
    expect(await lettersOf(fixture, 'cloud.drawio')).toBe(asItWas)
    const { nodes } = await opened(fixture, 'cloud.drawio')
    expect(nodes.filter((node) => node.concept?.startsWith('threat-'))).toEqual([])
  })

  it('leaves what is not a plain circle or a plain rectangle what it was on a page that is a threat model: rounded corners, the start of a flowchart, a box with two bars, a diamond, a note, free words, a rectangle that names a picture, and a box that holds a shape or that a shape lies on, which is a zone', async () => {
    const { nodes } = await opened(
      drawn(
        box('a', 'Rounded', 0, 0, 'rounded=1;whiteSpace=wrap;'),
        box('b', 'Begin', 0, 100, 'shape=mxgraph.flowchart.start_1;'),
        box('c', 'Bars', 0, 200, 'shape=process;'),
        box('d', 'Choice', 0, 300, 'rhombus;'),
        box('e', 'Sheet', 0, 400, 'shape=note;'),
        box('f', 'HTTPS', 0, 500, 'text;strokeColor=none;fillColor=none;'),
        box('g', 'Photo', 0, 600, 'rounded=0;image=data:image/png,AAAA;'),
        sized('h', 'Holder', ENTITY, 300, 0, 300, 200),
        sized('i', 'Held', PROCESS, 20, 20, 80, 80, 'h'),
        sized('u', 'Under', ENTITY, 300, 300, 300, 200),
        sized('o', 'On it', PROCESS, 320, 320, 80, 80),
        store(),
      ),
    )
    expect(nodes.map((node) => [node.label, node.kind, node.concept])).toEqual([
      ['Rounded', 'roundedBox', undefined],
      ['Begin', 'ellipse', undefined],
      ['Bars', 'box', undefined],
      ['Choice', 'diamond', undefined],
      ['Sheet', 'note', undefined],
      ['HTTPS', 'text', undefined],
      ['Photo', 'box', undefined],
      ['Holder', 'zone', undefined],
      ['Held', 'ellipse', 'threat-process'],
      ['Under', 'zone', undefined],
      ['On it', 'ellipse', 'threat-process'],
      ['Orders', createNode({ concept: 'threat-data-store', layerId: 'l1' }).kind, 'threat-data-store'],
    ])
    expect(nodes[0].style).toEqual(own('roundedBox'))
  })

  it('reads a soft sign of a whole style only, by the name of its outline: the last that a style says', () => {
    expect(['ellipse;', 'shape=ellipse;', 'ellipse;shape=doubleEllipse;', '', 'rounded=0;', 'rect;', 'shape=rectangle;', 'rhombus;', 'text;', 'shape=process;', 'shape=toString;'].map((style) => styleOf(style, true).soft)).toEqual([
      'threat-process',
      'threat-process',
      'threat-multi-process',
      'threat-external-entity',
      'threat-external-entity',
      'threat-external-entity',
      'threat-external-entity',
      '',
      '',
      '',
      '',
    ])
    expect(styleOf('ellipse;fillColor=#ff', false).soft).toBe('')
  })

  it('reads the pages of a file each by its own signs: a circle beside a store is a Process and the same circle on the next page is an ellipse', async () => {
    const { pages } = await opened(file(page(sized('p', 'One', PROCESS, 0, 0, 80, 80), store()), page(sized('p', 'Two', PROCESS, 0, 0, 80, 80))))
    expect(pages.map(({ doc }) => Object.values(doc.nodes).map((node) => [node.label, node.concept]))).toEqual([
      [
        ['One', 'threat-process'],
        ['Orders', 'threat-data-store'],
      ],
      [['Two', undefined]],
    ])
  })

  it('opens a page of 1,000 shapes, one data store and 999 plain shapes, frames and marks, as 1,000 shapes of the pack, and counts none', { timeout: 60_000 }, async () => {
    const styles = [PROCESS, ENTITY, MULTI, ASSET, DASHED]
    const { nodes, leftOut } = await opened(drawn(store('store'), ...Array.from({ length: 999 }, (_, at) => sized(`s${at}`, `S${at}`, styles[at % styles.length], 200 * (at % 40), 100 + 100 * Math.floor(at / 40), 40, 20))))
    expect(nodes).toHaveLength(1000)
    const counted = new Map<string, number>()
    for (const { concept = '' } of nodes) counted.set(concept, (counted.get(concept) ?? 0) + 1)
    expect([...counted].sort()).toEqual([
      ['threat-asset', 200],
      ['threat-data-store', 1],
      ['threat-external-entity', 200],
      ['threat-multi-process', 200],
      ['threat-process', 200],
      ['threat-trust-boundary', 199],
    ])
    expect(leftOut).toEqual([])
  })

  holdsOfEveryFixture()
})
