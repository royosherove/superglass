import { freeze, produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { loadSample, SAMPLES } from '../samples'
import { createLayer } from './defaults'
import { subDiagramsOf } from './diagrams'
import { layerHeights } from './layerRoom'
import { layerElevation } from './layers'
import { asDrawn, GAP_MAX, sameDrawing, STAGE_GAPS, stageGapsOf, withStageGaps } from './stageGaps'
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
