import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, defaultShapeTheme, shapeThemes } from '../../art/registry'
import { createNode } from '../../model/defaults'
import type { ID, NodeItem } from '../../model/types'
import { loadSample } from '../../samples/index'
import { quickestOf, steadyMs } from '../../testing/time'
import type { Box } from '../factory/plateLayout'
import { boxesMeet, layOutNames, NAME_AIR, NAME_CLEAR, namePlaces } from './nameRules'
import type { NameAsk, NameLayout, NameOptions, NamePlace, NameStage } from './nameRules'
import drawing from './ShapeNames.tsx?raw'
import { walledIn } from './testkit'
import { notesStoodOn, textAndNoteBoxes } from './textsAndNotes'

/**
 * The texts and notes that a readable name keeps clear of: which shapes they are, by the one answer that
 * also says which shapes get no readable name; and what the names do among them. Their boxes are more boxes of
 * what stands before every name (`before`), so the rule keeps a name off them as off a plate: it takes its
 * next place or does not show, and a name in hand stands further out. One thing is the texts' and notes' own:
 * the name of a shape that stands on a note, or under a text that is laid over it, may lie on that one.
 */

const box = (x: number, y: number, width = 24, height = 24): Box => ({ x, y, width, height })
const LAYER = 'layer'
const shape = (id: ID, more: Partial<Parameters<typeof createNode>[0]> = {}): NodeItem => createNode({ id, layerId: LAYER, ...more })
/** The shapes as a drawing sees them, one beside the other, and the document's shapes by their ids. */
function seen(nodes: readonly NodeItem[]): { shapes: Array<{ id: ID; box: Box }>; byId: Record<ID, NodeItem> } {
  return { shapes: nodes.map((node, index) => ({ id: node.id, box: box(100 + index * 60, 100) })), byId: Object.fromEntries(nodes.map((node) => [node.id, node])) }
}

describe('the boxes of the texts and notes that a drawing shows', () => {
  it('a sticky note and a text among the shapes: their two boxes and no other, in the order of the shapes', () => {
    const { shapes, byId } = seen([shape('box', { kind: 'box' }), shape('note', { kind: 'note' }), shape('picture', { kind: 'image' }), shape('text', { kind: 'text' })])
    const boxes = textAndNoteBoxes(shapes, byId)
    expect(boxes).toEqual([shapes[1].box, shapes[3].box])
    // The very boxes of the shapes, not copies: the rule tells a box by itself.
    expect(boxes[0]).toBe(shapes[1].box)
  })

  it('a box, a picture and a shape of a pack that its theme draws as a picture: none', () => {
    const drawn = shape('secret', { concept: 'secret', theme: defaultShapeTheme() })
    expect(drawn.kind).toBe('art')
    const { shapes, byId } = seen([shape('box', { kind: 'box' }), shape('picture', { kind: 'image' }), drawn])
    expect(textAndNoteBoxes(shapes, byId)).toEqual([])
  })

  it('the same shape of a pack where the theme draws it as a note: its box', () => {
    const plain = shape('secret', { concept: 'secret', theme: CLASSIC_THEME })
    expect(plain.kind).toBe('note')
    const { shapes, byId } = seen([shape('box', { kind: 'box' }), plain])
    expect(textAndNoteBoxes(shapes, byId)).toEqual([shapes[1].box])
  })

  it('a shape that the drawing does not show, and a shape that the document no longer has, give none', () => {
    const { shapes, byId } = seen([shape('note', { kind: 'note' }), shape('text', { kind: 'text' })])
    expect(textAndNoteBoxes([shapes[1]], byId)).toEqual([shapes[1].box])
    expect(textAndNoteBoxes(shapes, { text: byId.text })).toEqual([shapes[1].box])
  })

  it('on a drawing with no text and no note there is no box, in every shape theme: every name is laid among what it was laid among before', () => {
    for (const theme of [CLASSIC_THEME, ...shapeThemes().map((each) => each.id)]) {
      for (const sample of ['ticket-to-pull-request', 'tiny']) {
        const doc = loadSample(sample, theme)!
        const { shapes } = seen(Object.values(doc.nodes))
        expect(shapes.length, `${sample} in ${theme}`).toBeGreaterThan(0)
        expect(textAndNoteBoxes(shapes, doc.nodes), `${sample} in ${theme}`).toEqual([])
      }
    }
  })
})

describe('the names’ drawing', () => {
  it('asks one question of a shape, for the shapes that get no name and the shapes that no name lies on', () => {
    expect(drawing).toContain('if (wordsAreAll(node)) continue')
    expect(drawing).not.toMatch(/kind === '(text|note)'/)
  })

  it('hands the boxes of the texts and notes to the stage once, from the shapes it has seen, with the names that may lie on them', () => {
    expect(drawing.match(/textAndNoteBoxes\(/g)).toHaveLength(1)
    expect(drawing).toContain('const notes = textAndNoteBoxes(shapes, doc.nodes)\n    before.push(...notes)\n')
    expect(drawing).toContain('ownNotes: notesStoodOn(asks, notes) }')
  })
})

/** A page of 932 by 614 px. */
const FRAME = { width: 932, height: 614 }
type Words = { id: ID; box: Box; kind?: 'text' | 'note' }
/** A readable name of 48 by 11 px that lies under its shape. */
const name = (id: ID, shape: Box, more: Partial<NameAsk> = {}): NameAsk => ({ id, width: 48, height: 11, lies: 'under', shape, ...more })
/** The box of one of a name's places. */
const at = (ask: NameAsk, place: NamePlace): Box => namePlaces(ask, true).find((entry) => entry.place === place)!.box
/**
 * The stage as the names' drawing makes it: the shapes of the names (a zone is none) and the texts and notes
 * among `shapes`, the boxes of the texts and notes after the `plates` in what stands before every name, and the
 * names that may lie on them. `clear: false`: the stage as it was before names kept clear of texts and notes.
 */
function stage(asks: readonly NameAsk[], words: readonly Words[], given: { plates?: readonly Box[]; clear?: boolean; frame?: NameStage['frame'] } = {}): NameStage {
  const shapes = [...asks.filter((ask) => ask.lies !== 'corner').map((ask) => ({ id: ask.id, box: ask.shape })), ...words.map(({ id, box: where }) => ({ id, box: where }))]
  const nodes = Object.fromEntries([...asks.map((ask) => [ask.id, { kind: 'box' as const }]), ...words.map((each) => [each.id, { kind: each.kind ?? ('note' as const) }])])
  const notes = given.clear === false ? [] : textAndNoteBoxes(shapes, nodes)
  return { frame: given.frame ?? FRAME, signs: [], tabs: [], lines: [], shapes, before: [...(given.plates ?? []), ...notes], ownNotes: notesStoodOn(asks, notes) }
}
const laid = (asks: readonly NameAsk[], words: readonly Words[], given: Parameters<typeof stage>[2] = {}, opts: NameOptions = {}): NameLayout => layOutNames(asks, stage(asks, words, given), opts)
const places = (layout: NameLayout): Array<{ id: ID; place: NamePlace; box: Box }> => [...layout.names.values()].map((put) => ({ id: put.id, place: put.place, box: put.box }))

describe('a name beside a text or a note', () => {
  /** A shape of 24 by 24 px in the middle of the page; its name's places: under 388..436 x 327..338, over 388..436 x 286..297, right 427..475, left 349..397. */
  const HOME = box(400, 300)
  const home = name('home', HOME)
  /** A note of 45 by 45 px whose corner reaches the place under the shape: no more than a third of it lies under the name, and its middle is far. */
  const under: Words = { id: 'under', box: box(430, 322, 45, 45) }
  /** Three more, a text among them: one at each other place. */
  const round: Words[] = [under, { id: 'over', box: box(430, 250, 45, 45), kind: 'text' }, { id: 'right', box: box(460, 290, 45, 45) }, { id: 'left', box: box(320, 290, 45, 45), kind: 'text' }]

  it('a name whose first place meets a note takes its next place, clear of the note by 2 pixels', () => {
    expect(laid([home], [under], { clear: false }).names.get('home')!.place).toBe('under')
    const put = laid([home], [under]).names.get('home')!
    expect(put.place).toBe('over')
    expect(boxesMeet(put.box, under.box, NAME_AIR)).toBe(false)
  })

  it('a name whose every place meets a text or a note does not show, and says why as of a plate', () => {
    expect(laid([home], round, { clear: false }).names.get('home')!.place).toBe('under')
    const layout = laid([home], round)
    expect(layout.names.has('home')).toBe(false)
    expect(layout.why.get('home')).toBe(['under', 'over', 'right', 'left'].map((place) => `${place}: a plate, a bar, a sign or a tab`).join('; '))
  })

  it('the same name in hand shows further out, clear of every text and note', () => {
    const held = { ...home, hand: true }
    /** A strip across each place, so that a place a few steps further out is free. */
    const strips: Words[] = (['under', 'over', 'right', 'left'] as const).map((place, index) => ({ id: place, box: { ...at(held, place), ...(place === 'under' || place === 'over' ? { x: at(held, place).x + 30 } : { y: at(held, place).y + 6 }) }, kind: index % 2 ? 'text' : 'note' }))
    expect(laid([held], strips, { clear: false }).names.get('home')).toMatchObject({ place: 'under', forced: false })
    const put = laid([held], strips).names.get('home')!
    expect(put).toMatchObject({ hand: true, forced: false })
    expect(put.out).toBeGreaterThan(0)
    for (const strip of strips) expect(boxesMeet(put.box, strip.box, NAME_AIR), strip.id).toBe(false)
  })

  it('in hand with nothing free further out, it is drawn all the same where it lies on least', () => {
    const held = { ...home, hand: true }
    const walls = walledIn(held)
    expect(laid([held], round, { plates: walls, clear: false }).names.get('home')).toMatchObject({ place: 'under', forced: false })
    const put = laid([held], round, { plates: walls }).names.get('home')!
    expect(put).toMatchObject({ hand: true, forced: true })
    // Over its shape it lies on the least of a text or a note: the lower edge of the text there.
    expect(put.place).toBe('over')
    expect(put.out).toBeUndefined()
  })

  it('a zone’s title whose corner a note covers from outside stands at its next place', () => {
    const zone = box(200, 150, 300, 250)
    const title = name('zone', zone, { width: 85, height: 16, lies: 'corner', corners: [{ x: 200, y: 150 }, { x: 500, y: 150 }, { x: 500, y: 400 }, { x: 200, y: 400 }] })
    const note: Words = { id: 'note', box: box(150, 152, 95, 45) }
    expect(laid([title], [note], { clear: false }).names.get('zone')!.place).toBe('corner')
    const put = laid([title], [note]).names.get('zone')!
    expect(put.place).toBe('above')
    expect(boxesMeet(put.box, note.box, NAME_AIR)).toBe(false)
  })

  it('a name that the moving view carries onto a note goes out there, as over a plate', () => {
    const stood = { ...home, was: 'under' as const }
    expect(laid([stood], [under], { clear: false }, { moving: true }).names.get('home')!.place).toBe('under')
    expect(laid([stood], [under], {}, { moving: true }).names.has('home')).toBe(false)
  })
})

describe('a shape that stands on a note, or under a text that is laid over it', () => {
  const HOME = box(400, 300)
  const home = name('home', HOME)

  /** A note of 150 by 150 px under the shape: the shape's middle lies within it. */
  const ground: Words = { id: 'ground', box: box(330, 280, 150, 150) }

  it('its name may lie on that note: it stands where it stood before names kept clear of notes, in hand too', () => {
    for (const ask of [home, { ...home, hand: true }]) {
      const put = laid([ask], [ground]).names.get('home')!
      expect(put).toMatchObject({ place: 'under', forced: false })
      expect(boxesMeet(put.box, ground.box, 0)).toBe(true)
      expect(put.box).toEqual(laid([ask], [ground], { clear: false }).names.get('home')!.box)
    }
  })

  it('the name of another shape keeps clear of that note', () => {
    const other = name('other', box(300, 400))
    expect(notesStoodOn([home, other], [ground.box])).toEqual(new Map([['home', [ground.box]]]))
    expect(laid([home, other], [ground], { clear: false }).names.get('other')!.place).toBe('under')
    const put = laid([home, other], [ground]).names.get('other')!
    expect(put.place).toBe('left')
    expect(boxesMeet(put.box, ground.box, NAME_AIR)).toBe(false)
  })

  it('a note beside it that only reaches its edge is no ground of its own: the name keeps clear of it', () => {
    const beside: Words = { id: 'beside', box: box(420, 318, 45, 45) }
    expect(notesStoodOn([home], [beside.box])?.get('home')).toBeUndefined()
    expect(laid([home], [beside]).names.get('home')!.place).not.toBe('under')
  })

  it('while the view moves, its name stays on that note', () => {
    expect(laid([{ ...home, was: 'under' }], [ground], {}, { moving: true }).names.get('home')!.place).toBe('under')
  })

  /** One unit of the drawing is 0.3 px, flat: a zone of a pack with three of its rows laid inside it, one under the other from 40 units under its north edge. */
  const ZOOM = 0.3
  const PACKS = resolve(import.meta.dirname, '../../../examples/extra-shapes')
  const shapeOf = (pack: string, id: string): { kind: string; size: { width: number; depth: number } } => JSON.parse(readFileSync(resolve(PACKS, pack, 'shapes', `${id}.json`), 'utf8'))
  for (const [pack, holder, row] of [
    ['er', 'table', 'column'],
    ['uml', 'class', 'member'],
  ]) {
    it(`the title of a ${holder} of the pack ${pack} keeps its corner over the ${row}s laid under it: no title moves`, () => {
      const zone = shapeOf(pack, holder)
      const text = shapeOf(pack, row)
      expect([zone.kind, text.kind]).toEqual(['zone', 'text'])
      const seen = box(300, 200, zone.size.width * ZOOM, zone.size.depth * ZOOM)
      const title = name(holder, seen, { width: 34, lies: 'corner', corners: [{ x: seen.x, y: seen.y }, { x: seen.x + seen.width, y: seen.y }, { x: seen.x + seen.width, y: seen.y + seen.height }, { x: seen.x, y: seen.y + seen.height }] })
      const rows: Words[] = [0, 1, 2].map((index) => ({ id: `${row}${index}`, kind: 'text', box: box(seen.x + (seen.width - text.size.width * ZOOM) / 2, seen.y + (40 + index * text.size.depth) * ZOOM, text.size.width * ZOOM, text.size.depth * ZOOM) }))
      const before = laid([title], rows, { clear: false }).names.get(holder)!
      expect(before.place).toBe('corner')
      // The readable title is taller than the room over the first row: it comes within 2 px of that row.
      expect(boxesMeet(before.box, rows[0].box, NAME_AIR)).toBe(true)
      expect(before.box.y).toBe(seen.y + NAME_CLEAR)
      expect(places(laid([title], rows))).toEqual(places(laid([title], rows, { clear: false })))
    })
  }
})

describe('what the texts and notes cost the layout', () => {
  it('with 100 notes among 400 shapes, 300 of them named, the layout lays every name where it stood and takes no more than twice the time', () => {
    const COLUMNS = 20
    const all: Words[] = Array.from({ length: 400 }, (_, index) => ({ id: `s${index}`, box: box(40 + (index % COLUMNS) * 120, 40 + Math.floor(index / COLUMNS) * 100) }))
    const asks = all.slice(0, 300).map((each) => name(each.id, each.box))
    const frame = { width: 40 + COLUMNS * 120, height: 40 + 20 * 100 }
    const without = stage(asks, all.slice(300), { frame, clear: false })
    const among = stage(asks, all.slice(300), { frame })
    expect([without.before.length, among.before.length, among.shapes.length]).toEqual([0, 100, 400])
    const opts = { most: 300 }
    expect(layOutNames(asks, without, opts).names.size).toBe(300)
    expect(places(layOutNames(asks, among, opts))).toEqual(places(layOutNames(asks, without, opts)))
    // The code is slower in its first runs than it can be: both are run a dozen times before they are read.
    for (let warm = 0; warm < 12; warm++) {
      layOutNames(asks, without, opts)
      layOutNames(asks, among, opts)
    }
    const plain = quickestOf(12, () => layOutNames(asks, without, opts), steadyMs)
    expect(quickestOf(12, () => layOutNames(asks, among, opts), steadyMs)).toBeLessThanOrEqual(plain * 2)
  })
})
