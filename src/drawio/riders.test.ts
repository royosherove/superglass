import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { groupsOf } from '../model/group'
import type { NodeItem } from '../model/types'
import { cell, drawn, geometry, holdsOfEveryFixture, opened, read, withoutIds } from './testing/file'

/** The style words by which the shape library of draw.io writes the shapes of a threat model, with its own colours. */
const ENTITY = 'rounded=0;whiteSpace=wrap;html=1;'
const PROCESS = 'ellipse;whiteSpace=wrap;html=1;aspect=fixed;'
const STORE = 'shape=partialRectangle;whiteSpace=wrap;html=1;left=0;right=0;fillColor=none;'
const ASSET = 'text;html=1;fillColor=#fff2cc;strokeColor=#d6b656;align=center;'
const CONTROL = 'text;html=1;fillColor=#d5e8d4;strokeColor=#82b366;align=center;'
const ACTOR = 'text;html=1;fillColor=#f8cecc;strokeColor=#b85450;align=center;'
const FRAME = 'rounded=0;whiteSpace=wrap;html=1;dashed=1;strokeColor=#FF3333;strokeWidth=2;fillColor=none;'

const sized = (id: string, label: string, style: string, x: number, y: number, width: number, height: number): string =>
  cell(`id="${id}" value="${label}" style="${style}" vertex="1" parent="1"`, geometry(x, y, width, height))

const store = sized('s', 'Orders', STORE, 800, 0, 120, 30)

/** A box of 120 by 60 whose top left corner is at 200, 300: its middle is at 260, 330. */
const user = sized('u', 'User', ENTITY, 200, 300, 120, 60)

/** A mark of 40 by 20 that lies on the box, near its top left corner. */
const asset = sized('a', 'A01', ASSET, 205, 305, 40, 20)

/** What a row holds of a shape: its words, its kind, what it is of the pack, the place of its middle, and the word of its group. */
const told = (node: NodeItem) => [node.label, node.kind, node.concept, node.position.x, node.position.z, node.groupId]

/** A box under a small yellow text and a circle, on a page with no sign of a threat model. */
const NO_SIGN = drawn(user, asset, sized('p', 'Shop', PROCESS, 500, 300, 80, 80))

/** What the reader made of that page before a mark rode a box. */
const NO_SIGN_AS_IT_WAS = '1514 834a40feb8849bc1'

/** What the reader makes of a file, to the letter: the length of its answer and sixteen letters that change with any letter of it. */
async function lettersOf(fixture: string): Promise<string> {
  const text = JSON.stringify(withoutIds(await read(fixture, 'plan.drawio')))
  return `${text.length} ${createHash('sha256').update(text).digest('hex').slice(0, 16)}`
}

describe('a mark on a box of a draw.io page that is a threat model', () => {
  it('keeps a box a box where a mark alone lies on it: an External entity, the mark above its nearest corner, outside it, and both of one group', async () => {
    const { nodes, doc, leftOut } = await opened(drawn(user, asset, store))
    expect(nodes.map(told)).toEqual([
      ['User', 'box', 'threat-external-entity', 260, 330, 'g1'],
      ['A01', 'box', 'threat-asset', 220, 286, 'g1'],
      ['Orders', nodes[2].kind, 'threat-data-store', 860, 15, undefined],
    ])
    expect(groupsOf(doc)).toEqual([['n1', 'n2']])
    expect(leftOut).toEqual([])
  })

  it('seats each mark at the corner that it lies nearest to, above the box or under it, and the marks of one corner side by side from that corner on', async () => {
    const { nodes, doc } = await opened(
      drawn(user, asset, sized('t', 'T01', ACTOR, 275, 335, 40, 20), sized('c', 'C01', CONTROL, 250, 302, 30, 20), sized('b', 'A02', ASSET, 210, 308, 40, 20), sized('d', 'C02', CONTROL, 202, 338, 30, 20), store),
    )
    expect(nodes.slice(0, 6).map(told)).toEqual([
      ['User', 'box', 'threat-external-entity', 260, 330, 'g1'],
      ['A01', 'box', 'threat-asset', 220, 286, 'g1'],
      ['T01', 'box', 'threat-actor', 300, 374, 'g1'],
      ['C01', 'box', 'threat-control', 305, 286, 'g1'],
      ['A02', 'box', 'threat-asset', 264, 286, 'g1'],
      ['C02', 'box', 'threat-control', 215, 374, 'g1'],
    ])
    expect(groupsOf(doc)).toEqual([['n1', 'n2', 'n3', 'n4', 'n5', 'n6']])
  })

  it('makes a box under a mark and another shape a zone, as before: the mark and the shape stay where the file drew them, in no group', async () => {
    const { nodes, doc } = await opened(drawn(sized('z', 'Office', ENTITY, 0, 0, 400, 300), sized('a', 'A01', ASSET, 10, 10, 40, 20), sized('p', 'Shop', PROCESS, 100, 100, 80, 80), store))
    expect(nodes.slice(0, 3).map(told)).toEqual([
      ['Office', 'zone', undefined, 200, 150, undefined],
      ['A01', 'box', 'threat-asset', 30, 20, undefined],
      ['Shop', 'ellipse', 'threat-process', 140, 140, undefined],
    ])
    expect(groupsOf(doc)).toEqual([])
  })

  it('leaves a mark on the corner of a Trust boundary, and one on a circle, where the file drew it, in no group', async () => {
    const { nodes, doc } = await opened(drawn(sized('f', 'Bank', FRAME, 0, 0, 400, 300), sized('a', 'A01', ASSET, 0, 0, 40, 20), sized('p', 'Shop', PROCESS, 100, 100, 80, 80), sized('c', 'C01', CONTROL, 125, 130, 30, 20), store))
    expect(nodes.slice(0, 4).map(told)).toEqual([
      ['Bank', 'zone', 'threat-trust-boundary', 200, 150, undefined],
      ['A01', 'box', 'threat-asset', 20, 10, undefined],
      ['Shop', 'ellipse', 'threat-process', 140, 140, undefined],
      ['C01', 'box', 'threat-control', 140, 140, undefined],
    ])
    expect(groupsOf(doc)).toEqual([])
  })

  it('gives a mark that lies on two boxes to the smaller, and leaves a mark that lies half on a box where it is', async () => {
    const { nodes } = await opened(
      drawn(sized('w', 'Wide', ENTITY, 0, 0, 300, 100), sized('n', 'Narrow', ENTITY, 250, 0, 100, 100), sized('a', 'A01', ASSET, 255, 5, 40, 20), sized('h', 'T01', ACTOR, 340, 50, 40, 20), store),
    )
    expect(nodes.slice(0, 4).map(told)).toEqual([
      ['Wide', 'box', 'threat-external-entity', 150, 50, undefined],
      ['Narrow', 'box', 'threat-external-entity', 300, 50, 'g2'],
      ['A01', 'box', 'threat-asset', 270, -14, 'g2'],
      ['T01', 'box', 'threat-actor', 360, 60, undefined],
    ])
  })

  it('keeps a box under a small text that is no mark a zone: a text in colours that are no pair of the library, and one with no fill', async () => {
    const { nodes } = await opened(drawn(user, sized('x', 'v9', 'text;html=1;fillColor=#dae8fc;strokeColor=#6c8ebf;', 205, 305, 40, 20), sized('v', 'Vault', ENTITY, 200, 500, 120, 60), sized('y', 'v2', 'text;html=1;', 205, 505, 40, 20), store))
    expect(nodes.slice(0, 4).map(told)).toEqual([
      ['User', 'zone', undefined, 260, 330, undefined],
      ['v9', 'box', undefined, 225, 315, undefined],
      ['Vault', 'zone', undefined, 260, 530, undefined],
      ['v2', 'text', undefined, 225, 515, undefined],
    ])
  })

  it('reads no mark as a rider on a page with no sure sign: a box under a small yellow text opens to the letter as it did before, a zone', async () => {
    expect(await lettersOf(NO_SIGN)).toBe(NO_SIGN_AS_IT_WAS)
    const { nodes } = await opened(NO_SIGN)
    expect(nodes.map(told)).toEqual([
      ['User', 'zone', undefined, 260, 330, undefined],
      ['A01', 'box', undefined, 225, 315, undefined],
      ['Shop', 'ellipse', undefined, 540, 340, undefined],
    ])
  })

  it('seats the 998 marks of one box of a page of 1,000 shapes, each once, in one group with it', { timeout: 60_000 }, async () => {
    const marks = Array.from({ length: 998 }, (_, at) => sized(`m${at}`, `A${at}`, ASSET, 10 + (at % 30) * 45, 10 + Math.floor(at / 30) * 25, 40, 20))
    const { nodes, doc } = await opened(drawn(sized('big', 'Bank', ENTITY, 0, 0, 1400, 900), ...marks, sized('s', 'Orders', STORE, 2000, 0, 120, 30)))
    expect(nodes).toHaveLength(1000)
    expect(nodes[0].kind).toBe('box')
    expect(groupsOf(doc).map((group) => group.length)).toEqual([999])
    expect(new Set(nodes.slice(1, 999).map((node) => `${node.position.x} ${node.position.z}`)).size).toBe(998)
    expect(nodes.slice(1, 999).every((node) => node.position.z === -14 || node.position.z === 914)).toBe(true)
  })

  holdsOfEveryFixture()
})
