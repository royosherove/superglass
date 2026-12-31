import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, defaultShapeTheme, shapeThemes } from '../../art/registry'
import { createDocument, createNode, nodeLabelPlacement } from '../../model/defaults'
import { labelFloats } from '../../model/labelFloats'
import type { ID, LabelMode, NodeItem } from '../../model/types'
import { loadSample } from '../../samples/index'
import type { Box } from '../factory/plateLayout'
import { boxesMeet, layOutNames, NAME_AIR, NAME_CLEAR, namePlaces } from './nameRules'
import type { NameAsk, NameLayout, NameOptions, NamePlace, NameStage } from './nameRules'
import captureSource from '../../export/capture.ts?raw'
import pictureExport from '../../export/image.ts?raw'
import filmExport from '../../export/scriptFilm.ts?raw'
import storyExport from '../../export/story/capture.ts?raw'
import clipExport from '../../export/video.ts?raw'
import drawing from './ShapeNames.tsx?raw'
import { FLOAT_GAP, LABEL_LIFT, TAG_PAD_X, TAG_PAD_Y, tagBorder } from '../nodes/labelLayout'
import { fontVariant, layoutText } from '../nodes/textFit'
import { boxesHeld, walledIn } from './testkit'
import { tagStanding } from './tagStanding'
import { notesStoodOn, tagsOverTags, tagsOverWords, textAndNoteBoxes, wordsSeen, wordsStanding } from './textsAndNotes'
import type { LabelView, WordsShown } from './textsAndNotes'
import reckoning from './textsAndNotes.ts?raw'

/**
 * The texts and notes that a readable name keeps clear of: which shapes they are, by the one answer that
 * also says which shapes get no readable name; and what the names do among them. Their boxes are more boxes of
 * what stands before every name (`before`), so the rule keeps a name off them as off a plate: it takes its
 * next place or does not show, and a name in hand stands further out. One thing is the texts' and notes' own:
 * the name of a shape that stands on a note, or under a text that is laid over it, may lie on that one.
 */

const box = (x: number, y: number, width = 24, height = 24): Box => ({ x, y, width, height })
/** A text or a note whose words lie on it: the box of its words is the box of its body. */
const lying = (body: Box): WordsShown => ({ body, words: body })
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
    expect(boxes).toEqual([lying(shapes[1].box), lying(shapes[3].box)])
    // The very boxes of the shapes, not copies: the rule tells a box by itself.
    expect(boxes[0].words).toBe(shapes[1].box)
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
    expect(textAndNoteBoxes(shapes, byId)).toEqual([lying(shapes[1].box)])
  })

  it('a shape that the drawing does not show, and a shape that the document no longer has, give none', () => {
    const { shapes, byId } = seen([shape('note', { kind: 'note' }), shape('text', { kind: 'text' })])
    expect(textAndNoteBoxes([shapes[1]], byId)).toEqual([lying(shapes[1].box)])
    expect(textAndNoteBoxes(shapes, { text: byId.text })).toEqual([lying(shapes[1].box)])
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
    expect(drawing).toContain('const notes = textAndNoteBoxes(shapes, doc.nodes, wordsStand)\n')
    expect(drawing).toContain('    for (const note of notes) before.push(note.words)\n')
    expect(drawing).toContain('ownNotes: notesStoodOn(asks, notes, state.gave) }')
  })
})

describe('the names’ drawing, of a name that is large enough on its tag', () => {
  it('asks it where the exporter says that it takes a single picture: not on the stage at rest, and never in a clip', () => {
    expect(drawing).toContain('const picture = capture && pictureIsSingle()\n')
    expect(drawing).toContain('const tag = named.small || !picture ? null : tagSeen(node, base)\n')
    // One that no shape hides either is not asked at all.
    expect(drawing).toContain('if (!named.small && !tag && !named.behind) {')
    // The word is said round a picture alone, before its capture begins and until it has ended.
    expect(pictureExport).toMatch(/stillPicture\(true\)\n\s+else workStill\(true\)\n[\s\S]*await beginCapture\([\s\S]*stillPicture\(false\)\n\s+workStill\(false\)\n/)
    // No recorder of a clip, no film of a script, no picture of a story and nothing of a capture itself says it, whatever time its first drawings take.
    for (const source of [clipExport, filmExport, storyExport, captureSource]) expect(source).not.toMatch(/\b(stillPicture|workStill)\(/)
  })

  it('shows the name that stands for a tag whole at once: a picture has no later drawing to fade it in', () => {
    expect(drawing).toContain('whole: state.whole || state.gave.has(named.id), atOnce:')
  })

  it('lays it among the asked names only where its tag meets words, and its label then leaves whole, whatever it holds', () => {
    expect(drawing.match(/tagsOverWords\(/g)).toHaveLength(1)
    expect(drawing).toContain('state.gave = tagsOverWords(onTags, notes)\n')
    expect(drawing).toContain('state.gave = tagsStand.clear\n    for (const { id, rank } of onTags) {\n      if (state.gave.has(id)) {\n        ranks.push(rank)\n')
    expect(drawing).toContain('labelStays: named.labelStays && !tag,\n')
    expect(drawing).toContain('const left = named.labelStays && !state.gave.has(named.id) ? 1 : 1 - next.shown\n')
  })

  it('holds the tags against each other once, behind the words, and hands the answer whole to the stage of the layout', () => {
    expect(drawing.match(/tagsOverTags\(/g)).toHaveLength(1)
    expect(drawing).toContain('const tagsStand = tagsOverTags(onTags, state.gave, { width, height })\n    state.gave = tagsStand.clear\n')
    expect(drawing.indexOf('tagsOverTags(')).toBeGreaterThan(drawing.indexOf('state.gave = tagsOverWords(onTags, notes)\n'))
    expect(drawing).toContain(', tagsStand, ownNotes: notesStoodOn(asks, notes, state.gave) }')
    expect(drawing.match(/\btagsStand\b/g)).toHaveLength(3)
  })
})

/** A page of 932 by 614 px. */
const FRAME = { width: 932, height: 614 }
/** The most boxes that the walk over 2,000 tags that all stand apart holds a tag against. */
const APART_MOST = 40_000
type Words = { id: ID; box: Box; kind?: 'text' | 'note' }
/** A readable name of 48 by 11 px that lies under its shape. */
const name = (id: ID, shape: Box, more: Partial<NameAsk> = {}): NameAsk => ({ id, width: 48, height: 11, lies: 'under', shape, ...more })
/** The box of one of a name's places. */
const at = (ask: NameAsk, place: NamePlace): Box => namePlaces(ask, true).find((entry) => entry.place === place)!.box
/**
 * The stage as the names' drawing makes it: the shapes of the names (a zone is none) and the texts and notes
 * among `shapes`, the boxes of the texts and notes after the `plates` in what stands before every name, and the
 * names that may lie on them. `clear: false`: the stage as it was before names kept clear of texts and notes.
 * `standing`: the boxes of the words that stand up out of their shapes.
 */
function stage(asks: readonly NameAsk[], words: readonly Words[], given: { plates?: readonly Box[]; clear?: boolean; frame?: NameStage['frame']; standing?: ReadonlyMap<ID, Box> } = {}): NameStage {
  const shapes = [...asks.filter((ask) => ask.lies !== 'corner').map((ask) => ({ id: ask.id, box: ask.shape })), ...words.map(({ id, box: where }) => ({ id, box: where }))]
  const nodes = Object.fromEntries([...asks.map((ask) => [ask.id, { kind: 'box' as const }]), ...words.map((each) => [each.id, { kind: each.kind ?? ('note' as const) }])])
  const notes = given.clear === false ? [] : textAndNoteBoxes(shapes, nodes, given.standing)
  return { frame: given.frame ?? FRAME, signs: [], tabs: [], lines: [], shapes, before: [...(given.plates ?? []), ...notes.map((note) => note.words)], ownNotes: notesStoodOn(asks, notes) }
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
    expect(notesStoodOn([home, other], [lying(ground.box)])).toEqual(new Map([['home', [ground.box]]]))
    expect(laid([home, other], [ground], { clear: false }).names.get('other')!.place).toBe('under')
    const put = laid([home, other], [ground]).names.get('other')!
    expect(put.place).toBe('left')
    expect(boxesMeet(put.box, ground.box, NAME_AIR)).toBe(false)
  })

  it('a note beside it that only reaches its edge is no ground of its own: the name keeps clear of it', () => {
    const beside: Words = { id: 'beside', box: box(420, 318, 45, 45) }
    expect(notesStoodOn([home], [lying(beside.box)])?.get('home')).toBeUndefined()
    expect(laid([home], [beside]).names.get('home')!.place).not.toBe('under')
  })

  it('while the view moves, its name stays on that note', () => {
    expect(laid([{ ...home, was: 'under' }], [ground], {}, { moving: true }).names.get('home')!.place).toBe('under')
  })

  /** One unit of the drawing is 0.3 px, flat. The two sizes, in units: a frame that holds lines of text, as a table holds its columns, and one line of it. */
  const ZOOM = 0.3
  const FRAME = { width: 200, depth: 150 }
  const LINE = { width: 180, depth: 22 }
  it('the title of a frame that holds lines of text keeps its corner over three lines laid under it: no title moves', () => {
    const seen = box(300, 200, FRAME.width * ZOOM, FRAME.depth * ZOOM)
    const title = name('frame', seen, { width: 34, lies: 'corner', corners: [{ x: seen.x, y: seen.y }, { x: seen.x + seen.width, y: seen.y }, { x: seen.x + seen.width, y: seen.y + seen.height }, { x: seen.x, y: seen.y + seen.height }] })
    const rows: Words[] = [0, 1, 2].map((index) => ({ id: `line${index}`, kind: 'text', box: box(seen.x + (seen.width - LINE.width * ZOOM) / 2, seen.y + (40 + index * LINE.depth) * ZOOM, LINE.width * ZOOM, LINE.depth * ZOOM) }))
    const before = laid([title], rows, { clear: false }).names.get('frame')!
    expect(before.place).toBe('corner')
    // The readable title is taller than the room over the first row: it comes within 2 px of that row.
    expect(boxesMeet(before.box, rows[0].box, NAME_AIR)).toBe(true)
    expect(before.box.y).toBe(seen.y + NAME_CLEAR)
    expect(places(laid([title], rows))).toEqual(places(laid([title], rows, { clear: false })))
  })
})

describe('what the texts and notes cost the layout', () => {
  it('with 100 notes among 400 shapes, 300 of them named, the layout lays every name where it stood and does no more than twice the work', () => {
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
    // The work is the boxes that the layout holds the places of its names against: each note is one more box
    // for every place tried. A count, so the row says the same on a busy machine as on a quiet one.
    const plain = boxesHeld(asks, without, opts)
    const withNotes = boxesHeld(asks, among, opts)
    expect(places(withNotes.layout)).toEqual(places(plain.layout))
    expect(withNotes.all).toBeGreaterThan(plain.all)
    expect(withNotes.all).toBeLessThanOrEqual(plain.all * 2)
  })
})

/** The names float in the 3D view; they lie in it; the flat view, where every name lies; a camera near level, where every name stands. */
const FLOATS: LabelView = { in3d: true, low: false, floats: true }
const LIES: LabelView = { in3d: true, low: false, floats: false }
const FLAT: LabelView = { in3d: false, low: false, floats: true }
const LOW: LabelView = { in3d: true, low: true, floats: false }
/** A text of 300 by 200 units and a note of 160 by 120, each with one short line. */
const ledger = shape('ledger', { kind: 'text', label: 'Ledger', size: { width: 300, height: 0, depth: 200 } })
const memo = shape('memo', { kind: 'note', label: 'Ask Mira', size: { width: 160, height: 4, depth: 120 } })
/** The words of a shape as the label font lays them at a width. */
const laidAt = (node: NodeItem, words: string, width: number) => layoutText(words, node.style.fontSize, width, fontVariant(node.style.bold, node.style.italic), node.style.font)

describe('the words of a text or a note where they stand up', () => {
  it('a text stands on its own spot: its block is its words from the foot up, not its footprint', () => {
    const block = wordsStanding(ledger, FLOATS)!
    const words = laidAt(ledger, 'Ledger', 300 - 16)
    expect(block).toEqual({ width: words.width, height: words.height, foot: LABEL_LIFT })
    expect(block.width).toBeLessThan(ledger.size.width / 2)
    // Seen at 2 px a unit with its foot at 400, 300: centred on the foot and wholly over it.
    expect(wordsSeen(block, { x: 400, y: 300 }, 2)).toEqual({ x: 400 - words.width, y: 300 - words.height * 2, width: words.width * 2, height: words.height * 2 })
  })

  it('a note’s words stand on a tag over the note: its block is the whole tag, border and all', () => {
    const block = wordsStanding(memo, FLOATS)!
    const words = laidAt(memo, 'Ask Mira', 160 - 16)
    const border = tagBorder(memo.style.strokeWidth)
    const padY = memo.style.fontSize * TAG_PAD_Y + border
    expect(block.width).toBeCloseTo(words.width + (memo.style.fontSize * TAG_PAD_X + border) * 2, 9)
    expect(block.height).toBeCloseTo(words.height + padY * 2, 9)
    expect(block.foot).toBeCloseTo(memo.size.height + FLOAT_GAP - padY, 9)
  })

  it('a note that is a page stands by the tag of its first line', () => {
    const page: NodeItem = { ...shape('page', { kind: 'note', label: 'Ask Mira\n\nShe keeps the rota of the week and the keys of the store room.', size: memo.size }), labelAs: 'markdown' }
    expect(wordsStanding(page, FLOATS)).toEqual(wordsStanding(memo, FLOATS))
  })

  it('where the words lie on their shape there is no block: in the flat view, and in the 3D view while the names lie', () => {
    for (const node of [ledger, memo]) {
      expect(wordsStanding(node, FLAT), node.id).toBeNull()
      expect(wordsStanding(node, LIES), node.id).toBeNull()
    }
  })

  it('a camera near level stands them up whatever the drawing says of its names', () => {
    for (const node of [ledger, memo]) expect(wordsStanding(node, LOW), node.id).toEqual(wordsStanding(node, FLOATS))
    expect(wordsStanding(ledger, LOW)).not.toBeNull()
  })

  it('a shape whose words are not all it is, and a text with no words, have none', () => {
    expect(wordsStanding(shape('box', { kind: 'box', label: 'Ledger' }), FLOATS)).toBeNull()
    expect(wordsStanding(shape('bare', { kind: 'text', label: '' }), FLOATS)).toBeNull()
  })

  it('a block is kept by its words and its size: the same text at another place is not laid out again', () => {
    const block = wordsStanding(ledger, FLOATS)
    expect(wordsStanding({ ...ledger, id: 'moved', position: { x: 900, z: -40 } }, FLOATS)).toBe(block)
    expect(wordsStanding({ ...ledger, label: 'Ledger of May' }, FLOATS)).not.toBe(block)
    expect(wordsStanding({ ...ledger, style: { ...ledger.style, fontSize: ledger.style.fontSize * 2 } }, FLOATS)!.height).toBeCloseTo(block!.height * 2, 6)
  })

  it('is reckoned from the shape and the view alone: a shape that nothing draws has its block, and nothing of a scene is read', () => {
    expect(wordsStanding(shape('unseen', { kind: 'text', label: 'Ledger', size: ledger.size }), FLOATS)).toEqual(wordsStanding(ledger, FLOATS))
    expect(reckoning).not.toMatch(/from 'three'|@react-three|textRenderInfo|blockBounds/)
  })
})

describe('the boxes of words that stand up, among the names', () => {
  const HOME = box(400, 300)
  const home = name('home', HOME)
  /** A note of 150 by 150 px under the shape, and its tag of 60 by 20 px that floats over the place above the shape. */
  const ground: Words = { id: 'ground', box: box(330, 280, 150, 150) }
  const tag = box(382, 262, 60, 20)
  const standing = new Map([['ground', tag]])

  it('the box of a text or note whose words stand is the box of those words, and its body’s stays its own', () => {
    const { shapes, byId } = seen([shape('note', { kind: 'note' }), shape('text', { kind: 'text' })])
    const shown = textAndNoteBoxes(shapes, byId, new Map([['note', tag]]))
    expect(shown).toEqual([{ body: shapes[0].box, words: tag }, lying(shapes[1].box)])
    expect(shown[0].words).toBe(tag)
  })

  it('which shape stands on a note is asked of the note’s body, and the name may then lie on the note’s words: the very box that stands before the names', () => {
    const made = stage([home], [ground], { standing })
    expect(made.before).toEqual([tag])
    expect(made.ownNotes!.get('home')![0]).toBe(made.before[0])
    // A shape whose middle lies within the tag and not within the note stands on nothing.
    expect(notesStoodOn([name('high', box(400, 260))], [{ body: ground.box, words: tag }])!.size).toBe(0)
  })

  it('the name of another shape keeps clear of the tag and may lie where the note’s body is', () => {
    /** It stands over the note’s edge, not on the note: its first place, under it, reaches the body of the note and is clear of the tag. */
    const other = name('other', box(340, 250))
    expect(laid([other], [ground]).names.get('other')!.place).not.toBe('under')
    expect(laid([other], [ground], { standing }).names.get('other')!.place).toBe('under')
    /** Its first place meets the tag alone. */
    const near = name('near', box(400, 226))
    expect(laid([near], [ground], { clear: false }).names.get('near')!.place).toBe('under')
    const put = laid([near], [ground], { standing }).names.get('near')!
    expect(put.place).not.toBe('under')
    expect(boxesMeet(put.box, tag, NAME_AIR)).toBe(false)
  })
})

describe('the tag of a name where the names of the drawing float', () => {
  const clerk = shape('clerk', { kind: 'box', label: 'Clerk', size: { width: 110, height: 40, depth: 50 } })
  const GROUND = '#101418'
  /** A picture whose body is its west half; its east half stands higher. */
  const picture = (attrs: string): string => `<svg viewBox="0 0 100 100" data-height="20"${attrs}><rect x="0" y="0" width="50" height="100" fill="#3d6dff" data-role="body"/><rect x="50" y="0" width="50" height="100" fill="#ffffff" data-height="64"/></svg>`

  it('a name that belongs on the face of its shape stands on a tag over the middle of the shape: the block is the whole tag, border and all', () => {
    const block = tagStanding(clerk, FLOATS, GROUND)!
    const words = laidAt(clerk, 'Clerk', 110 - 16)
    const border = tagBorder(clerk.style.strokeWidth)
    const padY = clerk.style.fontSize * TAG_PAD_Y + border
    expect(block.width).toBeCloseTo(words.width + (clerk.style.fontSize * TAG_PAD_X + border) * 2, 9)
    expect(block.height).toBeCloseTo(words.height + padY * 2, 9)
    expect(block.foot).toBeCloseTo(clerk.size.height + FLOAT_GAP - padY, 9)
    expect([block.x, block.z]).toEqual([0, 0])
  })

  it('a label of three typed lines has the tag of all three', () => {
    const one = tagStanding(clerk, FLOATS, GROUND)!
    const three = tagStanding({ ...clerk, label: 'Clerk\nof the\nweek' }, FLOATS, GROUND)!
    expect(three.height - one.height).toBeCloseTo(laidAt(clerk, 'Clerk\nof the\nweek', 110 - 16).height - laidAt(clerk, 'Clerk', 110 - 16).height, 9)
  })

  it('is asked of a name that is on a tag by the word of the drawing: not in the flat view, not while the names lie, not where only a low camera lifts it', () => {
    for (const view of [FLAT, LIES, LOW]) expect(tagStanding(clerk, view, GROUND)).toBeNull()
    expect(tagStanding(clerk, { ...FLOATS, low: true }, GROUND)).toEqual(tagStanding(clerk, FLOATS, GROUND))
  })

  it('a name with another place has none: the title of a zone, which stands in its corner, and a name under its shape, in a low view too', () => {
    expect(tagStanding(shape('zone', { kind: 'zone', label: 'Back office' }), FLOATS, GROUND)).toBeNull()
    const person = shape('person', { kind: 'person', label: 'Mira' })
    expect(nodeLabelPlacement(person)).toBe('below')
    for (const view of [FLOATS, { ...FLOATS, low: true }]) expect(tagStanding(person, view, GROUND)).toBeNull()
  })

  it('a text and a note have none: their words are no name; nor has a shape with no words', () => {
    for (const node of [ledger, memo, { ...clerk, label: '' }]) expect(tagStanding(node, FLOATS, GROUND), node.id).toBeNull()
  })

  it('an artwork shape that carries its name on its face: the tag stands over the whole of its relief, at the spot of the name', () => {
    const drawn = shape('drawn', { artSvg: picture(' data-label="face"'), label: 'Clerk' })
    expect(drawn.kind).toBe('art')
    const block = tagStanding(drawn, FLOATS, GROUND)!
    const padY = drawn.style.fontSize * TAG_PAD_Y + tagBorder(drawn.style.strokeWidth)
    // The tag clears the half that stands up, and stands over the middle of the body, where the name has its spot.
    expect(block.foot + padY - FLOAT_GAP).toBeGreaterThan(drawn.size.height)
    expect(block.x).toBeLessThan(0)
    // The same picture with its name under it: no tag by the word of the drawing.
    expect(tagStanding(shape('captioned', { artSvg: picture(''), label: 'Clerk' }), FLOATS, GROUND)).toBeNull()
  })

  it('is reckoned from the shape, the view and the ground alone: a shape that a picture leaves out has the tag it would be drawn with', () => {
    expect(tagStanding({ ...clerk, id: 'left-out', position: { x: 700, z: 90 } }, FLOATS, GROUND)).toEqual(tagStanding(clerk, FLOATS, GROUND))
  })
})

describe('the names on tags that give way to the words of a text or a note', () => {
  /** A shape of 60 by 40 px and its tag of 50 by 16 px over it. */
  const tagged = (id: ID, x: number, y: number) => ({ id, shape: box(x, y, 60, 40), tag: box(x + 5, y - 24, 50, 16) })
  /** A text whose words stand up over its footprint, and a note with its tag over it. */
  const text: WordsShown = { body: box(300, 200, 200, 30), words: box(330, 150, 140, 44) }
  const note: WordsShown = { body: box(600, 300, 240, 160), words: box(690, 250, 60, 20) }

  it('a tag that meets the words of a text, or the tag of a note, gives way; a tag clear of every word stays', () => {
    const behindText = tagged('clerk', 370, 160)
    const behindNote = tagged('porter', 700, 262)
    const apart = tagged('apart', 60, 60)
    expect([...tagsOverWords([behindText, behindNote, apart], [text, note])]).toEqual([
      ['clerk', [text.words]],
      ['porter', [note.words]],
    ])
  })

  it('the words count where they are drawn: a tag over the footprint of a text whose words stand elsewhere stays', () => {
    const overGround = { id: 'over', shape: box(300, 260, 60, 40), tag: box(305, 205, 50, 16) }
    expect(boxesMeet(overGround.tag, text.body)).toBe(true)
    expect(tagsOverWords([overGround], [text]).size).toBe(0)
  })

  it('a shape that stands on the note keeps its tag, though the tag lies on the words of the note', () => {
    const keeper = { id: 'keeper', shape: box(680, 350, 60, 40), tag: box(685, 252, 50, 16) }
    expect(boxesMeet(keeper.tag, note.words)).toBe(true)
    expect(tagsOverWords([keeper], [note]).size).toBe(0)
    // The same tag gives way to the words of a text that the shape does not stand on.
    const other = box(700, 255, 80, 20)
    expect(tagsOverWords([keeper], [note, { body: box(900, 100, 80, 20), words: other }]).get('keeper')).toEqual([other])
  })

  it('a text whose middle lies within the box of the shape is no ground of the shape: the tag gives way, and the name keeps clear of those words', () => {
    /** A text that stands close behind a shape in a slanted view: its footprint is seen within the box of the shape, its words over the shape. */
    const behind: WordsShown = { body: box(410, 305, 40, 10), words: box(400, 270, 60, 24) }
    const clerk = { id: 'clerk', shape: box(400, 300, 60, 40), tag: box(405, 276, 50, 16) }
    const gave = tagsOverWords([clerk], [behind])
    expect(gave.get('clerk')).toEqual([behind.words])
    // By its shape alone the name might lie on that text; having given way to its words, it may not.
    expect(notesStoodOn([clerk], [behind])!.get('clerk')).toEqual([behind.words])
    expect(notesStoodOn([clerk], [behind], gave)!.has('clerk')).toBe(false)
    // What it stands on beside that text stays its own.
    const under: WordsShown = lying(box(380, 290, 200, 120))
    expect(notesStoodOn([clerk], [behind, under], gave)!.get('clerk')).toEqual([under.words])
  })

  it('on a drawing with no text and no note nobody is asked', () => {
    expect(tagsOverWords([tagged('clerk', 370, 150)], []).size).toBe(0)
  })

  it('a name that gave way and finds no free place does not show: the layout hands it nothing, and its tag stays', () => {
    const HOME = box(400, 300)
    const home = name('home', HOME, { lies: 'face', upright: true })
    const walls = [at(home, 'over'), at(home, 'under'), at(home, 'right'), at(home, 'left'), HOME].map((where, index) => ({ id: `wall-${index}`, box: where }))
    expect(laid([home], walls).names.has('home')).toBe(false)
  })
})

describe('the names on tags that give way to a tag that stays', () => {
  /** A shape of 60 by 40 px and its tag of 50 by 16 px over it. */
  const tagged = (id: ID, x: number, y: number) => ({ id, shape: box(x, y, 60, 40), tag: box(x + 5, y - 24, 50, 16) })
  const NOBODY: ReadonlyMap<ID, readonly Box[]> = new Map()
  const said = (tags: ReadonlyArray<{ id: ID; tag: Box }>, gave = NOBODY, frame = FRAME) => {
    const stand = tagsOverTags(tags, gave, frame)
    return { gave: [...stand.clear], stay: stand.boxes }
  }

  it('of two tags that meet the later gives way to the earlier, which stays; two apart stay both, and so do two that only share an edge', () => {
    const first = tagged('first', 100, 100)
    const second = tagged('second', 130, 108)
    expect(said([first, second])).toEqual({ gave: [['second', [first.tag]]], stay: [first.tag] })
    // Apart: nobody gives way, and the stage of the layout is handed no tag.
    expect(said([first, tagged('far', 400, 100)])).toEqual({ gave: [], stay: [] })
    // The second begins where the first ends: by `boxesMeet` with no air two boxes that share an edge do not meet.
    const beside = tagged('beside', 150, 100)
    expect(beside.tag.x).toBe(first.tag.x + first.tag.width)
    expect(said([first, beside])).toEqual({ gave: [], stay: [] })
  })

  it('in a row of three, the second on the first and the third on the second alone, the second alone gives way', () => {
    const [first, second, third] = [tagged('first', 100, 100), tagged('second', 140, 100), tagged('third', 180, 100)]
    expect(boxesMeet(third.tag, first.tag)).toBe(false)
    expect(said([first, second, third])).toEqual({ gave: [['second', [first.tag]]], stay: [first.tag, third.tag] })
  })

  it('of five on one spot four give way, each to the first', () => {
    const five = ['a', 'b', 'c', 'd', 'e'].map((id) => tagged(id, 300, 200))
    expect(said(five)).toEqual({ gave: ['b', 'c', 'd', 'e'].map((id) => [id, [five[0].tag]]), stay: [five[0].tag] })
  })

  it('a tag that gave way to words sends no later tag away, and gives way once: with the words that it met', () => {
    const [first, second, third] = [tagged('first', 100, 100), tagged('second', 140, 100), tagged('third', 180, 100)]
    const words = box(150, 60, 40, 30)
    const toWords = new Map([['second', [words]]])
    // The third meets the second alone, and the second does not stay: the third stays. The second meets the first, which stays.
    expect(said([first, second, third], toWords)).toEqual({ gave: [['second', [words]]], stay: [first.tag, third.tag] })
    // The same where the tag that stays comes later in the drawing than the one that gave way to words.
    expect(said([second, third], toWords)).toEqual({ gave: [['second', [words]]], stay: [third.tag] })
    // A tag that gave way to words and meets no tag: the stage of the layout is handed no tag.
    expect(said([first, tagged('far', 400, 300)], new Map([['far', [words]]]))).toEqual({ gave: [['far', [words]]], stay: [] })
  })

  it('later is later in the list that is handed in: the same tags the other way round give the other one', () => {
    const [first, second] = [tagged('first', 100, 100), tagged('second', 130, 108)]
    expect(said([second, first])).toEqual({ gave: [['first', [second.tag]]], stay: [second.tag] })
  })

  it('a tag that is seen wholly outside the frame neither stays nor gives way', () => {
    const [out, also] = [tagged('out', FRAME.width + 10, 100), tagged('also', FRAME.width + 30, 104)]
    expect(boxesMeet(out.tag, also.tag)).toBe(true)
    expect(said([out, also])).toEqual({ gave: [], stay: [] })
    // One that reaches into the frame stays, and one outside that meets it is not asked.
    const rim = tagged('rim', FRAME.width - 20, 100)
    expect(said([rim, out, tagged('on-rim', FRAME.width - 40, 104)])).toEqual({ gave: [['on-rim', [rim.tag]]], stay: [rim.tag] })
    // A tag with a side that is no number is seen nowhere.
    expect(said([{ id: 'none', tag: box(Number.NaN, 100) }, { id: 'other', tag: box(Number.NaN, 100) }])).toEqual({ gave: [], stay: [] })
  })

  it('with no two tags that meet nobody new is asked, and the stage of the layout is the one without the tags', () => {
    /** The tags of the rows of a tag before words: one behind a text, one behind a note, one apart. */
    const text: WordsShown = { body: box(300, 200, 200, 30), words: box(330, 150, 140, 44) }
    const note: WordsShown = { body: box(600, 300, 240, 160), words: box(690, 250, 60, 20) }
    const tags = [tagged('clerk', 370, 160), tagged('porter', 700, 262), tagged('apart', 60, 60)]
    const toWords = tagsOverWords(tags, [text, note])
    const stand = tagsOverTags(tags, toWords, FRAME)
    expect([...stand.clear]).toEqual([...toWords])
    expect(stand.boxes).toEqual([])
    // So the layout lays the same names at the same places among the same boxes.
    const asks = tags.map(({ id, shape }) => name(id, shape, { lies: 'face', upright: true }))
    const words: Words[] = [{ id: 'text', box: text.words, kind: 'text' }, { id: 'note', box: note.words }]
    const today = stage(asks, words)
    const now: NameStage = { ...today, tagsStand: stand }
    expect(now.before).toHaveLength(today.before.length)
    expect(places(layOutNames(asks, now))).toEqual(places(layOutNames(asks, today)))
    expect(boxesHeld(asks, now).all).toBe(boxesHeld(asks, today).all)
  })

  it('a tag of a shape that the picture leaves out is a tag as any other: it stays, and the tag of a shown shape gives way to it', () => {
    // The walk is handed the tags as they are reckoned, drawn or not: which shape is shown is no word of it.
    const [leftOut, shown] = [tagged('left-out', 100, 100), tagged('shown', 130, 108)]
    expect(said([leftOut, shown]).gave).toEqual([['shown', [leftOut.tag]]])
  })
})

describe('a name whose tag gave way, among the tags that stay', () => {
  /** A shape of 24 by 24 px in the middle of the page; its name's places: under 388..436 x 327..338, over 388..436 x 286..297, right 427..475, left 349..397. */
  const HOME = box(400, 300)
  const home = name('home', HOME)
  /** The tag of a neighbour that stays, across the place under the shape. */
  const tag = box(380, 322, 70, 20)
  const among = (asks: readonly NameAsk[], boxes: readonly Box[], clear: readonly ID[] = ['home'], plates: readonly Box[] = []): NameStage => ({ ...stage(asks, [], { plates }), tagsStand: { boxes, clear: new Map(clear.map((id) => [id, []])) } })

  it('takes its next place, clear of the tag by the air of the layout', () => {
    expect(boxesMeet(at(home, 'under'), tag)).toBe(true)
    const put = layOutNames([home], among([home], [tag])).names.get('home')!
    expect(put.place).toBe('over')
    expect(boxesMeet(put.box, tag, NAME_AIR)).toBe(false)
  })

  it('with a tag that stays at each of its places it does not show: the layout hands it nothing, and its tag stays', () => {
    const tags = (['under', 'over', 'right', 'left'] as const).map((place) => at(home, place))
    const layout = layOutNames([home], among([home], tags))
    expect(layout.names.has('home')).toBe(false)
    expect(layout.why.get('home')).toBe(['under', 'over', 'right', 'left'].map((place) => `${place}: a plate, a bar, a sign or a tab`).join('; '))
  })

  it('keeps clear of the words that its tag met and of the tag that stays, both', () => {
    const words: Words = { id: 'text', box: box(380, 280, 70, 20), kind: 'text' }
    expect(boxesMeet(at(home, 'over'), words.box)).toBe(true)
    const put = layOutNames([home], { ...stage([home], [words]), tagsStand: { boxes: [tag], clear: new Map([['home', [words.box]]]) } }).names.get('home')!
    expect(['right', 'left']).toContain(put.place)
    expect(boxesMeet(put.box, words.box, NAME_AIR) || boxesMeet(put.box, tag, NAME_AIR)).toBe(false)
  })

  it('a small name beside it that never had a tag stands where it stands without the tags, place for place', () => {
    const small = name('small', box(300, 300))
    const onIt = box(280, 322, 70, 20)
    expect(boxesMeet(at(small, 'under'), onIt)).toBe(true)
    const without = layOutNames([small, home], stage([small, home], []))
    const withTags = layOutNames([small, home], among([small, home], [tag, onIt]))
    expect(withTags.names.get('small')).toEqual(without.names.get('small'))
    expect(withTags.names.get('small')!.place).toBe('under')
    expect(withTags.names.get('home')!.place).not.toBe(without.names.get('home')!.place)
  })

  it('in hand it stands further out, clear of the tag; walled in, it is drawn all the same where it lies on least of the tags', () => {
    const held = { ...home, hand: true }
    const strips = (['under', 'over', 'right', 'left'] as const).map((place) => ({ ...at(held, place), ...(place === 'under' || place === 'over' ? { x: at(held, place).x + 30 } : { y: at(held, place).y + 6 }) }))
    expect(layOutNames([held], stage([held], [])).names.get('home')).toMatchObject({ place: 'under', forced: false })
    const out = layOutNames([held], among([held], strips)).names.get('home')!
    expect(out).toMatchObject({ hand: true, forced: false })
    expect(out.out).toBeGreaterThan(0)
    for (const strip of strips) expect(boxesMeet(out.box, strip, NAME_AIR)).toBe(false)
    // In hand and not among the names that keep clear: the tags send it nowhere.
    expect(layOutNames([held], among([held], strips, [])).names.get('home')).toMatchObject({ place: 'under', forced: false })
    // Nothing free further out: where it lies on least. A tag across three of its places and the corner of one on the fourth.
    const round = [...(['under', 'over', 'right'] as const).map((place) => at(held, place)), { ...at(held, 'left'), width: 6, height: 4 }]
    const forced = layOutNames([held], among([held], round, ['home'], walledIn(held))).names.get('home')!
    expect(forced).toMatchObject({ hand: true, forced: true, place: 'left' })
  })
})

describe('what the tags that stay cost', () => {
  it('the walk holds a tag against the tags that stay near it alone: 2,000 on one spot cost 1,999 boxes, 2,000 apart far fewer than every pair', () => {
    const onOneSpot = { held: 0 }
    const same = Array.from({ length: 2000 }, (_, index) => ({ id: `t${index}`, tag: box(300, 200, 50, 16) }))
    expect(tagsOverTags(same, new Map(), FRAME, onOneSpot).clear.size).toBe(1999)
    expect(onOneSpot.held).toBe(1999)
    // Fifty columns of forty tags of 20 by 10 px, 4 px apart, in a frame that holds them all.
    const apart = { held: 0 }
    const grid = Array.from({ length: 2000 }, (_, index) => ({ id: `t${index}`, tag: box(4 + (index % 50) * 24, 4 + Math.floor(index / 50) * 14, 20, 10) }))
    const stand = tagsOverTags(grid, new Map(), { width: 1204, height: 564 }, apart)
    expect([stand.clear.size, stand.boxes.length]).toEqual([0, 0])
    expect(apart.held).toBeLessThanOrEqual(APART_MOST)
    expect(APART_MOST).toBeLessThan((2000 * 1999) / 2 / 20)
  })

  it('a hundred tags that stay cost the layout no more than twice its work', () => {
    const COLUMNS = 20
    const all: Words[] = Array.from({ length: 400 }, (_, index) => ({ id: `s${index}`, box: box(40 + (index % COLUMNS) * 120, 40 + Math.floor(index / COLUMNS) * 100) }))
    const asks = all.slice(0, 300).map((each) => name(each.id, each.box))
    const frame = { width: 40 + COLUMNS * 120, height: 40 + 20 * 100 }
    const without = stage(asks, [], { frame })
    /** A tag over each of the last hundred shapes, and every third name among those that keep clear of them. */
    const boxes = all.slice(300).map((each) => box(each.box.x - 13, each.box.y - 24, 50, 16))
    const among: NameStage = { ...without, tagsStand: { boxes, clear: new Map(asks.filter((_, index) => index % 3 === 0).map((ask) => [ask.id, []])) } }
    const opts = { most: 300 }
    const plain = boxesHeld(asks, without, opts)
    const withTags = boxesHeld(asks, among, opts)
    expect(withTags.layout.names.size).toBe(300)
    expect(withTags.all).toBeGreaterThan(plain.all)
    expect(withTags.all).toBeLessThanOrEqual(plain.all * 2)
  })
})

describe('the words and the tag of a shape whose style says how its own name is shown', () => {
  /** The view of the labels as the names’ drawing makes it for one shape: by the word of the shape, else by the drawing. */
  const viewOf = (drawing: LabelMode, node: NodeItem, low = false): LabelView => ({ in3d: true, low, floats: labelFloats({ settings: { ...createDocument().settings, labelMode: drawing } }, node) })
  const saying = (node: NodeItem, own: LabelMode): NodeItem => ({ ...node, style: { ...node.style, labelMode: own } })
  const tally = shape('tally', { kind: 'text', label: 'Tally', size: { width: 260, height: 0, depth: 180 } })
  const reminder = shape('reminder', { kind: 'note', label: 'Call Odile', size: { width: 160, height: 4, depth: 120 } })
  const usher = shape('usher', { kind: 'box', label: 'Usher', size: { width: 110, height: 40, depth: 50 } })
  const GROUND = '#101418'

  it.each([tally, reminder])('the words of a text or a note stand up by its own word in a drawing whose names lie: the block that such words have where every name floats', (node) => {
    expect(wordsStanding(node, viewOf('flat', node))).toBeNull()
    const block = wordsStanding(saying(node, 'billboard'), viewOf('flat', saying(node, 'billboard')))
    expect(block).not.toBeNull()
    expect(block).toEqual(wordsStanding(node, FLOATS))
  })

  it.each([tally, reminder])('the words of a text or a note lie by its own word in a drawing whose names float: no block stands', (node) => {
    expect(wordsStanding(node, viewOf('billboard', node))).not.toBeNull()
    expect(wordsStanding(saying(node, 'flat'), viewOf('billboard', saying(node, 'flat')))).toBeNull()
  })

  it('a low camera stands the words that say flat up all the same', () => {
    const flat = saying(tally, 'flat')
    expect(wordsStanding(flat, viewOf('billboard', flat, true))).toEqual(wordsStanding(tally, FLOATS))
  })

  it('a name is on a tag by its own word, and off it by its own word', () => {
    const floating = saying(usher, 'billboard')
    expect(tagStanding(floating, viewOf('flat', floating), GROUND)).toEqual(tagStanding(usher, FLOATS, GROUND))
    const lying = saying(usher, 'flat')
    expect(tagStanding(lying, viewOf('billboard', lying), GROUND)).toBeNull()
  })

  it('the names’ drawing asks the one reader, of each shape, and nowhere compares the setting itself', () => {
    expect(drawing.match(/labelFloats\(/g)).toHaveLength(1)
    expect(drawing).toContain('const labelsOf = (node: NodeItem): LabelView => (labelFloats(doc, node) ? floating : lying)\n')
    expect(drawing).toContain('tagStanding(node, labelsOf(node), backgroundOf(doc))')
    expect(drawing).toContain('wordsStanding(node, labelsOf(node))')
    expect(drawing).not.toMatch(/settings\.labelMode/)
  })
})
