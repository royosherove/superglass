import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { loadSample } from '../samples'
import { checkAnswered } from './check'
import { clearestView, readFrom } from './clearestView'
import { opened, PICTURE_MOST, PICTURE_SIZE } from './pictureNames'
import { flatNamesSaid, layerNamesDrawnHigh, namesDrawn, namesDrawnSmallSaid, smallNamesSaid, withoutPlated, withTitles } from './smallNames'
import type { WordsPictured } from './smallNames'
import { applyOps } from './ops'
import { smallWordsAmong } from './smallWords'

/** The names of shapes that a 3D picture draws too small to read, and no plate shows. The bakery is made up. */

/** Shelves in rows of `row`, as many rows: too many for each of their names to have a plate beside its shelf. */
function shelves(row: number, across: number, deep: number, kind: NodeItem['kind'] = 'art'): ArchDocument {
  const doc = createDocument('Bakery')
  for (let at = 0; at < row * row; at++) {
    const id = `s${at}`
    doc.nodes[id] = createNode({ id, kind, label: `Rye bread shelf ${at}`, layerId: doc.layers[0].id, x: (at % row) * across, z: Math.floor(at / row) * deep, size: { width: 60, depth: 40, height: 10 } })
  }
  return doc
}

const USUAL = { ...PICTURE_SIZE, stage: PICTURE_SIZE, layerNames: true, most: PICTURE_MOST }
/** A picture twice as large. */
const LARGE = { ...USUAL, width: 3200, height: 2000 }
const from = (doc: ArchDocument) => ({ ...readFrom(undefined, doc, PICTURE_SIZE)!, clearest: () => clearestView(doc, PICTURE_SIZE) })
const said = (doc: ArchDocument, picture = USUAL) => smallNamesSaid(doc, from(doc), picture)?.message

/** Words of so many connectors that would have to be so many times as large, with a sentence of their own. */
const words = (count: number, grow: number) => ({ count, grow, said: () => 'THE WORDS.' })

describe('names and words of connectors that are too small in one picture', () => {
  const SMALL = { ...USUAL, width: 800, height: 500 }
  const on = (high: number, id = 'a') => ({ id, high, onPlate: true })
  const lies = (high: number, id = 'b') => ({ ...on(high, id), onPlate: false })
  const HEAD = 'The names of all 2 shapes are too small to read in this picture (about 5 px high)'
  const told = (count: number, grow: number, picture = SMALL) => namesDrawnSmallSaid([on(5.5), on(5.5, 'c')], { ...picture, words: words(count, grow) })

  it('are told in one sentence with the one size that makes both readable', () => {
    expect(told(8, 2.5)).toBe(`${HEAD}, and so are the words of 8 connectors: a picture of 1600 x 1000 px makes both readable.`)
    expect(told(1, 1.2)).toBe(`${HEAD}, and so are the words of 1 connector: a picture of 1600 x 1000 px makes both readable.`)
    // The size that the words need, where it is the larger one.
    expect(told(8, 4)).toBe(`${HEAD}, and so are the words of 8 connectors: a picture of 3200 x 2000 px makes both readable.`)
    // Where that is larger than a picture may be, the size at which the words can just be read.
    expect(told(8, 6)).toBe(`${HEAD}, and so are the words of 8 connectors: a picture of 3500 x 2200 px makes both readable.`)
  })

  it('are told apart where a picture for the words would be too large, and go in parts together where one for the names would', () => {
    expect(told(8, 8)).toBe(`${HEAD}: a picture of 1600 x 1000 px makes them 11 px. THE WORDS.`)
    expect(told(8, 6, { ...SMALL, most: 1000 })).toBe(`${HEAD}, and so are the words of 8 connectors: take the picture in parts ("shapes" or "layer").`)
  })

  it('say how many of the names that size is for', () => {
    expect(namesDrawnSmallSaid([on(5.5), on(5.5, 'c'), lies(2)], { ...SMALL, words: words(3, 2) })).toBe('The names of all 3 shapes are too small to read in this picture (about 5 px high), and so are the words of 3 connectors: a picture of 1600 x 1000 px makes 2 of them and the words readable.')
  })

  it('go in parts together in a flat picture, and names that plates show are not told', () => {
    const flat = (...drawn: Parameters<typeof flatNamesSaid>[0]) => flatNamesSaid(drawn, { words: words(4, 2) }, (id) => id)
    expect(flat(lies(5), on(11))).toBe('The name of 1 of the 2 shapes is too small to read in this picture (about 5 px high): "b". So are the words of 4 connectors. Take the picture in parts ("shapes" or "layer").')
    expect(flat(on(11))).toBeNull()
  })

  it('share the size of a larger 3D picture, which is not promised for a name that a shape stands before', () => {
    const beside = (doc: ArchDocument, picture = USUAL, grow = 2) => smallNamesSaid(doc, from(doc), { ...picture, words: words(9, grow) })?.message
    expect(beside(shelves(10, 150, 80))).toMatch(/ and \d+ more\. So are the words of 9 connectors\. A picture of 3100 x 2000 px makes both readable\.$/)
    expect(beside(shelves(9, 200, 70))).toMatch(/ more\. So are the words of 9 connectors\. A picture of 2700 x 1700 px makes 3 of them and the words readable\. A shape stands before a part of .* The camera "clearest" shows them whole\.$/)
    expect(beside(shelves(9, 200, 70), USUAL, 9)).toMatch(/ makes 3 of them 11 px\. A shape stands .* whole\. THE WORDS\.$/)
    expect(beside(shelves(9, 200, 70), LARGE)).toMatch(/partly hidden in this picture .* whole\. THE WORDS\.$/)
  })
})

describe('the names of shapes that are too small to read in a 3D picture', () => {
  it('are counted, the first three by name, with the size of a picture that makes them large enough', () => {
    const doc = shelves(10, 150, 80)
    expect(said(doc)).toMatch(/^The names of \d+ shapes are too small to read in this picture \(about 5 px high\): "Rye bread shelf \d+", "Rye bread shelf \d+", "Rye bread shelf \d+" and \d+ more\. A picture of 3100 x 2000 px makes them 11 px\.$/)
    expect(said(doc, LARGE)).toBeUndefined()
  })

  it('are asked of a larger picture for those alone that are read in it, and the others are told as partly hidden, there too', () => {
    const doc = shelves(9, 200, 70)
    const cut = '"Rye bread shelf 18", "Rye bread shelf 19", "Rye bread shelf 20" and 4 more'
    expect(said(doc)).toBe(`The names of 10 shapes are too small to read in this picture (about 5 px high): "Rye bread shelf 18", "Rye bread shelf 19", "Rye bread shelf 20" and 7 more. A picture of 2700 x 1700 px makes 3 of them 11 px. A shape stands before a part of ${cut}, in a larger picture too. The camera "clearest" shows them whole.`)
    expect(said(doc, LARGE)).toBe(`The names of 7 shapes are partly hidden in this picture by the shapes before them: ${cut}. The camera "clearest" shows them whole.`)
    expect(smallNamesSaid(doc, from(doc), LARGE)?.names).toHaveLength(7)
  })

  it('name the camera "clearest" only where it shows each of them whole and large enough', () => {
    const doc = shelves(9, 200, 70)
    const best = clearestView(doc, PICTURE_SIZE)!
    const cut = from(doc).small.filter(({ cutBy }) => cutBy)
    expect(cut).toHaveLength(7)
    const told = (clearest: (() => typeof best | null) | undefined) => smallNamesSaid(doc, { ...from(doc), clearest }, LARGE)?.message
    const none = 'No camera that was tried shows them all: more room between the shapes may.'
    expect(told(() => best)).toContain('The camera "clearest" shows them whole.')
    for (const [what, short] of Object.entries({
      'one is hidden there': { ...best, unseen: new Set([cut[0].node.id]) },
      'one is cut there': { ...best, small: [{ ...cut[0], high: 12 }] },
      'one is small there': { ...best, small: [{ node: cut[0].node, high: 3 }] },
      'no view was found': null,
    })) {
      expect(told(() => short), what).toContain(none)
      expect(told(() => short), what).not.toContain('clearest')
    }
    // Small on the stage, and large enough in this picture.
    expect(told(() => ({ ...best, small: [{ node: cut[0].node, high: 6 }] }))).toContain('The camera "clearest" shows them whole.')
    expect(told(undefined)).toContain('More room between the shapes may show them; a picture says whether the camera "clearest" does.')
  })

  it('are asked of parts of the drawing where no picture is large enough', () => {
    expect(said(shelves(8, 200, 120, 'box'))).toBe('The name of 1 shape is too small to read in this picture (about 3 px high): "Rye bread shelf 9". Take the picture in parts ("shapes", some at a time).')
  })

  it('name the option of a layer only where the picture shows two or more', () => {
    const doc = shelves(8, 200, 120, 'box')
    const upstairs = applyOps(doc, [{ op: 'addLayer', name: 'Upstairs' }]).doc
    expect(said(upstairs)).toMatch(/Take the picture in parts \("shapes" or "layer"\)\.$/)
    upstairs.layers.at(-1)!.visible = false
    expect(said(upstairs)).toMatch(/Take the picture in parts \("shapes", some at a time\)\.$/)
  })

  it('are as high as is said or higher: a height is rounded down', () => {
    const view = shelves(1, 400, 200)
    const [node] = Object.values(view.nodes)
    const { pose } = from(view)
    const times = (high: number) => smallNamesSaid(view, { small: [{ node, high }], pose }, { ...USUAL, width: 1600, height: 1000 })?.message
    expect(times(7.6)).toContain('(about 7 px high)')
    expect(times(0.4)).toContain('(about 1 px high)')
  })

  it('are none where a plate shows each', () => {
    expect(said(shelves(8, 160, 120))).toBeUndefined()
  })

  it('are those of the picture also where the page takes the view back for it', () => {
    const doc = shelves(9, 200, 70)
    const { small, pose } = readFrom(undefined, doc, PICTURE_SIZE)!
    const near = { ...pose!, position: pose!.position.map((at, axis) => pose!.target[axis] + (at - pose!.target[axis]) * 0.55) as [number, number, number] }
    const seen = readFrom({ id: 'near', name: 'Near', pose: near }, doc, PICTURE_SIZE)!
    expect(smallNamesSaid(doc, { small, pose }, USUAL)?.names).toHaveLength(10)
    expect(smallNamesSaid(doc, seen, USUAL)?.names.length).toBeGreaterThan(5)
  })

  it('are neither small nor hidden where the title of a zone gives its room to the plate of the name', () => {
    const view = opened(loadSample('agent-platform-2027')!, null)!
    const { small, faults } = readFrom(undefined, view, PICTURE_SIZE)!
    expect(small).toEqual([])
    expect(faults).toEqual(['the words "reads"'])
  })

  it('are a note of the check, and no finding', () => {
    const report = checkAnswered(shelves(9, 200, 70))
    expect(report.findings).toEqual([])
    expect(report.notes).toEqual([
      { kind: 'small-in-3d', message: 'In 3D the names of 10 shapes are too small to read in a picture of 1600 x 1000 px (about 5 px high): "Rye bread shelf 18" (s18), "Rye bread shelf 19" (s19), "Rye bread shelf 20" (s20) and 7 more. A picture of 2700 x 1700 px makes 3 of them 11 px. A shape stands before a part of "Rye bread shelf 18" (s18), "Rye bread shelf 19" (s19), "Rye bread shelf 20" (s20) and 4 more, in a larger picture too. More room between the shapes may show them; a picture says whether the camera "clearest" does.', shapes: ['s18', 's19', 's20', ...Array.from({ length: 7 }, () => expect.any(String))] },
    ])
  })

  it('choose between views that hide as much, and never against one that hides less', () => {
    const doc = shelves(9, 200, 70)
    const best = clearestView(doc, PICTURE_SIZE)!
    expect(readFrom(undefined, doc, PICTURE_SIZE)!.small.length).toBeGreaterThan(5)
    expect([best.look.round === 35 && best.look.up === 35, best.faults, best.partly, best.small]).toEqual([false, 0, 0, []])
  })

  it('are the same of the usual view and of a saved one from the same camera', () => {
    const view = opened(loadSample('data-flows')!, null)!
    const { small, pose } = readFrom(undefined, view, PICTURE_SIZE)!
    const saved = readFrom({ id: 'v1', name: 'Saved', pose: pose! }, view, PICTURE_SIZE)!
    expect(small.length).toBeGreaterThan(1)
    expect(saved.small).toEqual(small)
  })

  it('send no drawing of more than 200 shapes and connectors with nothing hidden to the other views', () => {
    expect(clearestView(shelves(15, 160, 260), PICTURE_SIZE)!.look).toMatchObject({ round: 35, up: 35 })
  })
})

describe('the names of a picture as the page drew them', () => {
  const on = (high: number, id = 'a') => ({ id, high, onPlate: true })
  const lies = (high: number, id = 'b') => ({ id, high, onPlate: false })
  const SMALL = { ...USUAL, width: 800, height: 500 }

  it('take a name out of those that were reckoned small where a plate shows it after all', () => {
    const doc = shelves(10, 150, 80)
    const taken = from(doc)
    const [first, second] = taken.small.map(({ node }) => node.id)
    const left = withoutPlated(taken, [on(11, first), lies(5, second)])
    expect(left.small.map(({ node }) => node.id)).toEqual(taken.small.map(({ node }) => node.id).filter((id) => id !== first))
    expect(smallNamesSaid(doc, withoutPlated(taken, taken.small.map(({ node }) => on(11, node.id))), USUAL)).toBeNull()
  })

  it('are told all at once where none of them can be read, with the size that draws as large as they are drawn again', () => {
    expect(namesDrawnSmallSaid([on(5.5), on(5.5, 'c')], SMALL)).toBe('The names of all 2 shapes are too small to read in this picture (about 5 px high): a picture of 1600 x 1000 px makes them 11 px.')
    expect(namesDrawnSmallSaid([on(5.5), on(5.5, 'c'), lies(2)], SMALL)).toBe('The names of all 3 shapes are too small to read in this picture (about 5 px high): a picture of 1600 x 1000 px makes 2 of them 11 px.')
    expect(namesDrawnSmallSaid([lies(5.5)], SMALL)).toBe('The name of 1 shape is too small to read in this picture (about 5 px high): a picture of 1600 x 1000 px makes it 11 px.')
    expect(namesDrawnSmallSaid([on(7.99)], SMALL)).toContain('(about 7 px high)')
  })

  it('are counted where others can be read, with the size for those that are drawn again', () => {
    const small = [on(4.4), on(4.4, 'c'), on(4.4, 'd')]
    const TINY = { ...USUAL, width: 640, height: 400 }
    expect(namesDrawnSmallSaid([...small, lies(9)], TINY)).toBe('The names of 3 of the 4 shapes are too small to read in this picture (about 4 px high): a picture of 1600 x 1000 px makes them 11 px.')
    expect(namesDrawnSmallSaid([...small, lies(2), lies(5), lies(9)], TINY)).toBe('The names of 5 of the 6 shapes are too small to read in this picture (about 4 px high): a picture of 1600 x 1000 px makes 4 of them 11 px.')
    expect(namesDrawnSmallSaid([on(4.4), lies(9)], TINY)).toBe('The name of 1 of the 2 shapes is too small to read in this picture (about 4 px high): a picture of 1600 x 1000 px makes it 11 px.')
  })

  it('are not told where every one can be read, where there is none, and where those that are small lie beside others, which are told by name', () => {
    for (const drawn of [[on(8), lies(8)], [], [on(11), lies(5)]]) expect(namesDrawnSmallSaid(drawn, SMALL)).toBeNull()
  })

  it('of a flat picture are counted and named where they stay small beside others, and one on a plate is none of them', () => {
    const labels: Record<string, string> = { a: 'Rye', b: 'Oat', c: 'Spelt', d: 'Wheat', e: 'Malt' }
    const told = (...drawn: Parameters<typeof flatNamesSaid>[0]) => flatNamesSaid(drawn, {}, (id) => labels[id])
    expect(told(on(11), lies(7.9), lies(5.4, 'c'), lies(6, 'd'), lies(5.5, 'e'))).toBe('The names of 4 of the 5 shapes are too small to read in this picture (about 5 px high): "Oat", "Spelt", "Wheat" and 1 more. Take the picture in parts ("shapes" or "layer").')
    expect(told(lies(5), lies(8, 'c'))).toBe('The name of 1 of the 2 shapes is too small to read in this picture (about 5 px high): "Oat". Take the picture in parts ("shapes" or "layer").')
    expect(told(on(11), lies(8))).toBeNull()
    expect(told(lies(8), lies(11, 'c'))).toBeNull()
    expect(told()).toBeNull()
  })

  it('are all counted from a low camera, with the size that all of them need or the step that is given in its place', () => {
    expect(namesDrawnSmallSaid([lies(4.4), lies(5), lies(9)], SMALL, {})).toBe('The names of 2 of the 3 shapes are too small to read in this picture (about 4 px high): a picture of 2000 x 1300 px makes them 11 px.')
    expect(namesDrawnSmallSaid([on(5.5), lies(4.4), lies(9)], SMALL, {})).toBe('The names of 2 of the 3 shapes are too small to read in this picture (about 4 px high): a picture of 2000 x 1300 px makes them 11 px.')
    const step = 'take it from above.'
    expect(namesDrawnSmallSaid([on(5.5), lies(3), lies(9)], SMALL, { step })).toBe('The names of 2 of the 3 shapes are too small to read in this picture (about 3 px high): take it from above.')
    expect(namesDrawnSmallSaid([lies(3)], { ...SMALL, words: words(7, 2) }, { step })).toBe('The name of 1 shape is too small to read in this picture (about 3 px high), and so are the words of 7 connectors: take it from above.')
    expect(namesDrawnSmallSaid([lies(8)], SMALL, { step })).toBeNull()
  })

  it('are found again among all that is said with the picture', () => {
    for (const drawn of [[on(5.5), on(5.5, 'c')], [on(5.5), lies(9)], [lies(3)]]) {
      for (const low of drawn.some(({ onPlate }) => onPlate) ? [undefined] : [{}, { step: 'take it from above.' }]) {
        const said = namesDrawnSmallSaid(drawn, SMALL, low)!
        expect(smallWordsAmong(`Two stored pictures are not here. ${said}`)).toBe(said)
      }
    }
  })

  it('are read only from a list that says each by its id, its height and its plate', () => {
    expect(namesDrawn([on(5.5), lies(2)])).toEqual([on(5.5), lies(2)])
    for (const said of [undefined, null, 'names', {}, [null], [{ id: 'a', high: 5 }], [on(Number.NaN)], [on(0)], [{ ...on(5), id: 7 }]]) expect(namesDrawn(said)).toBeNull()
  })
})

describe('the titles of zones and the names of layers that cannot be read in a 3D picture', () => {
  const doc = createDocument('Bakery')
  const [ground] = doc.layers
  for (const [id, label] of [['yard', 'Yard'], ['hall', 'Hall'], ['street', 'Street']]) doc.nodes[id] = createNode({ id, kind: 'zone', label, layerId: ground.id, x: 0, z: 0 })
  doc.nodes.oven = createNode({ id: 'oven', kind: 'box', label: 'Oven', layerId: ground.id, x: 0, z: 0 })
  ground.name = 'Street level'
  doc.layers.push({ ...ground, id: 'up', name: 'Upstairs' })
  const lies = (id: string, high: number) => ({ id, high, onPlate: false })
  const words: WordsPictured = { count: 3, grow: 2.2, said: () => 'words' }
  type Drawn = { id: string; high: number; onPlate: boolean }[]
  const beside = (names: Drawn, layers: { id: string; high: number }[], more: WordsPictured | null = null) => withTitles(doc, { names, layers }, more, USUAL)
  const told = (...of: Parameters<typeof beside>) => beside(...of)?.said()

  it('are counted in one sentence, with the first three and a size at which the smallest can be read', () => {
    expect(told([lies('yard', 5.5)], [])).toBe('The title of 1 zone cannot be read in this picture: "Yard". A picture of 3200 x 2000 px makes it 11 px.')
    expect(told([lies('yard', 7), lies('hall', 6), lies('street', 9)], [{ id: ground.id, high: 5.5 }, { id: 'up', high: 7.9 }])).toBe('The titles of 2 zones and the names of 2 layers cannot be read in this picture: "Yard", "Hall", "Street level" and 1 more. A picture of 3200 x 2000 px makes them 11 px.')
    // The largest picture that may be asked makes the smallest of them no more than readable.
    expect(told([lies('yard', 4)], [])).toBe('The title of 1 zone cannot be read in this picture: "Yard". A picture of 3200 x 2000 px makes it readable.')
  })

  it('are asked of parts of the drawing where the picture leaves a name out or no size is large enough', () => {
    expect(told([], [{ id: 'up', high: 0 }])).toBe('The name of 1 layer cannot be read in this picture: "Upstairs". Take the picture in parts ("shapes" or "layer").')
    expect(told([lies('yard', 1)], [])).toMatch(/: "Yard"\. Take the picture in parts \("shapes" or "layer"\)\.$/)
  })

  it('have one step with the words of connectors, by the smallest of them all, and the step that is handed to them', () => {
    expect(told([lies('yard', 5.5)], [], words)).toBe('The title of 1 zone cannot be read in this picture: "Yard". Nor can the words of 3 connectors. A picture of 3600 x 2200 px makes them all readable.')
    expect(told([lies('yard', 5.5)], [{ id: 'up', high: 0 }], words)).toMatch(/Nor can the words of 3 connectors\. Take the picture in parts \("shapes" or "layer"\)\.$/)
    expect(beside([lies('yard', 5.5)], [])?.said('take another.')).toBe('The title of 1 zone cannot be read in this picture: "Yard". Take another.')
  })

  it('have one step with the names of shapes: the size that the smallest of them needs, or parts for them all', () => {
    const small = (high: number, of: WordsPictured | null) => namesDrawnSmallSaid([{ id: 'oven', high, onPlate: true }, { id: 'till', high, onPlate: true }], { ...USUAL, words: of })
    const first = (high: number) => `The names of all 2 shapes are too small to read in this picture (about ${high} px high), and `
    expect(small(7, beside([lies('yard', 5.5)], []))).toBe(`${first(7)}the title of 1 zone ("Yard") cannot be read either: a picture of 2600 x 1600 px makes them all readable.`)
    expect(small(7, beside([lies('yard', 4.5)], []))).toContain('a picture of 4000 x 2500 px makes them all readable.')
    expect(small(5, beside([lies('yard', 7)], [{ id: 'up', high: 7 }], words))).toBe(`${first(5)}the title of 1 zone ("Yard"), the name of 1 layer ("Upstairs") and the words of 3 connectors cannot be read either: a picture of 3600 x 2200 px makes them all readable.`)
    expect(small(7, beside([], [{ id: 'up', high: 0 }]))).toBe(`${first(7)}the name of 1 layer ("Upstairs") cannot be read either: take the picture in parts ("shapes" or "layer").`)
  })

  it('are told behind the names that are said one by one, before the step that is for them too', () => {
    const view = shelves(10, 150, 80)
    const titles = withTitles(doc, { names: [lies('yard', 5)], layers: [] }, null, USUAL)
    expect(smallNamesSaid(view, from(view), { ...USUAL, words: titles })?.message).toMatch(/ and \d+ more\. The title of 1 zone \("Yard"\) cannot be read either\. A picture of \d+ x \d+ px makes them all readable\.$/)
    const hidden = shelves(9, 200, 70)
    expect(smallNamesSaid(hidden, from(hidden), { ...USUAL, words: titles })?.message).toMatch(/A picture of \d+ x \d+ px makes 3 of them and the titles readable\. A shape stands before/)
  })

  it('are not counted where they can be read, and the names of shapes are not among them', () => {
    const read: Parameters<typeof beside> = [[lies('yard', 8), { id: 'hall', high: 5, onPlate: true }, lies('oven', 3), lies('gone', 3)], [{ id: 'up', high: 8 }]]
    expect(beside(...read)).toBeNull()
    expect(beside(read[0], read[1], words)).toBe(words)
  })

  it('are found among all that is said with a picture', () => {
    for (const said of [told([lies('yard', 5)], [], words), told([], [{ id: 'up', high: 5 }]), told([lies('yard', 5)], [{ id: 'up', high: 5 }])]) expect(smallWordsAmong(`Two stored pictures are not here. ${said}`)).toBe(said)
  })

  it('are none where the page does not say how high the names of layers are', () => {
    expect(layerNamesDrawnHigh([{ id: 'up', high: 4 }])).toEqual([{ id: 'up', high: 4 }])
    for (const said of [undefined, null, 'up', [null], [{ id: 'up' }], [{ id: 1, high: 4 }], [{ id: 'up', high: -1 }], [{ id: 'up', high: Number.NaN }]]) expect(layerNamesDrawnHigh(said), JSON.stringify(said)).toEqual([])
  })
})
