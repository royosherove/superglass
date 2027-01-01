import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { loadSample } from '../samples'
import { checkAnswered } from './check'
import { clearestView, readFrom } from './clearestView'
import { opened, PICTURE_MOST, PICTURE_SIZE } from './pictureNames'
import { flatNamesSaid, LARGER_HIDES_TOO, namesDrawn, namesDrawnSmallSaid, smallNamesSaid, withoutPlated } from './smallNames'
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

describe('the names of shapes that are too small to read in a 3D picture', () => {
  it('are counted, the first three by name, with the size of a picture that makes them large enough', () => {
    const doc = shelves(10, 150, 80)
    expect(said(doc)).toMatch(/^The names of \d+ shapes are too small to read in this picture \(about 6 px high\): "Rye bread shelf \d+", "Rye bread shelf \d+", "Rye bread shelf \d+" and \d+ more\. A picture of 3100 x 2000 px makes them 11 px\.$/)
    expect(said(doc, LARGE)).toBeUndefined()
  })

  it('are asked of a larger picture for those alone that are read in it, and the others are told as partly hidden, there too', () => {
    const doc = shelves(9, 200, 70)
    const cut = '"Rye bread shelf 18", "Rye bread shelf 19", "Rye bread shelf 20" and 4 more'
    expect(said(doc)).toBe(`The names of 10 shapes are too small to read in this picture (about 6 px high): "Rye bread shelf 18", "Rye bread shelf 19", "Rye bread shelf 20" and 7 more. A picture of 2700 x 1700 px makes 3 of them 11 px. A shape stands before a part of ${cut}, in a larger picture too. The camera "clearest" shows them whole.`)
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
    expect(said(shelves(8, 200, 120, 'box'))).toBe('The name of 1 shape is too small to read in this picture (about 3 px high): "Rye bread shelf 9". Take the picture in parts ("shapes" or "layer").')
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

  it('are told as small and not as hidden, also where the plate of the title of a zone has the only room', () => {
    const view = opened(loadSample('agent-platform-2027')!, null)!
    const { small, faults } = readFrom(undefined, view, PICTURE_SIZE)!
    expect(small.map(({ node }) => node.label)).toEqual(['Wait for\ndocuments'])
    expect(faults).toEqual(['the words "reads"'])
  })

  it('are a note of the check, and no finding', () => {
    const report = checkAnswered(shelves(9, 200, 70))
    expect(report.findings).toEqual([])
    expect(report.notes).toEqual([
      { kind: 'small-in-3d', message: 'In 3D the names of 10 shapes are too small to read in a picture of 1600 x 1000 px (about 6 px high): "Rye bread shelf 18" (s18), "Rye bread shelf 19" (s19), "Rye bread shelf 20" (s20) and 7 more. A picture of 2700 x 1700 px makes 3 of them 11 px. A shape stands before a part of "Rye bread shelf 18" (s18), "Rye bread shelf 19" (s19), "Rye bread shelf 20" (s20) and 4 more, in a larger picture too. More room between the shapes may show them; a picture says whether the camera "clearest" does.', shapes: ['s18', 's19', 's20', ...Array.from({ length: 7 }, () => expect.any(String))] },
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
    expect(told(on(11), lies(8))).toBe('In this picture at least 1 name is under 11 px: it is drawn again beside its shape, wider than it. Among them: "Rye". Take the picture in parts ("shapes" or "layer") or shorten the names.')
    expect(told(lies(8), lies(11, 'c'))).toBeNull()
    expect(told()).toBeNull()
  })

  it('are promised no size from a low camera but for those that a plate shows', () => {
    expect(namesDrawnSmallSaid([lies(3.1), lies(5), lies(9)], SMALL, '.')).toBe('The names of 2 of the 3 shapes are too small to read in this picture (about 3 px high).')
    expect(namesDrawnSmallSaid([lies(3.1), lies(5)], SMALL, LARGER_HIDES_TOO)).toBe('The names of all 2 shapes are too small to read in this picture (about 3 px high), and from so low a view shapes may hide them in a larger one too: take it with the camera "clearest" or in the flat view.')
    expect(namesDrawnSmallSaid([on(5.5), lies(3), lies(6), lies(9)], SMALL, '.')).toBe('The names of 3 of the 4 shapes are too small to read in this picture (about 5 px high): a picture of 1600 x 1000 px makes 1 of them 11 px.')
  })

  it('are found again among all that is said with the picture', () => {
    for (const drawn of [[on(5.5), on(5.5, 'c')], [on(5.5), lies(9)], [lies(3)]]) {
      for (const low of drawn.some(({ onPlate }) => onPlate) ? [undefined] : ['.', LARGER_HIDES_TOO]) {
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
