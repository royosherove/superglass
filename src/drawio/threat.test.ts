import { describe, expect, it } from 'vitest'
import { conceptById, createNode, SHIPPED_PACKS } from '../model/defaults'
import { styleOf } from './style'
import { box, cell, drawn, geometry, holdsOfEveryFixture, ONE_PAGE, opened } from './testing/file'
import { openedSays } from './words'
import { SURE_SIGNS } from './threat'

/** The style words by which the shape library of draw.io writes the signs of a threat model, with its own colours. */
const STORE = 'shape=partialRectangle;whiteSpace=wrap;html=1;left=0;right=0;fillColor=none;'
const STORE_OF_A_TEMPLATE = 'shape=mxgraph.dfd.dataStoreID;align=left;'
const LINE = 'shape=requiredInterface;html=1;dashed=1;strokeColor=#FF3333;strokeWidth=2;'
const OR = 'shape=xor;whiteSpace=wrap;html=1;direction=north;fillColor=#d5e8d4;strokeColor=#82b366;'
const AND = 'shape=or;whiteSpace=wrap;html=1;direction=north;fillColor=#dae8fc;strokeColor=#6c8ebf;'

const sized = (id: string, label: string, style: string, y: number, width: number, height: number): string =>
  cell(`id="${id}" value="${label}" style="${style}" vertex="1" parent="1"`, geometry(0, y, width, height))

const sizedAt = (id: string, label: string, style: string, x: number, y: number, width: number, height: number): string =>
  cell(`id="${id}" value="${label}" style="${style}" vertex="1" parent="1"`, geometry(x, y, width, height))

const idsOfThePack = (): string[] => SHIPPED_PACKS.find((pack) => pack.id === 'threat')?.shapes.map((shape) => shape.id) ?? []

describe('the sure signs of a threat model in a draw.io file', () => {
  it('opens each sign as the shape of the pack Threat modelling, with its words, where it stood, and counts none of them: a store is as wide and a boundary line as long as its file draws it, in the proportions of the drawing of the pack', async () => {
    const { nodes, leftOut } = await opened(
      drawn(sized('a', 'Orders', STORE, 0, 120, 30), sized('b', 'Audit log', STORE_OF_A_TEMPLATE, 100, 100, 30), sized('c', 'Reach data', OR, 200, 120, 80), sized('d', 'Listen in', AND, 300, 120, 80), sized('e', '', LINE, 400, 20, 365)),
    )
    expect(nodes.map((node) => [node.concept, node.label, node.position.x, node.position.z, node.size.width, node.size.depth])).toEqual([
      ['threat-data-store', 'Orders', 60, 15, 120, 42.35],
      ['threat-data-store', 'Audit log', 50, 115, 100, 35.29],
      ['threat-or', 'Reach data', 60, 240, 120, 80],
      ['threat-and', 'Listen in', 60, 340, 120, 80],
      ['threat-trust-line', '', 10, 582.5, 56.15, 365],
    ])
    expect(leftOut).toEqual([])
  })

  it('makes each as the catalogue makes one that is added by hand: the same kind, colours and picture', async () => {
    const { nodes } = await opened(drawn(box('a', '', 0, 0, STORE), box('b', '', 0, 100, OR), box('c', '', 0, 200, AND), box('d', '', 0, 300, LINE)))
    for (const node of nodes) {
      const { kind, style, art } = createNode({ concept: node.concept, layerId: 'l1' })
      expect(node).toMatchObject({ kind, style, art })
    }
    expect(nodes.map((node) => node.concept)).toEqual(['threat-data-store', 'threat-or', 'threat-and', 'threat-trust-line'])
  })

  it('tells an OR node and an AND node by the word of the outline, which is not the word of the logic: the green one of the library is OR and the blue one is AND, and the word holds where the colours are the other way round', async () => {
    const swapped = (style: string, fill: string): string => style.replace(/fillColor=#[0-9a-f]{6}/, `fillColor=${fill}`)
    const { nodes } = await opened(drawn(box('a', 'Green', 0, 0, OR), box('b', 'Blue', 0, 100, AND), box('c', 'Blue arch', 0, 200, swapped(OR, '#dae8fc')), box('d', 'Green foot', 0, 300, swapped(AND, '#d5e8d4'))))
    expect(OR).toContain('shape=xor;')
    expect(OR).toContain('#d5e8d4')
    expect(AND).toContain('shape=or;')
    expect(AND).toContain('#dae8fc')
    expect(nodes.map((node) => [node.label, node.concept])).toEqual([
      ['Green', 'threat-or'],
      ['Blue', 'threat-and'],
      ['Blue arch', 'threat-or'],
      ['Green foot', 'threat-and'],
    ])
  })

  it('opens a data store on a page with no other sign, and leaves the shapes beside it that are no plain circle or rectangle what they were', async () => {
    const { nodes, leftOut } = await opened(drawn(box('a', 'Start', 0, 0, 'hexagon;'), box('b', 'Step', 0, 100, 'rounded=1;'), box('c', 'Ledger', 0, 200, STORE), box('d', 'Choice', 0, 300, 'rhombus;')))
    expect(nodes.map((node) => [node.label, node.kind, node.concept])).toEqual([
      ['Start', 'hexagon', undefined],
      ['Step', 'roundedBox', undefined],
      ['Ledger', createNode({ concept: 'threat-data-store', layerId: 'l1' }).kind, 'threat-data-store'],
      ['Choice', 'diamond', undefined],
    ])
    expect(leftOut).toEqual([])
  })

  it('leaves the cells of a table and of an entity, which are drawn with every side off, and a row of a list, which keeps its bottom line, the plain boxes that they were: two tables of twelve cells of their sides, counted as other shapes', async () => {
    const cells = ['shape=partialRectangle;connectable=0;fillColor=none;top=0;left=0;bottom=0;right=0;overflow=hidden;', 'shape=partialRectangle;html=1;whiteSpace=wrap;connectable=0;fillColor=none;top=0;left=0;bottom=0;right=0;pointerEvents=1;']
    const table = (at: number): string[] => [0, 1, 2].flatMap((row) => [sizedAt(`k${at}${row}`, 'PK', cells[at], 0, 200 * at + 30 * row, 30, 30), sizedAt(`n${at}${row}`, `Field ${row}`, cells[at], 30, 200 * at + 30 * row, 150, 30)])
    const read = await opened(drawn(...table(0), ...table(1)))
    expect(read.nodes.map((node) => [node.kind, node.concept, node.size.width, node.size.depth])).toEqual(Array.from({ length: 12 }, (_, at) => ['box', undefined, at % 2 === 0 ? 30 : 150, 30]))
    expect(read.leftOut).toEqual([{ kind: 'otherShapes', count: 12 }])
    expect(openedSays('plan.drawio', ONE_PAGE, read.leftOut)).toContain('12 other shapes, now plain boxes')
    const list = await opened(drawn(sizedAt('a', 'id', 'shape=partialRectangle;top=0;left=0;right=0;bottom=1;', 0, 0, 160, 30), sizedAt('b', 'name', 'shape=partialRectangle;top=0;left=0;right=0;bottom=1;', 0, 30, 160, 30)))
    expect(list.nodes.map((node) => [node.kind, node.concept, node.size.depth])).toEqual([
      ['box', undefined, 30],
      ['box', undefined, 30],
    ])
    expect(list.leftOut).toEqual([{ kind: 'otherShapes', count: 2 }])
  })

  it('opens a data store that says its top and its bottom line too, and one that says them after its open sides', async () => {
    const { nodes, leftOut } = await opened(drawn(box('a', 'Orders', 0, 0, `${STORE}top=1;bottom=1;`), box('b', 'Ledger', 0, 100, 'shape=partialRectangle;top=0;bottom=0;left=0;right=0;top=1;bottom=1;')))
    expect(nodes.map((node) => node.concept)).toEqual(['threat-data-store', 'threat-data-store'])
    expect(leftOut).toEqual([])
  })

  it('opens the data store of the library whose style names the icon of a service of a cloud as that service, and one whose style names an icon that the catalogue has no shape for as a data store', async () => {
    const { nodes } = await opened(drawn(sized('s', 'Files', `${STORE_OF_A_TEMPLATE}resIcon=mxgraph.aws4.s3;`, 0, 120, 30), sized('t', 'Orders', `${STORE_OF_A_TEMPLATE}resIcon=mxgraph.aws4.nothing_of_the_kind;`, 100, 120, 30)))
    expect(nodes.map((node) => node.concept)).toEqual(['aws-simple-storage-service', 'threat-data-store'])
  })

  it('leaves a style that names a picture what it was, whatever sign its other words say: a plain box, counted as a picture, and the dashes of the line as a style', async () => {
    const picture = 'image=data:image/png,AAAA;'
    const { nodes, leftOut } = await opened(drawn(sized('g', 'Gate', `${OR}${picture}`, 0, 120, 80), sized('s', 'Store', `${STORE}${picture}`, 200, 120, 30), sized('l', 'Line', `${LINE}${picture}`, 400, 20, 365)))
    expect(nodes.map((node) => [node.kind, node.concept, node.size.width, node.size.depth])).toEqual([
      ['box', undefined, 80, 120],
      ['box', undefined, 120, 30],
      ['box', undefined, 20, 365],
    ])
    expect(leftOut).toEqual([
      { kind: 'pictures', count: 3 },
      { kind: 'styles', count: 1 },
    ])
  })

  it('takes for a sign only what says all of it: an outline with one side open, a line that is not dashed and a gate that points no way or another way stay plain boxes, counted', async () => {
    const others = [
      'shape=partialRectangle;left=0;',
      'shape=partialRectangle;right=0;',
      'shape=partialRectangle;left=0;right=1;',
      'shape=partialRectangle;left=0;right=0;right=;',
      'shape=partialRectangle;top=0;bottom=0;',
      'shape=requiredInterface;',
      'shape=requiredInterface;dashed=0;',
      'shape=xor;',
      'shape=xor;direction=south;',
      'shape=or;direction=east;',
      'shape=or;direction=North;',
      'shape=and;direction=north;',
      'shape=constructor;direction=north;',
      'shape=__proto__;left=0;right=0;dashed=1;direction=north;',
      'shape=toString;left=0;right=0;dashed=1;direction=north;',
    ]
    const { nodes, leftOut } = await opened(drawn(...others.map((style, at) => box(`s${at}`, `Item ${at}`, 0, 100 * at, style))))
    expect(nodes.map((node) => [node.kind, node.concept])).toEqual(others.map(() => ['box', undefined]))
    expect(leftOut).toEqual([
      { kind: 'otherShapes', count: others.length },
      { kind: 'styles', count: others.filter((style) => style.includes('dashed=1')).length },
    ])
  })

  it('reads the last of a key that is written twice, and no sign from a style that was cut', async () => {
    const { nodes } = await opened(drawn(box('a', 'Shut first', 0, 0, 'shape=partialRectangle;left=1;left=0;right=0;'), box('b', 'Wide first', 0, 100, 'shape=partialRectangle;left=0;right=0;left=1;')))
    expect(nodes.map((node) => node.concept)).toEqual(['threat-data-store', undefined])
    expect([STORE, LINE, OR, AND].map((style) => [styleOf(style, true).ours !== '', styleOf(style, false).ours])).toEqual(Array(4).fill([true, '']))
  })

  it('draws a sign that other shapes stand on as a zone, which shows them, and counts it', async () => {
    const { nodes, leftOut } = await opened(drawn(sized('h', 'Holder', STORE, 0, 400, 300), box('a', 'Held', 10, 20, '', 'h')))
    expect(nodes.map((node) => [node.label, node.kind, node.concept])).toEqual([
      ['Holder', 'zone', undefined],
      ['Held', 'box', undefined],
    ])
    expect(leftOut).toEqual([{ kind: 'nowZones', count: 1 }])
  })

  it('turns a sign as its file turns it: a gate that points north stands as the pack draws it, a store lies as its two lines lie, and a boundary line that the file turns by a half stands as the pack draws it', async () => {
    const turned = [
      ['Gate', OR, 0],
      ['Gate flipped', `${AND}rotation=180;`, 180],
      ['Store', STORE, 0],
      ['Store upright', `${STORE}rotation=90;`, 90],
      ['Fence half', `${LINE}rotation=180;`, 0],
      ['Fence quarter', `${LINE}rotation=90;`, 270],
      ['Fence bare', LINE, 180],
    ] as const
    const { nodes, leftOut } = await opened(drawn(...turned.map(([label, style], at) => sized(`s${at}`, label, style, 400 * at, 120, 80))))
    expect(nodes.map((node) => [node.label, node.rotation])).toEqual(turned.map(([label, , rotation]) => [label, rotation]))
    expect(nodes.map((node) => [node.size.width, node.size.depth])).toEqual([
      [120, 80],
      [120, 80],
      [120, 42.35],
      [120, 42.35],
      [12.31, 80],
      [12.31, 80],
      [12.31, 80],
    ])
    expect(leftOut).toEqual([])
  })

  it('lays a store that points north or south across, in the box of the file', async () => {
    const { nodes } = await opened(drawn(sized('a', 'North', `${STORE}direction=north;`, 0, 30, 120), sized('b', 'South', `${STORE}direction=south;`, 200, 30, 120)))
    expect(nodes.map((node) => [node.rotation, node.size.width, node.size.depth, node.position.x])).toEqual([
      [270, 120, 42.35, 15],
      [90, 120, 42.35, 15],
    ])
  })

  it('counts the dashes of a store, which the pack draws with whole lines, and not those of a boundary line', async () => {
    const { leftOut } = await opened(drawn(box('a', 'Dashed store', 0, 0, `${STORE}dashed=1;`), box('b', '', 0, 100, LINE)))
    expect(leftOut).toEqual([{ kind: 'styles', count: 1 }])
  })

  it('opens a page of 1,000 signs as 1,000 shapes of the pack', { timeout: 60_000 }, async () => {
    const signs = [STORE, OR, AND, LINE, STORE_OF_A_TEMPLATE]
    const { nodes, leftOut } = await opened(drawn(...Array.from({ length: 1000 }, (_, at) => box(`s${at}`, `Sign ${at}`, 200 * (at % 40), 100 * Math.floor(at / 40), signs[at % signs.length]))))
    expect(nodes).toHaveLength(1000)
    expect(nodes.filter((node) => node.concept?.startsWith('threat-'))).toHaveLength(1000)
    expect(leftOut).toEqual([])
  })

  it('names in its map only shapes that the catalogue has, each of the pack Threat modelling, by words of an outline that are its own keys', () => {
    const pack = idsOfThePack()
    const ids = [...SURE_SIGNS.values()].map((sign) => sign.id)
    expect(ids.length).toBeGreaterThan(0)
    expect(ids.filter((id) => !conceptById(id) || !pack.includes(id))).toEqual([])
    expect(SURE_SIGNS).toBeInstanceOf(Map)
    expect([...SURE_SIGNS.keys()].sort()).toEqual(['mxgraph.dfd.dataStoreID', 'or', 'partialRectangle', 'requiredInterface', 'xor'])
  })

  holdsOfEveryFixture()
})
