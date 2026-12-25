// @vitest-environment jsdom
import { createHash } from 'node:crypto'
import JSZip from 'jszip'
import { beforeAll, describe, expect, it } from 'vitest'
import { officialArtReady } from '../art'
import { createDocument, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument, NodeItem } from '../model/types'
import { buildPptx } from './pptx'

/*
 * The deck of a drawing with a zone is the deck that this table keeps, slide by slide and byte for byte: over
 * zones that the frames of the parts of a large drawing cut, whole zones at every turn, narrow zones whose
 * corner radius is half their short side, the kinds of title, a zone of an inner diagram, and a zone
 * beside other kinds of shape. zoneSlideAsBefore.test.ts keeps the zones 600 by 400 and 400 by 600 at a turn
 * of 0, 30, 89, 90, 91, 180 and 270: no deck of it is kept here a second time.
 *
 * A sum is the first twelve letters of the SHA-256 of every slide of the deck, in the order of the deck:
 * `sumOf(drawing)`. `KEPT` holds the sums of each row, in the order of its decks. A deck that changes on
 * purpose gets its sum anew that way: the row that fails prints the sums of its decks as they are written.
 */

const NAME = 'Crates that leave by the night ferry'
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4GBgYGJAQoAHxcCAk+Uzr4AAAAASUVORK5CYII='

interface Asked {
  width: number
  depth: number
  sign?: boolean
  radius?: number
  turn?: number
  letters?: number
  name?: string
  mono?: boolean
  /** A picture on the floor of the zone. */
  floor?: boolean
}

function zoneOf(layerId: string, { width, depth, sign, radius, turn = 0, letters, name = NAME, mono, floor }: Asked): NodeItem {
  const zone = createNode({ id: 'zone', kind: 'zone', layerId, label: name })
  const style = { ...zone.style, ...(radius !== undefined && { radius }), ...(letters !== undefined && { fontSize: letters }), ...(mono && { font: 'mono' as const }) }
  return { ...zone, size: { ...zone.size, width, depth }, rotation: turn, style, ...(sign && { concept: 'aws-account' }), ...(floor && { imageSrc: PNG }) }
}

/** A drawing of one zone. */
function alone(asked: Asked): ArchDocument {
  const doc = createDocument('Quay')
  doc.nodes.zone = zoneOf(doc.layers[0].id, asked)
  return doc
}

/** A drawing too large for one slide, with a zone 4800 by 300 that the frames of its parts cut: along its long side, or along its short side. */
function cut(along: 'long' | 'short', asked: Omit<Asked, 'width' | 'depth'>): ArchDocument {
  const doc = createDocument('Quay')
  const layerId = doc.layers[0].id
  const zone = zoneOf(layerId, { ...asked, ...(along === 'long' ? { width: 4800, depth: 300 } : { width: 300, depth: 4800 }) })
  doc.nodes.zone = { ...zone, position: along === 'long' ? { ...zone.position, x: 2200, z: 0 } : { ...zone.position, x: 0, z: 2200 } }
  for (let at = 0; at < 12; at++) doc.nodes[`crate${at}`] = createNode({ id: `crate${at}`, kind: 'box', layerId, label: `Crate ${at}`, ...(along === 'long' ? { x: 400 * at } : { z: 400 * at }) })
  return doc
}

/** A drawing of one box with a diagram inside it, which holds the zone: the deck has a slide of that diagram. */
function inside(asked: Asked): ArchDocument {
  const doc = createDocument('Quay')
  const inner = newSubDiagram('Shed', 'g_shed')
  inner.nodes.zone = zoneOf(inner.layers[0].id, asked)
  doc.diagrams = { [inner.id]: inner }
  doc.nodes.shed = { ...createNode({ id: 'shed', kind: 'box', layerId: doc.layers[0].id, label: 'Shed' }), explodesTo: inner.id }
  return doc
}

/** A drawing of the zone with a box, a rounded box that says a radius and a picture beside it. */
function beside(asked: Asked): ArchDocument {
  const doc = alone(asked)
  const layerId = doc.layers[0].id
  doc.nodes.box = createNode({ id: 'box', kind: 'box', layerId, label: 'Winch', x: 700 })
  const round = createNode({ id: 'round', kind: 'roundedBox', layerId, label: 'Hoist', x: 700, z: 200 })
  doc.nodes.round = { ...round, style: { ...round.style, radius: 30 } }
  doc.nodes.picture = { ...createNode({ id: 'picture', kind: 'image', layerId, label: 'Chart', x: 700, z: 400 }), imageSrc: PNG }
  return doc
}

async function sumOf(doc: ArchDocument): Promise<string> {
  const zip = await JSZip.loadAsync(await (await buildPptx(doc, { slideTitles: false })).arrayBuffer())
  const slides = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => a.length - b.length || a.localeCompare(b))
  const sum = createHash('sha256')
  for (const name of slides) sum.update(await zip.files[name].async('string'))
  return sum.digest('hex').slice(0, 12)
}

const RADII = [undefined, 0.5, 14, 15, 60, 150, 200, 5000] as const
const saidRadius = (radius: number | undefined): string => (radius === undefined ? 'no radius' : `a radius of ${radius}`)
const saidSign = (sign: boolean): string => (sign ? 'a sign' : 'no sign')

/** The rows of the table: what each says and the drawings of its decks. */
const ROWS: [says: string, decks: ArchDocument[]][] = []

for (const along of ['long', 'short'] as const)
  for (const sign of [true, false])
    ROWS.push([
      `a zone that the frames of a large drawing cut along its ${along} side, with ${saidSign(sign)}, at ${RADII.map(saidRadius).join(', ')}`,
      RADII.map((radius) => cut(along, { sign, radius })),
    ])

/** The turns that zoneSlideAsBefore.test.ts does not keep. */
const TURNS = [45, 135, -90, 450] as const
for (const sign of [true, false])
  for (const radius of RADII) {
    // That table keeps no radius, 14, 60 and 200 with no turn.
    const turns = radius === undefined || [14, 60, 200].includes(radius) ? TURNS : [0, ...TURNS]
    ROWS.push([`a zone 600 by 400 with ${saidSign(sign)} and ${saidRadius(radius)}, turned ${turns.join(', ')}`, turns.map((turn) => alone({ width: 600, depth: 400, sign, radius, turn }))])
  }

/** Zones whose corner radius is half their short side: four that are narrow as they stand, and one that is narrow on its side. */
const NARROW = [
  { width: 60, depth: 180 },
  { width: 80, depth: 200 },
  { width: 100, depth: 240 },
  { width: 150, depth: 320 },
  { width: 400, depth: 80 },
] as const
for (const size of NARROW)
  for (const sign of [true, false])
    ROWS.push([
      `a zone ${size.width} by ${size.depth} with ${saidSign(sign)} and a radius of half its short side, with letters of 14 and of 30, turned 0, 90 and 180`,
      [14, 30].flatMap((letters) => [0, 90, 180].map((turn) => alone({ ...size, sign, radius: Math.min(size.width, size.depth) / 2, letters, turn }))),
    ])

const TITLES: [says: string, asked: Partial<Asked>][] = [
  ['its title in the monospace font', { mono: true }],
  ['no title', { name: '' }],
  ['a title of several paragraphs', { name: 'Crates for the ferry\nBarrels for the barge\n\nSacks for the cart' }],
  ['a title of one word wider than its room', { name: 'Harbourmasterswarehousekeepersundernightwatchmenoftheouterquayandtheinnerbasin' }],
]
for (const [says, asked] of TITLES)
  ROWS.push([
    `a zone 600 by 400 with a sign and ${says}, at no radius and at 200, turned 0 and 90`,
    [undefined, 200].flatMap((radius) => [0, 90].map((turn) => alone({ width: 600, depth: 400, sign: true, radius, turn, ...asked }))),
  ])

ROWS.push(['a zone 600 by 400 with a sign and a radius of 200 in a diagram inside a shape, turned 0 and 90', [0, 90].map((turn) => inside({ width: 600, depth: 400, sign: true, radius: 200, turn }))])
ROWS.push([
  'a zone 600 by 400 with a sign and a picture on its floor beside a box, a rounded box that says a radius and a picture, at no radius and at 200',
  [undefined, 200].map((radius) => beside({ width: 600, depth: 400, sign: true, radius, floor: true })),
])

const KEPT: Record<string, string> = {
  'a zone that the frames of a large drawing cut along its long side, with a sign, at no radius, a radius of 0.5, a radius of 14, a radius of 15, a radius of 60, a radius of 150, a radius of 200, a radius of 5000':
    '513b1694e892 ed31b9b79884 513b1694e892 46ef1bdc096c e30455bc4fe9 1ab025262569 1ab025262569 1ab025262569',
  'a zone that the frames of a large drawing cut along its long side, with no sign, at no radius, a radius of 0.5, a radius of 14, a radius of 15, a radius of 60, a radius of 150, a radius of 200, a radius of 5000':
    '307d6a56303a a28d64a5493f 307d6a56303a 0108788397c5 af2a07311245 5a60d1e45f15 5a60d1e45f15 5a60d1e45f15',
  'a zone that the frames of a large drawing cut along its short side, with a sign, at no radius, a radius of 0.5, a radius of 14, a radius of 15, a radius of 60, a radius of 150, a radius of 200, a radius of 5000':
    '9e91289bbcac 1a7c5777b167 9e91289bbcac e471222d3c38 0c1d4efa3320 57189e52a433 57189e52a433 57189e52a433',
  'a zone that the frames of a large drawing cut along its short side, with no sign, at no radius, a radius of 0.5, a radius of 14, a radius of 15, a radius of 60, a radius of 150, a radius of 200, a radius of 5000':
    'de3d3d36b741 4a10b43d9e03 de3d3d36b741 cff6da5082de 896f274c9131 a941477aad35 a941477aad35 a941477aad35',
  'a zone 600 by 400 with a sign and no radius, turned 45, 135, -90, 450':
    '9738ae5aa290 fa1720dd1f66 97fe448362e9 ee177edd0e26',
  'a zone 600 by 400 with a sign and a radius of 0.5, turned 0, 45, 135, -90, 450':
    '2c7b904ac366 20ff9e439255 3de98858649e 0a925f8ab542 39c00028db51',
  'a zone 600 by 400 with a sign and a radius of 14, turned 45, 135, -90, 450':
    '9738ae5aa290 fa1720dd1f66 97fe448362e9 ee177edd0e26',
  'a zone 600 by 400 with a sign and a radius of 15, turned 0, 45, 135, -90, 450':
    'a3e6c1db5916 575b106939be e9e97b1c73c8 270e26f6ad5a a4f4963655b8',
  'a zone 600 by 400 with a sign and a radius of 60, turned 45, 135, -90, 450':
    'b0792f455184 99dd85dcd122 113d932e5d7a 7fe30307ba87',
  'a zone 600 by 400 with a sign and a radius of 150, turned 0, 45, 135, -90, 450':
    '1955fef03313 7336e327d44c f47f949edc2d 14811e4175cd ac8ace320329',
  'a zone 600 by 400 with a sign and a radius of 200, turned 45, 135, -90, 450':
    'a8b8b30cc68a 7daef28a0cbb 9cde22d9805c b67ce8c6813e',
  'a zone 600 by 400 with a sign and a radius of 5000, turned 0, 45, 135, -90, 450':
    'df1b36511acc a8b8b30cc68a 7daef28a0cbb 9cde22d9805c b67ce8c6813e',
  'a zone 600 by 400 with no sign and no radius, turned 45, 135, -90, 450':
    '8427d459c565 73b7970bd9ab 97c170642623 450b58da048a',
  'a zone 600 by 400 with no sign and a radius of 0.5, turned 0, 45, 135, -90, 450':
    '3864c33dfdf1 15b7d7222370 c061beaebb2f d69ce067a806 03caa499e54a',
  'a zone 600 by 400 with no sign and a radius of 14, turned 45, 135, -90, 450':
    '8427d459c565 73b7970bd9ab 97c170642623 450b58da048a',
  'a zone 600 by 400 with no sign and a radius of 15, turned 0, 45, 135, -90, 450':
    '97acae4bf523 245fc4d19aef 6f6dfdd4adec 440a87bf71e1 80adb1e030fa',
  'a zone 600 by 400 with no sign and a radius of 60, turned 45, 135, -90, 450':
    '07fe916061de ec520d2069e8 71f9c2611c60 b38ee149c4db',
  'a zone 600 by 400 with no sign and a radius of 150, turned 0, 45, 135, -90, 450':
    'e1e906126513 ff8352776461 795eb8cdaaab b6017c0269e1 8215f22b8dbd',
  'a zone 600 by 400 with no sign and a radius of 200, turned 45, 135, -90, 450':
    'f80098a0aa64 29b54eb19d6f 1cd152de9432 f476700e7fa3',
  'a zone 600 by 400 with no sign and a radius of 5000, turned 0, 45, 135, -90, 450':
    'dda92e67dd44 f80098a0aa64 29b54eb19d6f 1cd152de9432 f476700e7fa3',
  'a zone 60 by 180 with a sign and a radius of half its short side, with letters of 14 and of 30, turned 0, 90 and 180':
    '99acb5a9e470 dbeb1b252e58 3d3f732e8416 df18da274cb4 cac776836262 ca974abd6845',
  'a zone 60 by 180 with no sign and a radius of half its short side, with letters of 14 and of 30, turned 0, 90 and 180':
    '64ed671e7861 359f56bb0d48 6bd5f8cfcbd2 97d1f7ae438d 610367bcf4ef 65a83f82bb0d',
  'a zone 80 by 200 with a sign and a radius of half its short side, with letters of 14 and of 30, turned 0, 90 and 180':
    'a0efae6ec216 5f6cf5c60aec ae008aa0be63 0e4d6dd6aacb 08adaaa31773 f3ae4b90a623',
  'a zone 80 by 200 with no sign and a radius of half its short side, with letters of 14 and of 30, turned 0, 90 and 180':
    'afb277b68d73 d022daf522b9 ddf8bb8d37e9 11ca850e2196 33ee3dfa2d5b fc92fcf2c7d8',
  'a zone 100 by 240 with a sign and a radius of half its short side, with letters of 14 and of 30, turned 0, 90 and 180':
    '48ac61de0262 e9c08c38d332 d91bab298a5b 875158c97e7d b464592c499b d28b8d37e030',
  'a zone 100 by 240 with no sign and a radius of half its short side, with letters of 14 and of 30, turned 0, 90 and 180':
    'f40b1cdc8a03 0f30965154cf d6ba90b45284 f5887cf3fe4c 77914f9f89b6 64d8904a2f3b',
  'a zone 150 by 320 with a sign and a radius of half its short side, with letters of 14 and of 30, turned 0, 90 and 180':
    '7a753dbeab14 b1661f76ee46 18c9484105d0 17678759d974 a25ddb32cc96 1dd2e4a0b9ed',
  'a zone 150 by 320 with no sign and a radius of half its short side, with letters of 14 and of 30, turned 0, 90 and 180':
    '9333707adfe4 c07179ed7653 4c8390b1bd78 0f1b2fa7b80c b1b2c038baa6 5d4134300471',
  'a zone 400 by 80 with a sign and a radius of half its short side, with letters of 14 and of 30, turned 0, 90 and 180':
    'bdda539dce9c 569ad03d7fe9 2af59a805bf8 141a3a027ce3 831331dd4128 b11307d2ec6e',
  'a zone 400 by 80 with no sign and a radius of half its short side, with letters of 14 and of 30, turned 0, 90 and 180':
    'f5565a157451 d6b30b8bc727 9579a394db33 c998482455fb af409f1c1948 4ad6c9cc2de0',
  'a zone 600 by 400 with a sign and its title in the monospace font, at no radius and at 200, turned 0 and 90':
    '5b190d11528c 1713454c3779 2f2f2924abd1 46e7bbc41691',
  'a zone 600 by 400 with a sign and no title, at no radius and at 200, turned 0 and 90':
    'a350218d3251 de9873b4066c 97ed6c665c49 5e7fb58a8086',
  'a zone 600 by 400 with a sign and a title of several paragraphs, at no radius and at 200, turned 0 and 90':
    '2516c3e4758e 7def2b33699f c10617069841 d7b78625f30d',
  'a zone 600 by 400 with a sign and a title of one word wider than its room, at no radius and at 200, turned 0 and 90':
    '2b4eeae18a72 d8a448b2479f d553194f1009 63b447f6448f',
  'a zone 600 by 400 with a sign and a radius of 200 in a diagram inside a shape, turned 0 and 90':
    'b1d43de36e9c 165a0be9b2d2',
  'a zone 600 by 400 with a sign and a picture on its floor beside a box, a rounded box that says a radius and a picture, at no radius and at 200':
    'c7addecffd55 c05d8c68e54a',
}

beforeAll(async () => {
  await officialArtReady(alone({ width: 600, depth: 400, sign: true }))
})

describe('the deck of a drawing with a zone, byte for byte as it is kept', () => {
  it('keeps a row of sums for every row of the table, and 300 decks at the most', () => {
    expect(Object.keys(KEPT)).toEqual(ROWS.map(([says]) => says))
    expect(ROWS.reduce((count, [, decks]) => count + decks.length, 0)).toBeLessThanOrEqual(300)
  })

  it.each(ROWS)('%s', async (says, decks) => {
    const sums: string[] = []
    for (const deck of decks) sums.push(await sumOf(deck))
    expect(sums.join(' ')).toBe(KEPT[says])
  }, 120_000)
})
