import { describe, expect, it, vi } from 'vitest'
import { formatRow } from '../import/testing/rows'
import { NAME } from '../name.mjs'
import { heldHint } from './held'
import { EXPORT_INSTEAD } from './words'

const APP = NAME.display

/** The types that a system gives a file of another 3D program, each with the word of its form. */
const TYPES: ReadonlyArray<readonly [type: string, word: string]> = [
  ['model/vnd.collada+xml', 'Collada'],
  ['model/vnd.usda', 'USD'],
  ['model/vnd.usdz+zip', 'USD'],
  ['application/x-blender', 'Blender'],
]
const [COLLADA, USDA, USDZ, BLENDER] = TYPES.map(([type]) => type)

const one = (word: string): string => `Drop to add it as a file. ${APP} does not read ${word} files: export an STL, an OBJ or a GLB instead.`
const SEVERAL = `Drop to add these as files. ${APP} does not read them: export an STL, an OBJ or a GLB instead.`
const SETS = [[USDA, USDZ], [USDA, USDA], [COLLADA, BLENDER], [BLENDER, COLLADA, USDA], [USDZ, USDA, USDZ], [COLLADA, USDA, USDZ, BLENDER]]

const MODEL = 'Drop to add this 3D model'
const MODELS = 'Drop to add these 3D models'
const CAD = `Drop to add this CAD file as a file. ${APP} does not draw CAD files (STEP, IGES) yet`
const CADS = `Drop to add these CAD files as files. ${APP} does not draw CAD files (STEP, IGES) yet`
const FILE = 'Drop to add this file as a shape that holds it'
const FILES = 'Drop to add these files as shapes that hold them'
const ADD = 'Drop to add as shapes (pictures, SVG drawings, 3D models, shapes written as parts; any other file as a file)'
const UNTYPED = 'Drop to add this 3D model or file, or to open a diagram'
const UNTYPEDS = 'Drop to add these 3D models or files, or to open a diagram'

/** The longest hint over the stage has so many letters: a new one has no more. */
const MOST_LETTERS = 109

describe('the hint while a file of another 3D program is held whose system gave it its type', () => {
  it.each(TYPES)('says of the type %s alone that it is added as a file, that its form (%s) is not read, and what to export instead', (type, word) => {
    expect(heldHint([type])).toBe(one(word))
  })

  it('says of several of them, of one form and of several, one sentence that names no form', () => {
    expect(SETS.map((types) => heldHint(types))).toEqual(SETS.map(() => SEVERAL))
  })

  it('says three things in their order, names every form to export, and has no more letters than the longest hint of the stage', () => {
    const hints = [...TYPES.map(([type]) => heldHint([type])), ...SETS.map((types) => heldHint(types))]
    for (const hint of hints) {
      const places = [/ as (a file|files)\. /, / does not read /, /: export /].map((thing) => hint.search(thing))
      expect(places.every((place, index) => place > (places[index - 1] ?? 0))).toBe(true)
      expect(EXPORT_INSTEAD.filter((form) => !hint.includes(form))).toEqual([])
      expect(hint.length).toBeLessThanOrEqual(MOST_LETTERS)
    }
    expect(TYPES.map(([type]) => heldHint([type]).length - APP.length)).toEqual([95, 91, 91, 95])
    expect(SEVERAL.length - APP.length).toBe(88)
  })

  it('says of one beside a file of another kind what a CAD file beside one says: files, a diagram that may open, or all that may be drawn', () => {
    const graphs = [formatRow('graph', { heldAs: (type) => type === 'text/vnd.graph' })]
    for (const [type] of TYPES) {
      for (const beside of ['model/stl', 'model/step', 'application/pdf']) {
        expect([heldHint([type, beside]), heldHint([beside, type])]).toEqual([FILES, FILES])
      }
      for (const beside of ['image/png', '']) expect([heldHint([type, beside]), heldHint([beside, type])]).toEqual([ADD, ADD])
      expect(heldHint([type, 'text/vnd.graph'], false, graphs)).toBe('Drop to open a diagram, or to add any other files as files')
      expect(heldHint([type], false, graphs)).toBe(heldHint([type]))
    }
  })

  it('says in the AI factory interface what it says in Basic', () => {
    for (const types of [...TYPES.map(([type]) => [type]), ...SETS, [COLLADA, 'model/stl'], [BLENDER, 'image/png'], [USDA, '']]) {
      expect(heldHint(types, true)).toBe(heldHint(types))
    }
  })

  it('promises nothing', () => {
    const promised = [...TYPES.map(([type]) => [type]), ...SETS].map((types) => heldHint(types)).filter((hint) => /next version|\byet\b|\bsoon\b|\blater\b/.test(hint))
    expect(promised).toEqual([])
  })
})

describe('a type that is nearly one of the four', () => {
  const long = (type: string): string => `${type}${'x'.repeat(10_000)}`

  it.each([
    ['with its ending left off', ['model/vnd.usdz', 'model/vnd.usd', 'model/vnd.collada'], MODEL],
    ['with a letter behind it', ['application/x-blenders'], FILE],
    ['in capitals', TYPES.map(([type]) => type.toUpperCase()), FILE],
    ['with a blank behind it', [`${COLLADA} `, `${USDA} `, `${USDZ} `], MODEL],
    ['with a blank behind it', [`${BLENDER} `], FILE],
    ['with a parameter behind it', [`${COLLADA}; charset=utf-8`, `${USDA}; charset=utf-8`, `${USDZ};q=1`], MODEL],
    ['with a parameter behind it', [`${BLENDER}; version=4`], FILE],
    ['with 10,000 letters behind it', [COLLADA, USDA, USDZ].map(long), MODEL],
    ['with 10,000 letters behind it', [long(BLENDER)], FILE],
    ['that is the name of a member of every object', ['__proto__', 'constructor', 'toString', 'hasOwnProperty'], FILE],
  ])('%s says what any type of its beginning says', (_how, types, said) => {
    expect(types.map((type) => heldHint([type]))).toEqual(types.map(() => said))
  })

  it('asks no pattern of 200 held types of 10,000 letters each', () => {
    const types = Array.from({ length: 200 }, (_, index) => long(TYPES[index % TYPES.length][0]))
    const asked = [vi.spyOn(RegExp.prototype, 'test'), vi.spyOn(RegExp.prototype, 'exec')]
    const hint = heldHint(types)
    const patterns = asked.map((spy) => spy.mock.calls.length)
    asked.forEach((spy) => spy.mockRestore())
    expect([hint, patterns]).toEqual([FILES, [0, 0]])
  })
})

describe('the hint of every other held file', () => {
  /** What a held file of each type is said to be: its sentence alone, and the kind that says what it is beside another. */
  const KINDS = {
    model: [MODEL, ['model/stl', 'model/3mf', 'model/gltf-binary', 'model/gltf+json', 'model/obj', 'application/vnd.ms-pki.stl', 'application/x-tgif', 'application/vnd.ms-3mfdocument', 'model/vrml', 'model/x3d+xml', 'model/mtl']],
    cad: [CAD, ['model/step', 'model/step+zip', 'model/iges', 'application/step', 'application/iges']],
    file: [FILE, ['application/pdf', 'application/zip', 'text/xml', 'application/xml', 'application/octet-stream']],
    drawn: [ADD, ['application/json', 'image/png']],
    untyped: [UNTYPED, ['']],
  } as const
  type Kind = keyof typeof KINDS
  const ALL = (Object.keys(KINDS) as Kind[]).flatMap((kind) => KINDS[kind][1].map((type) => [type, kind] as const))

  /** What two held files say together, by their kinds. */
  function together(a: Kind, b: Kind): string {
    if (a === 'drawn' || b === 'drawn') return ADD
    if (a !== b) return a === 'untyped' || b === 'untyped' ? ADD : FILES
    return { model: MODELS, cad: CADS, file: FILES, untyped: UNTYPEDS }[a]
  }

  it('stays to the letter for each type alone', () => {
    expect(ALL.map(([type]) => heldHint([type]))).toEqual(ALL.map(([, kind]) => KINDS[kind][0]))
  })

  it('stays to the letter for each two of them, in either order', () => {
    const pairs = ALL.flatMap((a) => ALL.map((b) => [a, b] as const))
    expect(pairs).toHaveLength(24 * 24)
    expect(pairs.map(([[a], [b]]) => heldHint([a, b]))).toEqual(pairs.map(([[, a], [, b]]) => together(a, b)))
  })
})
