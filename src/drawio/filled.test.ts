import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import type { ShapeKind } from '../model/types'
import { styleOf } from './style'
import { box, cell, drawn, geometry, holdsOfEveryFixture, opened } from './testing/file'

/** The style words by which the shape library of draw.io writes the marks and the frame of a threat model, with its own colours. */
const ASSET = 'text;html=1;fillColor=#fff2cc;strokeColor=#d6b656;align=center;'
const CONTROL = 'text;html=1;fillColor=#d5e8d4;strokeColor=#82b366;align=center;'
const ACTOR = 'text;html=1;fillColor=#f8cecc;strokeColor=#b85450;align=center;'
const WORDS = 'text;html=1;strokeColor=none;fillColor=none;'
const FRAME_LINE = 'rounded=0;whiteSpace=wrap;html=1;dashed=1;strokeColor=#FF3333;strokeWidth=2;fillColor=none;'
const FRAME = `${FRAME_LINE}fontColor=#FF3333;fontStyle=1;align=left;verticalAlign=top;`
const STORE = 'shape=partialRectangle;whiteSpace=wrap;html=1;left=0;right=0;fillColor=none;'

const sized = (id: string, label: string, style: string, x: number, y: number, width: number, height: number, parent = '1'): string =>
  cell(`id="${id}" value="${label}" style="${style}" vertex="1" parent="${parent}"`, geometry(x, y, width, height))

const own = (kind: ShapeKind) => createNode({ kind, layerId: 'l1' }).style

/** The size at which a file draws words that say none. */
const SIZE_OF_A_FILE = 12

/** How strong the floor of a frame is, which the pack's own Trust boundary has too. */
const FLOOR = 0.05

describe('the coloured marks and the dashed frame of a threat model in a draw.io file', () => {
  it('opens a text with a fill and a line as a small box in those colours, where it stood and of its sides, its words at 12 where the file says no size, and counts none', async () => {
    const { nodes, leftOut } = await opened(drawn(sized('a', 'A01', ASSET, 0, 0, 40, 20), sized('c', 'C01', CONTROL, 100, 0, 30, 20), sized('t', 'TA01', ACTOR, 200, 0, 40, 20)))
    expect(nodes.map((node) => [node.label, node.kind, node.concept, node.position.x, node.position.z, node.size.width, node.size.depth])).toEqual([
      ['A01', 'box', undefined, 20, 10, 40, 20],
      ['C01', 'box', undefined, 115, 10, 30, 20],
      ['TA01', 'box', undefined, 220, 10, 40, 20],
    ])
    expect(nodes.map((node) => node.style)).toEqual([
      { ...own('box'), fill: '#fff2cc', stroke: '#d6b656', fontSize: SIZE_OF_A_FILE },
      { ...own('box'), fill: '#d5e8d4', stroke: '#82b366', fontSize: SIZE_OF_A_FILE },
      { ...own('box'), fill: '#f8cecc', stroke: '#b85450', fontSize: SIZE_OF_A_FILE },
    ])
    expect(leftOut).toEqual([])
  })

  it('keeps the size of words that a mark says and the colour of its words where they read on its fill, and draws a mark with a fill alone or with a line alone as a box too: what the file does not say is as the box has it', async () => {
    const { nodes, leftOut } = await opened(
      drawn(box('a', 'Sized', 0, 0, `${ASSET}fontSize=9;`), box('b', 'Fill alone', 0, 100, 'text;fillColor=#fff2cc;'), box('c', 'Line alone', 0, 200, 'text;strokeColor=#b85450;'), box('d', 'No line', 0, 300, 'text;fillColor=#fff2cc;strokeColor=none;'), box('e', 'Black on white', 0, 400, 'text;fontColor=#000000;fillColor=#ffffff;')),
    )
    expect(nodes.map((node) => [node.kind, node.style])).toEqual([
      ['box', { ...own('box'), fill: '#fff2cc', stroke: '#d6b656', fontSize: 9 }],
      ['box', { ...own('box'), fill: '#fff2cc', fontSize: SIZE_OF_A_FILE }],
      ['box', { ...own('box'), stroke: '#b85450', fontSize: SIZE_OF_A_FILE }],
      ['box', { ...own('box'), fill: '#fff2cc', strokeWidth: 0, fontSize: SIZE_OF_A_FILE }],
      ['box', { ...own('box'), fill: '#ffffff', textColor: '#000000', fontSize: SIZE_OF_A_FILE }],
    ])
    expect(leftOut).toEqual([])
  })

  it('leaves a text with no fill and no line free text, and one whose colours are in no form that is kept, or whose style was cut: the second is counted', async () => {
    const { nodes, leftOut } = await opened(drawn(box('a', 'HTTPS', 0, 0, WORDS), box('b', 'Plain', 0, 100, 'text;html=1;'), box('c', 'Named', 0, 200, 'text;fillColor=yellow;strokeColor=olive;')))
    expect(nodes.map((node) => [node.label, node.kind, node.style])).toEqual([
      ['HTTPS', 'text', own('text')],
      ['Plain', 'text', own('text')],
      ['Named', 'text', own('text')],
    ])
    expect(leftOut).toEqual([{ kind: 'styles', count: 1 }])
    expect([styleOf(ASSET, true), styleOf(ASSET, false)].map(({ fill, line }) => [fill, line])).toEqual([
      ['#fff2cc', '#d6b656'],
      ['', ''],
    ])
  })

  it('opens a dashed rectangle with no fill as a dashed zone on which nothing lies, of its sides, its name bold, in the colour of its line, which is the one colour that the stage draws a zone in, on a floor that is seen through, and counts none', async () => {
    const { nodes, leftOut } = await opened(drawn(sized('f', 'Bank network', `${FRAME_LINE}fontStyle=1;`, 0, 0, 290, 140)))
    expect(nodes.map((node) => [node.label, node.kind, node.concept, node.position.x, node.position.z, node.size.width, node.size.depth])).toEqual([['Bank network', 'zone', undefined, 145, 70, 290, 140]])
    expect(nodes[0].style).toEqual({ ...own('zone'), fill: '#FF3333', opacity: FLOOR, stroke: '#FF3333', dash: 'dashed', bold: true })
    expect(FLOOR).toBe(createNode({ concept: 'threat-trust-boundary', layerId: 'l1' }).style.opacity)
    expect(leftOut).toEqual([])
  })

  it('reads the colour of the name of a frame as that of every name on the canvas: one that reads there as words is kept, and the red of the library, which reads there as a line and not as words, is left to the app and counted', async () => {
    const { nodes, leftOut } = await opened(drawn(sized('f', 'Bank network', FRAME, 0, 0, 290, 140), sized('g', 'Branch', FRAME.replace('fontColor=#FF3333', 'fontColor=#ff8080'), 0, 200, 290, 140)))
    expect(nodes.map((node) => node.style)).toEqual([
      { ...own('zone'), fill: '#FF3333', opacity: FLOOR, stroke: '#FF3333', dash: 'dashed', bold: true },
      { ...own('zone'), fill: '#FF3333', opacity: FLOOR, stroke: '#FF3333', dash: 'dashed', bold: true, textColor: '#ff8080' },
    ])
    expect(leftOut).toEqual([{ kind: 'styles', count: 1 }])
  })

  it('keeps the dashes of a frame that shapes lie on and of one that holds shapes, frames inside one another too, and counts none of them', async () => {
    const { nodes, leftOut } = await opened(
      drawn(sized('o', 'Outer', FRAME_LINE, 0, 0, 600, 400), sized('i', 'Inner', FRAME_LINE, 40, 40, 300, 200), sized('p', 'Process', 'ellipse;', 80, 80, 80, 80), sized('h', 'Holder', FRAME_LINE, 0, 500, 400, 300), sized('k', 'Held', '', 20, 30, 120, 60, 'h')),
    )
    expect(nodes.map((node) => [node.label, node.kind, node.style.dash])).toEqual([
      ['Outer', 'zone', 'dashed'],
      ['Inner', 'zone', 'dashed'],
      ['Process', 'ellipse', undefined],
      ['Holder', 'zone', 'dashed'],
      ['Held', 'box', undefined],
    ])
    expect(leftOut).toEqual([])
  })

  it('keeps the dashes of every zone that it makes, in the fill of its file where it has one: a dashed swimlane, and a dashed box with a fill that a shape lies on', async () => {
    const { nodes, leftOut } = await opened(drawn(sized('s', 'Lane', 'swimlane;dashed=1;', 0, 0, 300, 200), sized('u', 'Under', 'dashed=1;fillColor=#dae8fc;', 0, 300, 300, 200), sized('m', 'On it', 'ellipse;', 20, 320, 60, 60)))
    expect(nodes.map((node) => [node.label, node.kind, node.style.dash, node.style.fill, node.style.opacity])).toEqual([
      ['Lane', 'zone', 'dashed', own('zone').fill, own('zone').opacity],
      ['Under', 'zone', 'dashed', '#dae8fc', own('zone').opacity],
      ['On it', 'ellipse', undefined, own('ellipse').fill, own('ellipse').opacity],
    ])
    expect(leftOut).toEqual([])
  })

  it('draws a rectangle as a frame only where it says dashes, no fill and a line: a dashed one with a fill, a whole one with no fill and a dashed outline of another kind stay what they were, the dashes counted, and one with no fill and no line stays free text', async () => {
    const others: Array<[style: string, kind: ShapeKind]> = [
      ['dashed=1;', 'box'],
      ['dashed=1;fillColor=#ffffff;', 'box'],
      ['dashed=0;fillColor=none;', 'box'],
      ['fillColor=none;', 'box'],
      ['dashed=1;fillColor=none;strokeColor=none;', 'text'],
      ['ellipse;dashed=1;fillColor=none;', 'ellipse'],
      ['rhombus;dashed=1;fillColor=none;', 'diamond'],
    ]
    const { nodes, leftOut } = await opened(drawn(...others.map(([style], at) => box(`s${at}`, `Item ${at}`, 0, 100 * at, style))))
    expect(nodes.map((node) => [node.kind, node.style.dash])).toEqual(others.map(([, kind]) => [kind, undefined]))
    expect(leftOut).toEqual([{ kind: 'styles', count: others.filter(([style]) => style.includes('dashed=1')).length }])
  })

  it('gives a dashed frame on a page that is no threat model a look and no meaning: a plain zone with dashes and no shape of the pack Threat modelling, in the colour of the app where its file draws it in black or names no colour', async () => {
    const { nodes, leftOut } = await opened(drawn(box('a', 'Start', 0, 0, 'ellipse;'), box('b', 'Step', 0, 100, 'rounded=1;'), sized('f', 'Later', 'dashed=1;fillColor=none;', 300, 0, 200, 160), sized('g', 'Draft', 'dashed=1;fillColor=none;strokeColor=#000000;', 300, 300, 200, 160)))
    expect(nodes.map((node) => [node.label, node.kind, node.concept, node.style])).toEqual([
      ['Start', 'ellipse', undefined, own('ellipse')],
      ['Step', 'roundedBox', undefined, own('roundedBox')],
      ['Later', 'zone', undefined, { ...own('zone'), opacity: FLOOR, dash: 'dashed' }],
      ['Draft', 'zone', undefined, { ...own('zone'), opacity: FLOOR, dash: 'dashed' }],
    ])
    expect(leftOut).toEqual([])
  })

  it('gives the frame its meaning on a page with a sure sign of a threat model, the mark beside it too, and leaves the sign what it is', async () => {
    const { nodes } = await opened(drawn(sized('f', 'Vault', FRAME, 0, 0, 290, 140), sized('s', 'Orders', STORE, 400, 0, 120, 30), sized('m', 'A01', ASSET, 400, 100, 40, 20)))
    expect(nodes.map((node) => [node.label, node.kind, node.concept])).toEqual([
      ['Vault', 'zone', 'threat-trust-boundary'],
      ['Orders', createNode({ concept: 'threat-data-store', layerId: 'l1' }).kind, 'threat-data-store'],
      ['A01', 'box', 'threat-asset'],
    ])
  })

  it('opens a page of 1,000 marks and frames as 500 small boxes and 500 dashed zones, and counts none', { timeout: 60_000 }, async () => {
    const styles = [ASSET, FRAME_LINE, CONTROL, FRAME_LINE, ACTOR, FRAME_LINE]
    const { nodes, leftOut } = await opened(drawn(...Array.from({ length: 1000 }, (_, at) => sized(`s${at}`, `M${at}`, styles[at % styles.length], 200 * (at % 40), 100 * Math.floor(at / 40), 40, 20))))
    expect(nodes).toHaveLength(1000)
    expect(nodes.filter((node) => node.kind === 'box' && node.style.fontSize === SIZE_OF_A_FILE)).toHaveLength(500)
    expect(nodes.filter((node) => node.kind === 'zone' && node.style.dash === 'dashed')).toHaveLength(500)
    expect(leftOut).toEqual([])
  })

  holdsOfEveryFixture()
})
