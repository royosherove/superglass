import { describe, expect, it, vi } from 'vitest'
import type { ImportSample } from '../import/format'
import { faultsOfLists } from '../import/testing/rows'
import { becomes, isOwnWord } from './plan'
import { isCad, isOtherProgram, LISTS, OWN_ENDINGS, tell, TELL_BYTES, toldByName } from './tell'
import type { OtherProgramForm, Told } from './tell'

const bytes = (...parts: Array<string | number[]>): Uint8Array =>
  Uint8Array.from(parts.flatMap((part) => (typeof part === 'string' ? Array.from(part, (letter) => letter.charCodeAt(0)) : part)))
const nought = (count: number): number[] => new Array<number>(count).fill(0)

/** The seven endings, each with the word of its form. */
const ENDINGS: ReadonlyArray<readonly [ending: string, form: OtherProgramForm]> = [
  ['.fbx', 'fbx'],
  ['.dae', 'collada'],
  ['.usd', 'usd'],
  ['.usda', 'usd'],
  ['.usdc', 'usd'],
  ['.usdz', 'usd'],
  ['.blend', 'blender'],
]
const FORMS = [...new Set(ENDINGS.map(([, form]) => form))]

/** A made file as the teller is handed it: its first bytes and its whole size. */
interface Made {
  head: Uint8Array
  size: number
}
const whole = (head: Uint8Array): Made => ({ head, size: head.length })
const toldOf = ({ head, size }: Made, name: string): Told => tell(head, size, name)

/** Bytes that say nothing: a few letters of no format. */
const QUIET = whole(bytes('crate of nothing\n'))

/** The first bytes of a file of each program, made here in a few bytes, with the endings that such a file bears. */
const HEADS: ReadonlyArray<{ what: string; made: Made; endings: readonly string[] }> = [
  { what: 'a binary FBX', made: whole(bytes('Kaydara FBX Binary  ', [0, 0x1a, 0], [0xe8, 0x1c, 0, 0], nought(13))), endings: ['.fbx'] },
  { what: 'an FBX in text', made: whole(bytes('; FBX 7.4.0 project file\nFBXHeaderExtension:  {\n\tFBXVersion: 7400\n}\n')), endings: ['.fbx'] },
  { what: 'a Collada text', made: whole(bytes('<?xml version="1.0" encoding="utf-8"?>\n<COLLADA version="1.4.1"><asset/></COLLADA>\n')), endings: ['.dae'] },
  { what: 'a USD text', made: whole(bytes('#usda 1.0\n(\n    upAxis = "Y"\n)\ndef Xform "Crate"\n{\n}\n')), endings: ['.usd', '.usda'] },
  { what: 'a packed USD', made: whole(bytes('PXR-USDC', [0, 8, 0, 0, 0, 0, 0, 0], [88, 0, 0, 0, 0, 0, 0, 0])), endings: ['.usd', '.usdc'] },
  { what: 'a zip of a USD', made: whole(bytes('PK\x03\x04', nought(22), [10, 0, 0, 0], 'crate.usdc', nought(8))), endings: ['.usdz'] },
  { what: 'a Blender file', made: whole(bytes('BLENDER-v293REND', nought(16))), endings: ['.blend'] },
  { what: 'a Blender file packed by gzip', made: whole(bytes([0x1f, 0x8b, 8, 0], nought(6), [0x73, 0xf2, 0x71, 0xf5])), endings: ['.blend'] },
  { what: 'a Blender file packed by zstd', made: whole(bytes([0x28, 0xb5, 0x2f, 0xfd, 0x24, 0x10], nought(6))), endings: ['.blend'] },
]

/** The sample of every format of the list, found by its folder, as the teller is handed it. */
const SAMPLES = Object.values(import.meta.glob<{ sample: ImportSample }>('../import/*/testing/sample.ts', { eager: true })).map(
  ({ sample }) => [`a sample named ${sample.name}`, { head: sample.bytes.subarray(0, TELL_BYTES), size: sample.bytes.length }] as const,
)
/** The samples that their bytes tell, and the ones that only the ending of a format's name tells. */
const [SAMPLES_BY_BYTES, SAMPLES_BY_NAME] = [false, true].map((byName) => SAMPLES.filter(([, made]) => (toldOf(made, 'crate') === 'unknown') === byName))

const binaryStl: Made = { head: bytes(nought(80), [2, 0, 0, 0]), size: 84 + 50 * 2 }

/** Honest files that their bytes tell today, one of each kind. */
const TOLD_BY_BYTES: ReadonlyArray<readonly [what: string, made: Made]> = [
  ['a drawing', whole(bytes('{"format":"superglass","version":7,"nodes":{}}'))],
  ['a file of parts', whole(bytes('{\n  "superglass": "shape/1",\n  "name": "Crate",\n  "parts": []}'))],
  ['an SVG', whole(bytes('<svg viewBox="0 0 1 1"/>'))],
  ['a picture', whole(bytes('\x89PNG\r\n\x1a\n', [0, 0, 0, 13]))],
  ['a binary STL', binaryStl],
  ['a text STL', whole(bytes('solid crate\n facet normal 0 0 1\n'))],
  ['an OBJ', whole(bytes('o crate\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'))],
  ['a GLB', whole(bytes('glTF', [2, 0, 0, 0], [20, 0, 0, 0]))],
  ['a glTF', whole(bytes('{"asset":{"version":"2.0"},"scenes":[]}'))],
  ['a PLY', whole(bytes('ply\nformat ascii 1.0\n'))],
  ['a 3MF', whole(bytes('PK\x03\x04', nought(26), '3D/3dmodel.model'))],
  ['an AMF', whole(bytes('<?xml version="1.0"?>\n<amf unit="millimeter">'))],
  ['a STEP file', whole(bytes('ISO-10303-21;\nHEADER;\n'))],
  ['an empty file', { head: new Uint8Array(0), size: 0 }],
  ...SAMPLES_BY_BYTES,
]

describe('a file of another 3D program, told by the ending of its name', () => {
  it('gives each of the seven endings its word, in small and in capital letters, by the name alone and over bytes that say nothing', () => {
    for (const [ending, form] of ENDINGS) {
      for (const name of [`crate${ending}`, `CRATE${ending.toUpperCase()}`]) expect([name, toldByName(name), toldOf(QUIET, name)]).toEqual([name, form, form])
    }
    expect(toldOf(QUIET, 'crate')).toBe('unknown')
  })

  it('tells a file as each of the four programs begins it by the ending that it bears: no first byte of them is asked', () => {
    const told = HEADS.flatMap(({ what, made, endings }) => endings.map((ending) => [what, ending, toldOf(made, `crate${ending}`)]))
    expect(told).toEqual(HEADS.flatMap(({ what, endings }) => endings.map((ending) => [what, ending, ENDINGS.find(([known]) => known === ending)?.[1]])))
    expect(HEADS.map(({ made }) => toldOf(made, 'crate'))).toEqual(HEADS.map(() => 'unknown'))
  })

  it('tells nothing of a name that only looks like one, and asks no pattern of a name', () => {
    const long = `${'crate.blend '.repeat(2000)}`.slice(0, 10_000).concat('.txt')
    const names = ['fbx', 'blend', 'crate.fbx.txt', 'crate.blend1', 'crate.usdx', 'crate.dae~', 'crate.usd ', long]
    const asked = [vi.spyOn(RegExp.prototype, 'test'), vi.spyOn(RegExp.prototype, 'exec')]
    const told = [...names, 'CRATE.USDZ'].map(toldByName)
    const patterns = asked.map((spy) => spy.mock.calls.length)
    asked.forEach((spy) => spy.mockRestore())
    expect(long).toHaveLength(10_004)
    expect(told).toEqual([...names.map(() => 'unknown'), 'usd'])
    expect(patterns).toEqual([0, 0])
  })

  it('keeps the four words and the seven endings the teller’s own: no row of the lists of the app takes one', () => {
    expect(faultsOfLists(LISTS)).toEqual([])
    expect(FORMS.map((form) => [isOwnWord(form), isOtherProgram(form), isCad(form), becomes(form)])).toEqual(FORMS.map(() => [true, true, false, 'other']))
    expect(ENDINGS.filter(([ending]) => !OWN_ENDINGS.includes(ending))).toEqual([])
    expect([isOtherProgram(undefined), isOtherProgram('unknown'), isOtherProgram('step'), isOtherProgram('glb')]).toEqual([false, false, false, false])
  })
})

describe('a file that its bytes tell stays what it is under each of the seven endings', () => {
  it('tells every kind what it is told under a name with no ending', () => {
    const turned = TOLD_BY_BYTES.flatMap(([what, made]) => ENDINGS.filter(([ending]) => toldOf(made, `crate${ending}`) !== toldOf(made, 'crate')).map(([ending]) => `${what} under ${ending}`))
    expect(turned).toEqual([])
    expect(TOLD_BY_BYTES.filter(([, made]) => toldOf(made, 'crate') === 'unknown').map(([what]) => what)).toEqual([])
    expect(SAMPLES_BY_BYTES.length).toBeGreaterThan(SAMPLES_BY_NAME.length)
  })

  it('tells a text that no byte tells by the ending that it bears, a sample of a format that only its name tells among them', () => {
    for (const [, made] of SAMPLES_BY_NAME) expect(ENDINGS.map(([ending]) => toldOf(made, `crate${ending}`))).toEqual(ENDINGS.map(([, form]) => form))
  })

  it('never tells a recorded run or a trace as one of the four, whatever its name ends in', () => {
    const records = ['{"format":"superglass-run","source":"recorded","items":[]}', '{"resourceSpans": [{"scopeSpans": []}]}'].map((text) => whole(bytes(text)))
    for (const record of records) {
      expect(ENDINGS.map(([ending]) => toldOf(record, `day${ending}`))).toEqual(ENDINGS.map(() => 'unknown'))
      expect(toldOf(record, 'day')).toBe('unknown')
    }
  })
})
