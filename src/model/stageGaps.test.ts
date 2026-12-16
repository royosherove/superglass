import { freeze, produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { loadSample, SAMPLES } from '../samples'
import { createLayer } from './defaults'
import { subDiagramsOf } from './diagrams'
import { layerHeights } from './layerRoom'
import { layerElevation } from './layers'
import { asDrawn, GAP_MAX, sameDrawing, sameInEveryValue, STAGE_GAPS, stageGapsOf, withStageGaps } from './stageGaps'
import { storeys } from './testing/drawing'
import type { ArchDocument } from './types'
import { parseDocument, serializeDocument } from './validate'

/** What stands under the key of a document. */
const laidOn = (doc: object): unknown => (doc as Record<symbol, unknown>)[STAGE_GAPS]

/** A document, or the diagram inside a shape, with that under its key, whatever it is, laid by hand. */
function carrying<D extends object = ArchDocument>(laid: unknown, doc?: D): D {
  return { ...(doc ?? storeys()), [STAGE_GAPS]: laid } as D
}

/** How high each layer of a document stands at its Spread, in the order of its layers. */
const stands = (doc: ArchDocument): number[] => doc.layers.map((layer) => layerElevation(doc, layer.id))

/** What counts under each layer of a document, in the order of its layers. */
const counts = (doc: ArchDocument): [string, number][] => Object.entries(stageGapsOf(doc))

/** The keys of a document that are Symbols. */
const symbolsOf = (doc: object): symbol[] => Object.getOwnPropertySymbols(doc)

describe('the room under layers that a document carries', () => {
  it('rides through an edit of a frozen document by immer, and the freeze of a document leaves it as it was', () => {
    const laid = { mid: 120 }
    const doc = freeze(carrying(laid), true)
    expect(Object.isFrozen(doc.nodes.a)).toBe(true)
    expect(Object.isFrozen(laid)).toBe(false)
    const edits: ((draft: ArchDocument) => void)[] = [
      (draft) => void (draft.nodes.a.label = 'Renamed'),
      (draft) => void (draft.settings.layerSpacing = 200),
      (draft) => void draft.layers.reverse(),
      () => undefined,
    ]
    const after = edits.map((edit) => produce(doc, edit))
    expect(after.map((made) => made === doc)).toEqual([false, false, false, true])
    for (const made of after) expect(laidOn(made)).toBe(laid)
  })

  it('rides through a copy by spread, also with another Spread, other layers and other shapes laid over it', () => {
    const doc = withStageGaps(storeys(), { mid: 120 })
    const laid = laidOn(doc)
    expect(laidOn({ ...doc })).toBe(laid)
    const other = storeys()
    const over = { ...doc, settings: { ...doc.settings, layerSpacing: 80 }, layers: other.layers, nodes: other.nodes }
    expect(laidOn(over)).toBe(laid)
    expect(counts(over)).toEqual([['mid', 120]])
  })

  it('is not in the JSON text of a document and not in a structured clone of it', () => {
    const bare = storeys()
    const doc = withStageGaps(bare, { mid: 120, top: 40 })
    expect(JSON.stringify(doc)).toBe(JSON.stringify(bare))
    const clone = structuredClone(doc)
    expect(symbolsOf(clone)).toEqual([])
    expect(asDrawn(clone)).toBe(clone)
  })

  it.each([
    ['the main diagram open', false],
    ['a diagram open inside a shape', true],
  ])('is not in the file that is written with %s, and the file is read back with no repair', (_open, inside) => {
    const bare = storeys(inside)
    const doc = withStageGaps(bare, { mid: 120, top: 40 })
    const written = serializeDocument(doc)
    expect(written).toBe(serializeDocument(asDrawn(doc)))
    expect(written).toBe(serializeDocument(bare))
    expect(parseDocument(JSON.parse(written)).repairs).toBe(0)
  })
})

describe('what counts under each layer, whatever stands under the key', () => {
  it('is nothing for a document with no key', () => {
    expect(counts(storeys())).toEqual([])
  })

  it.each<[string, unknown, [string, number][]]>([
    ['a record with no entry', {}, []],
    ['0', { mid: 0 }, []],
    ['120', { mid: 120 }, [['mid', 120]]],
    ['a negative number', { mid: -5, top: 30 }, [['top', 30]]],
    ['a number over the bound', { mid: GAP_MAX + 1 }, [['mid', GAP_MAX]]],
    ['a number that is not finite', { mid: Number.NaN, top: Number.POSITIVE_INFINITY }, []],
    ['a text of digits', { mid: '120' }, []],
    ['null', { mid: null }, []],
    ['a list', { mid: [120] }, []],
    ['an id that is no layer of the stack', { gone: 120 }, []],
    ['the lowest layer', { low: 120, top: 40 }, [['top', 40]]],
    ['names that every object knows', Object.fromEntries([['__proto__', 120], ['constructor', 120], ['toString', 120]]), []],
    ['null under the key itself', null, []],
    ['a number under the key itself', 120, []],
    ['a list under the key itself', [0, 120, 120], []],
    ['a Map under the key itself', new Map([['mid', 120]]), []],
  ])('with %s, and the layers stand by that alone', (_title, laid, counted) => {
    const doc = carrying(laid)
    expect(counts(doc)).toEqual(counted)
    const { mid = 0, top = 0 }: Record<string, number> = Object.fromEntries(counted)
    expect(stands(doc)).toEqual([-240, mid, 240 + mid + top])
  })

  it('is what was laid for a layer whose id is a name that every object knows, and nothing where none was laid', () => {
    const doc = storeys()
    doc.layers = [createLayer('Low', 0, 'low'), createLayer('One', 1, '__proto__'), createLayer('Two', 2, 'constructor'), createLayer('Three', 3, 'toString')]
    expect(counts(carrying({}, doc))).toEqual([])
    const laid = Object.fromEntries([['__proto__', 120], ['constructor', 30], ['toString', 40]])
    expect(counts(carrying(laid, doc))).toEqual([['__proto__', 120], ['constructor', 30], ['toString', 40]])
    expect(stands(carrying({}, doc))).toEqual([0, 240, 480, 720])
    expect(stands(carrying(laid, doc))).toEqual([0, 360, 630, 910])
    expect(stageGapsOf(carrying(laid, doc)).valueOf).toBeUndefined()
  })

  it('goes with the id of a layer through a reorder, and the layer that becomes the lowest has none while it is', () => {
    const doc = withStageGaps(storeys(), { mid: 120, top: 40 })
    const [low, mid, top] = doc.layers
    expect(counts({ ...doc, layers: [low, top, mid] })).toEqual([['top', 40], ['mid', 120]])
    expect(counts({ ...doc, layers: [mid, low, top] })).toEqual([['top', 40]])
    expect(counts({ ...doc, layers: [low, mid, top] })).toEqual([['mid', 120], ['top', 40]])
  })

  it('is counted once for a record and a list of layers that cannot be written in place', () => {
    const doc = freeze(withStageGaps(storeys(), { mid: 120 }), true)
    expect(stageGapsOf(doc)).toBe(stageGapsOf({ ...doc }))
    const loose = withStageGaps(storeys(), { mid: 120 })
    expect(stageGapsOf(loose)).not.toBe(stageGapsOf(loose))
  })
})

describe('with no room that counts', () => {
  it('every example and every diagram inside one stands on the very table of heights, at its own Spread and at 0, 40, 80 and 240', () => {
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)
      if (!doc) throw new Error(`no example ${id}`)
      expect(asDrawn(doc), id).toBe(doc)
      for (const stack of [doc, ...Object.values(subDiagramsOf(doc))]) {
        const zeros = Object.fromEntries(stack.layers.map((layer) => [layer.id, 0]))
        for (const spread of [doc.settings.layerSpacing, 0, 40, 80, 240]) {
          const stood = layerHeights(stack, spread)
          expect(layerHeights(carrying({}, stack), spread), id).toBe(stood)
          expect(layerHeights(carrying(zeros, stack), spread), id).toBe(stood)
        }
      }
    }
  })
})

describe('laying room under the layers of a document', () => {
  it('lays what counts and nothing else: held to the bound, no entry of 0, none for the lowest layer or a layer that is not there', () => {
    const doc = withStageGaps(storeys(), { low: 50, mid: 120, top: GAP_MAX + 5, gone: 9 })
    expect(Object.entries(laidOn(doc) as object)).toEqual([['mid', 120], ['top', GAP_MAX]])
    expect(counts(doc)).toEqual([['mid', 120], ['top', GAP_MAX]])
  })

  it('takes the place of what was laid before', () => {
    const doc = withStageGaps(withStageGaps(storeys(), { mid: 120 }), { top: 30 })
    expect(counts(doc)).toEqual([['top', 30]])
  })

  it('hands back the very document where it carried none and none counts, and a document with no key where the last is taken off', () => {
    const doc = storeys()
    expect(withStageGaps(doc, {})).toBe(doc)
    expect(withStageGaps(doc, { mid: 0, top: -3, low: 80 })).toBe(doc)
    const lowered = withStageGaps(withStageGaps(doc, { mid: 120 }), { mid: 0 })
    expect(symbolsOf(lowered)).toEqual([])
    expect(sameDrawing(lowered, doc)).toBe(true)
  })

  it('lays a record that cannot be written in place, on a document that is frozen where the one it was handed was', () => {
    const loose = withStageGaps(storeys(), { mid: 120 })
    expect(Object.isFrozen(laidOn(loose))).toBe(true)
    expect(Object.isFrozen(loose)).toBe(false)
    expect(Object.isFrozen(withStageGaps(freeze(storeys(), true), { mid: 120 }))).toBe(true)
  })
})

describe('the document as it is drawn', () => {
  it('is the very document where it carries no room, and so is what it handed back', () => {
    const doc = storeys()
    expect(asDrawn(doc)).toBe(doc)
    const drawn = asDrawn(withStageGaps(doc, { mid: 120 }))
    expect(asDrawn(drawn)).toBe(drawn)
  })

  it('is a copy with no key that holds every other property as the very value, in the same order', () => {
    const doc = withStageGaps(storeys(true), { mid: 120 })
    const drawn = asDrawn(doc)
    expect(drawn).not.toBe(doc)
    expect(symbolsOf(drawn)).toEqual([])
    expect(Object.keys(drawn)).toEqual(Object.keys(doc))
    const [one, other] = [doc, drawn] as unknown as Record<string, unknown>[]
    for (const key of Object.keys(doc)) expect(Object.is(one[key], other[key])).toBe(true)
  })

  it('is one frozen copy for a frozen document, however often it is asked, and a new one each time for one that can be written in place', () => {
    const frozen = freeze(withStageGaps(storeys(), { mid: 120 }), true)
    expect(asDrawn(frozen)).toBe(asDrawn(frozen))
    expect(Object.isFrozen(asDrawn(frozen))).toBe(true)
    const loose = withStageGaps(storeys(), { mid: 120 })
    expect(asDrawn(loose)).not.toBe(asDrawn(loose))
    expect(Object.isFrozen(asDrawn(loose))).toBe(false)
  })
})

describe('two documents that differ by the room under their layers alone', () => {
  it('are the same drawing: with room laid, changed and taken off, both ways round, and a document with itself', () => {
    const doc = freeze(storeys(), true)
    const raised = withStageGaps(doc, { mid: 120 })
    const higher = withStageGaps(raised, { mid: 300, top: 40 })
    const lowered = withStageGaps(higher, {})
    for (const [a, b] of [[doc, raised], [raised, higher], [higher, lowered], [doc, lowered], [doc, doc], [raised, raised]]) {
      expect(sameDrawing(a, b)).toBe(true)
      expect(sameDrawing(b, a)).toBe(true)
    }
  })

  it.each<[string, (draft: ArchDocument) => void]>([
    ['its name', (draft) => void (draft.name = 'Another')],
    ['a setting', (draft) => void (draft.settings.layerSpacing = 200)],
    ['one shape', (draft) => void (draft.nodes.a.label = 'Renamed')],
    ['the layers', (draft) => void draft.layers.reverse()],
  ])('are not the same drawing after an edit of %s, with room or without', (_what, edit) => {
    const doc = freeze(withStageGaps(storeys(), { mid: 120 }), true)
    const edited = produce(doc, edit)
    expect(sameDrawing(doc, edited)).toBe(false)
    expect(sameDrawing(edited, asDrawn(doc))).toBe(false)
  })

  it('are not the same drawing with one key more or one key less, and are with the same keys in another order', () => {
    const doc = storeys()
    const { name, ...rest } = doc
    expect(sameDrawing(doc, { ...doc, openDiagramId: undefined })).toBe(false)
    expect(sameDrawing(doc, rest as ArchDocument)).toBe(false)
    expect(sameDrawing({ ...rest, kept: 1 } as unknown as ArchDocument, doc)).toBe(false)
    expect(sameDrawing(doc, withStageGaps({ ...rest, name }, { mid: 120 }))).toBe(true)
  })

  it('are not the same drawing where one has a diagram open inside a shape, or equal content in other objects', () => {
    const doc = storeys()
    expect(sameDrawing(doc, storeys(true))).toBe(false)
    expect(sameDrawing(doc, { ...doc, nodes: { ...doc.nodes } })).toBe(false)
    expect(sameDrawing(doc, structuredClone(doc))).toBe(false)
  })
})

describe('two documents that say the same in every value', () => {
  const same = (a: unknown, b: unknown): boolean => sameInEveryValue(a as ArchDocument, b as ArchDocument)

  it('are the same where every number, word, list and object says the same, in a copy that shares no object', () => {
    const doc = freeze(storeys(true), true)
    expect(same(doc, structuredClone(doc))).toBe(true)
    expect(same(structuredClone(doc), doc)).toBe(true)
    expect(same({ at: 0, held: undefined, list: [1, 'two', null, { deep: [true] }] }, { at: -0, held: undefined, list: [1, 'two', null, { deep: [true] }] })).toBe(true)
  })

  it.each<[string, unknown, unknown]>([
    ['a number', { x: 1 }, { x: 1.001 }],
    ['a number in its last place', { x: 0.1 + 0.2 }, { x: 0.3 }],
    ['a word', { name: 'Shop' }, { name: 'shop' }],
    ['yes and no', { locked: true }, { locked: false }],
    ['a number and its word', { x: 1 }, { x: '1' }],
    ['a key that holds nothing and no key', { held: null }, {}],
    ['a key that holds no value and no key', { held: undefined }, {}],
    ['a key that holds no value and one that holds nothing', { held: undefined }, { held: null }],
    ['the order of a list', { list: [1, 2] }, { list: [2, 1] }],
    ['the length of a list', { list: [1, 2] }, { list: [1, 2, 3] }],
    ['the order of the keys', { a: 1, b: 2 }, { b: 2, a: 1 }],
    ['a list and an object', { part: [] }, { part: {} }],
    ['an object and nothing', { part: {} }, { part: null }],
    ['a value deep inside', { nodes: { a: { position: { x: 0, z: 0 } } } }, { nodes: { a: { position: { x: 0, z: 1 } } } }],
  ])('differ by %s, both ways round', (_what, a, b) => {
    expect(same(a, b)).toBe(false)
    expect(same(b, a)).toBe(false)
  })

  it('differ after any edit of a drawing, and say the same again once the edit is taken back', () => {
    const doc = freeze(storeys(), true)
    const edited = produce(doc, (draft) => void (draft.nodes.a.position.x += 0.001))
    const back = produce(edited, (draft) => void (draft.nodes.a.position.x = doc.nodes.a.position.x))
    expect(same(doc, edited)).toBe(false)
    expect(back).not.toBe(doc)
    expect(same(doc, back)).toBe(true)
  })

  it('do not read a part that is the very same object in both', () => {
    const unread = new Proxy({}, { ownKeys: () => { throw new Error('read') }, get: () => { throw new Error('read') }, getPrototypeOf: () => { throw new Error('read') } })
    const drawing = (x: number) => ({ name: 'Shop', layers: unread, nodes: { a: { position: { x, z: 0 }, style: unread }, b: unread }, edges: unread })
    expect(same(drawing(40), drawing(40))).toBe(true)
    expect(same(drawing(40), drawing(60))).toBe(false)
  })

  it('do not ask for the room under the layers', () => {
    const doc = freeze(storeys(), true)
    expect(same(doc, withStageGaps(doc, { mid: 120 }))).toBe(true)
    expect(same(withStageGaps(doc, { mid: 120 }), withStageGaps(doc, { top: 30 }))).toBe(true)
  })

  it('are never the same where the two written as text differ: a thousand pairs of drawings made from one seed', () => {
    let seed = 20261216
    /** A whole number from 0 up to, not with, `below`: the same row of numbers at every run. */
    const next = (below: number): number => {
      seed = (seed + 0x6d2b79f5) | 0
      let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
      return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * below)
    }
    /** Every object and list of a value, itself first. */
    const holders = (value: unknown, found: Array<Record<string, unknown>> = []): Array<Record<string, unknown>> => {
      if (typeof value !== 'object' || value === null) return found
      found.push(value as Record<string, unknown>)
      for (const part of Object.values(value)) holders(part, found)
      return found
    }
    const turns: Array<(holder: Record<string, unknown>, key: string) => void> = [
      () => {},
      (holder, key) => void (holder[key] = typeof holder[key] === 'number' ? holder[key] + 0.001 : `${String(holder[key])}.`),
      (holder, key) => void delete holder[key],
      (holder, key) => void (holder[key] = undefined),
      (holder, key) => void (holder[key] = null),
      (holder) => void (holder.added = undefined),
      (holder, key) => {
        const value = holder[key]
        delete holder[key]
        holder[key] = value
      },
      (holder, key) => void (holder[key] = holder[key] === 0 ? -0 : holder[key]),
      (holder, key) => void (holder[key] = structuredClone(holder[key])),
    ]
    const drawing = storeys(true)
    const [saidSame, saidOther] = [{ pairs: 0, writtenSame: 0 }, { pairs: 0, writtenSame: 0 }]
    for (let pair = 0; pair < 1000; pair++) {
      const [a, b] = [structuredClone(drawing), structuredClone(drawing)]
      const all = holders(b)
      const holder = all[next(all.length)]
      const keys = Object.keys(holder)
      if (keys.length > 0) turns[next(turns.length)](holder, keys[next(keys.length)])
      const said = same(a, b) ? saidSame : saidOther
      said.pairs++
      if (JSON.stringify(a) === JSON.stringify(b)) said.writtenSame++
    }
    // Every pair that it calls the same is written as the same text; it is stricter only where a key holds no value.
    expect(saidSame.writtenSame).toBe(saidSame.pairs)
    expect(saidSame.pairs).toBeGreaterThan(200)
    expect(saidOther.pairs).toBeGreaterThan(200)
    expect(saidOther.writtenSame).toBeLessThan(saidOther.pairs)
  })
})
