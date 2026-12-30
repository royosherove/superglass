import { describe, expect, it } from 'vitest'
import { hasOfficialArt } from '../../art'
import { INK_DARK, INK_LIGHT } from '../../model/colors'
import { asDrawn } from '../../model/shapeColours'
import { BACKGROUNDS, CONCEPTS, createNode, PALETTE } from '../../model/defaults'
import type { NodeItem, NodeStyle, ShapeKind } from '../../model/types'
import { isMixed, MIXED } from '../inspector/mixed'
import { pairOf, rowsOf, ruleOf } from './pair'

/**
 * The pair of a selection: which of the three rows it has, what the chip shows and is called, and what a row
 * writes into each shape. The table of the brief (rule 1), kind by kind, as the one rule of
 * model/shapeColours.ts answers it.
 */

const colour = (id: string) => PALETTE.find((s) => s.id === id)!.color.toLowerCase()
const DARK = BACKGROUNDS[0].color
const LIGHT = '#ffffff'
/** The orange AWS drew Lambda's square in. */
const AWS_ORANGE = '#ed7100'

let made = 0
const shape = (kind: ShapeKind, style: Partial<NodeStyle> = {}): NodeItem => createNode({ id: `n${++made}`, layerId: 'l', kind, style })
/** A concept as a new drawing gives it: in the shape theme "Icon tiles". */
const inTiles = (concept: string, style: Partial<NodeStyle> = {}): NodeItem => {
  const node = createNode({ id: `n${++made}`, layerId: 'l', concept, theme: 'tiles' })
  return { ...node, style: { ...node.style, ...style } }
}
const rowNames = (nodes: NodeItem[], canvas = DARK) => pairOf(nodes, canvas).rows.map((r) => r.row)
const row = (nodes: NodeItem[], name: string, canvas = DARK) => pairOf(nodes, canvas).rows.find((r) => r.row === name)!

describe('the rows one shape has', () => {
  it('a box, a note and every drawn shape: a background and the name on it', () => {
    for (const kind of ['box', 'roundedBox', 'diamond', 'cylinder', 'note'] as const) expect(rowsOf(shape(kind))).toEqual(['background', 'text'])
  })

  it('a zone: its floor and its title', () => {
    expect(rowsOf(shape('zone'))).toEqual(['background', 'text'])
  })

  it('a free text: its words alone', () => {
    expect(rowsOf(shape('text'))).toEqual(['text'])
  })

  it('a person, a standing figure and an image: a background and the name under them', () => {
    for (const kind of ['person', 'actor', 'image'] as const) expect(rowsOf(shape(kind))).toEqual(['background', 'nameUnder'])
  })

  it('a tile: its background, the mark on it, and the name under it', () => {
    const tile = inTiles('model')
    expect(tile.kind).toBe('art')
    expect(hasOfficialArt(tile)).toBe(false)
    expect(rowsOf(tile)).toEqual(['background', 'text', 'nameUnder'])
  })

  it("AWS Lambda as AWS's own icon: the three rows of any tile", () => {
    const lambda = inTiles('aws-lambda')
    expect(hasOfficialArt(lambda)).toBe(true)
    expect(rowsOf(lambda)).toEqual(['background', 'text', 'nameUnder'])
  })
})

describe('the pair of one shape', () => {
  it('a white box shows white with the dark letter its name is drawn in, and is called by both', () => {
    const pair = pairOf([shape('roundedBox')], DARK)
    expect(pair.sample).toBe('#ffffff')
    expect(pair.letter).toBe(INK_DARK)
    expect(pair.name).toBe('Background and text colours: White, Auto')
    expect(pair.resting).toBeUndefined()
    expect(pair.repainted).toBeUndefined()
  })

  it('an orange box with white words is called "Orange, White"', () => {
    const pair = pairOf([shape('box', { fill: colour('orange'), textColor: '#FFFFFF' })], DARK)
    expect(pair.sample).toBe(colour('orange'))
    expect(pair.letter).toBe('#ffffff')
    expect(pair.name).toBe('Background and text colours: Orange, White')
  })

  it('a colour that is none of the palette is called by its code', () => {
    expect(pairOf([shape('box', { fill: '#123456' })], DARK).name).toBe('Background and text colours: #123456, Auto')
  })

  it('a tile nobody recoloured: the letter is the mark as its picture was drawn, and no colour is chosen yet', () => {
    const tile = inTiles('model')
    const pair = pairOf([tile], DARK)
    const text = row([tile], 'text')
    expect(pair.sample).toBe(tile.style.fill.toLowerCase())
    expect(text.paints).toBe('mark')
    expect(text.unchosen).toBe(true)
    expect(pair.letter).toBe(text.drawn)
    expect([INK_DARK, INK_LIGHT]).toContain(text.auto)
  })

  it('a tile in one colour whose mark colour nobody chose: the letter is the ink that reads on its fill, not the mark as its picture was drawn', () => {
    const made = inTiles('always-on-agent')
    expect(row([made], 'text').drawn).not.toBe(row([made], 'text').auto)
    const text = row([inTiles('always-on-agent', { iconMode: 'mono' })], 'text')
    expect(text.unchosen).toBe(true)
    expect(text.drawn).toBe(text.auto)
  })

  it('an orange tile with a white mark is called "Orange, White", and "As drawn" is offered for it', () => {
    const tile = inTiles('model', { fill: colour('orange'), markColor: '#ffffff' })
    const pair = pairOf([tile], DARK)
    expect(pair.name).toBe('Background and text colours: Orange, White')
    expect(pair.letter).toBe('#ffffff')
    expect(row([tile], 'text').unchosen).toBe(false)
    expect(pair.repainted).toEqual({ ids: [tile.id], makers: false })
  })

  it('a mark left to the app is drawn in the ink that reads on the fill', () => {
    const text = row([inTiles('model', { fill: colour('ink'), markColor: 'auto' })], 'text')
    expect(text.value).toBe('auto')
    expect(text.drawn).toBe(INK_LIGHT)
  })

  it('the name under a tile is drawn in the ink that reads on the canvas, dark or light', () => {
    const tile = inTiles('model')
    expect(row([tile], 'nameUnder', DARK).value).toBe('auto')
    expect(row([tile], 'nameUnder', DARK).drawn).not.toBe(row([tile], 'nameUnder', LIGHT).drawn)
    expect(row([tile], 'nameUnder', DARK).auto).toBe(row([tile], 'nameUnder', DARK).drawn)
  })

  it('"Auto" of a name keeps saying what the app would choose after a colour was chosen', () => {
    const text = row([shape('box', { fill: colour('ink'), textColor: colour('red') })], 'text')
    expect(text.drawn).toBe(colour('red'))
    expect(text.auto).toBe(INK_LIGHT)
  })

  it('a free text has the letter alone, and "Background" rests because a text has no body', () => {
    const pair = pairOf([shape('text')], DARK)
    expect(pair.sample).toBeNull()
    expect(pair.letter).not.toBeNull()
    expect(pair.resting).toBe('text')
    expect(pair.rows.find((r) => r.row === 'text')?.paints).toBe('words')
    expect(pair.name).toBe('Background and text colours: none, Auto')
  })

  it('a zone has a background and the letter of its title', () => {
    const pair = pairOf([shape('zone')], DARK)
    expect(pair.rows.map((r) => r.row)).toEqual(['background', 'text'])
    expect(pair.rows[1].paints).toBe('name')
    expect(pair.letter).not.toBeNull()
  })

  it('a person and an image have no letter: nothing is written or drawn on them', () => {
    expect(pairOf([shape('person')], DARK).letter).toBeNull()
    expect(pairOf([shape('image')], DARK).name).toMatch(/^Background and text colours: .+, none$/)
  })

  it("AWS Lambda nobody recoloured shows AWS's own orange and its white sign, whatever fill is stored", () => {
    const pair = pairOf([inTiles('aws-lambda', { fill: colour('blue') })], DARK)
    expect(pair.sample).toBe(AWS_ORANGE)
    expect(pair.letter).toBe('#ffffff')
    expect(pair.name).toBe('Background and text colours: #ED7100, White')
    expect(pair.resting).toBeUndefined()
    expect(pair.repainted).toBeUndefined()
    expect(pair.makersIcons).toBe(1)
  })

  it('AWS Lambda in a person\'s colours shows them, and "As drawn" says whose colours come back', () => {
    const pair = pairOf([inTiles('aws-lambda', { fill: colour('blue'), markColor: colour('yellow') })], DARK)
    expect(pair.name).toBe('Background and text colours: Blue, Yellow')
    expect(pair.repainted).toMatchObject({ makers: true })
  })

  it.each(['slack', 'github', 'aws-lambda'])('"As drawn" is offered for a %s whose background alone a person chose, and no longer once it is given back', (concept) => {
    const blue = inTiles(concept, ruleOf('background', colour('blue'))(inTiles(concept)) ?? {})
    expect(pairOf([inTiles(concept)], DARK).repainted).toBeUndefined()
    expect(pairOf([blue], DARK).repainted).toEqual({ ids: [blue.id], makers: concept === 'aws-lambda' })
    expect(pairOf([{ ...blue, style: { ...blue.style, ...asDrawn(blue) } }], DARK).repainted).toBeUndefined()
  })

  it('every picture of "Icon tiles", the kinds of the rail among them: the row "Text" where it draws a mark; Person, Traces, C4 person, the Trust boundary line and the pack "Everyday things", painted whole, alone draw none', () => {
    const everyday = CONCEPTS.map(({ id }) => id).filter((id) => id.startsWith('everyday-'))
    const tiles = CONCEPTS.map((concept) => inTiles(concept.id))
    expect(tiles.filter((node) => !rowsOf(node).includes('text')).map((node) => node.concept)).toEqual(['person', 'traces', 'c4-person', 'threat-trust-line', ...everyday])
    expect(everyday).toHaveLength(16)
    expect(rowsOf(inTiles('ephemeral-agent'))).toEqual(['background', 'text', 'nameUnder'])
  })
})

describe('the pair of several shapes', () => {
  it('three alike are the pair of one', () => {
    const three = [shape('box'), shape('box'), shape('box')]
    const pair = pairOf(three, DARK)
    expect(pair.name).toBe(pairOf([three[0]], DARK).name)
    expect(pair.rows[0].ids).toEqual(three.map((n) => n.id))
  })

  it('three that differ in their background read "Mixed" in that half alone', () => {
    const pair = pairOf([shape('box', { fill: colour('red') }), shape('box', { fill: colour('blue') }), shape('box', { fill: colour('green') })], DARK)
    expect(isMixed(pair.sample)).toBe(true)
    expect(isMixed(pair.letter)).toBe(false)
    expect(pair.name).toBe('Background and text colours: Mixed, Auto')
  })

  it('three that differ in their text read "Mixed" in that half alone', () => {
    const fill = colour('ink')
    const pair = pairOf([shape('box', { fill, textColor: colour('red') }), shape('box', { fill, textColor: colour('yellow') }), shape('box', { fill })], DARK)
    expect(pair.sample).toBe(fill)
    expect(pair.letter).toBe(MIXED)
    expect(pair.name).toBe('Background and text colours: Ink, Mixed')
  })

  it('a box, a tile and a person together: three rows, each with the shapes that have it', () => {
    const box = shape('box')
    const tile = inTiles('model')
    const person = shape('person')
    expect(pairOf([box, tile, person], DARK).rows.map((r) => [r.row, r.ids])).toEqual([
      ['background', [box.id, tile.id, person.id]],
      ['text', [box.id, tile.id]],
      ['nameUnder', [tile.id, person.id]],
    ])
  })

  it('a box and a tile in one pair of colours are one pair: the name on the one, the mark on the other', () => {
    const pair = pairOf([shape('box', { fill: colour('orange'), textColor: '#ffffff' }), inTiles('model', { fill: colour('orange'), markColor: '#ffffff' })], DARK)
    expect(pair.name).toBe('Background and text colours: Orange, White')
    expect(pair.letter).toBe('#ffffff')
  })

  it("AWS's icon among other shapes has its rows as they have theirs", () => {
    const box = shape('box', { fill: colour('blue') })
    const lambda = inTiles('aws-lambda')
    const pair = pairOf([box, lambda], DARK)
    expect(pair.rows.find((r) => r.row === 'background')?.ids).toEqual([box.id, lambda.id])
    expect(isMixed(pair.sample)).toBe(true)
    expect(pair.makersIcons).toBe(1)
  })

  it('texts say "The words", names "The name on the shape", tiles "The mark on the shape", and unlike shapes nothing', () => {
    const paints = (nodes: NodeItem[]) => pairOf(nodes, DARK).rows.find((r) => r.row === 'text')?.paints
    expect(paints([shape('text'), shape('text')])).toBe('words')
    expect(paints([shape('box'), shape('note')])).toBe('name')
    expect(paints([inTiles('model'), inTiles('aws-lambda')])).toBe('mark')
    expect(paints([shape('box'), shape('text')])).toBeUndefined()
    expect(paints([shape('box'), inTiles('model')])).toBeUndefined()
  })

  it('texts alone: "Background" rests; a text among shapes that have a body: it does not', () => {
    expect(pairOf([shape('text'), shape('text')], DARK).resting).toBe('text')
    expect(rowNames([shape('text'), shape('box')])).toEqual(['background', 'text'])
    expect(pairOf([shape('text'), shape('box')], DARK).resting).toBeUndefined()
  })
})

describe('what a row writes into one shape', () => {
  it('"Background" writes the fill, and beside it the automatic mark colour on a picture that has none yet', () => {
    expect(ruleOf('background', '#ff0000')(shape('box'))).toEqual({ fill: '#ff0000' })
    expect(ruleOf('background', '#ff0000')(inTiles('model'))).toEqual({ fill: '#ff0000', markColor: 'auto' })
    expect(ruleOf('background', '#ff0000')(inTiles('aws-lambda'))).toEqual({ fill: '#ff0000', markColor: 'auto' })
    expect(ruleOf('background', '#ff0000')(shape('text'))).toBeNull()
  })

  it('"Text" writes the name\'s colour on a box and the mark\'s on a tile, and nothing on a person', () => {
    expect(ruleOf('text', 'auto')(shape('box'))).toEqual({ textColor: 'auto' })
    expect(ruleOf('text', '#ffffff')(inTiles('model'))).toEqual({ markColor: '#ffffff' })
    expect(ruleOf('text', '#ffffff')(shape('person'))).toBeNull()
  })

  it("the first text colour of AWS's icon is written with the square's own colour, so that nothing else changes", () => {
    const patch = ruleOf('text', '#ffffff')(inTiles('aws-lambda', { fill: colour('blue') }))
    expect(patch?.markColor).toBe('#ffffff')
    expect(patch?.fill?.toLowerCase()).toBe(AWS_ORANGE)
  })

  it('"Name under the shape" writes the name\'s colour and nothing else', () => {
    expect(ruleOf('nameUnder', '#ffffff')(inTiles('model'))).toEqual({ textColor: '#ffffff' })
  })
})
