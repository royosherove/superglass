import { afterEach, describe, expect, it, vi } from 'vitest'
import { IMPORT_LIMITS } from '../limits'
import { boundedJson } from './json'
import type { JsonCut } from './json'

const QUOTE = String.fromCharCode(0x22)
const BACKSLASH = String.fromCharCode(0x5c)

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)

const read = (text: string, cuts: readonly JsonCut[] = []): unknown => boundedJson(bytesOf(text), cuts)

/** `count` lists open in one another, and closed. */
const nest = (count: number): string => '['.repeat(count) + ']'.repeat(count)

/** A list of `count` empty lists: `count` and one brackets. */
const row = (count: number): string => `[${Array.from({ length: count }, () => '[]').join(',')}]`

const TOP_FILES: JsonCut[] = [{ key: 'files', depth: 1 }]
const MANY_POINTS: JsonCut[] = [{ key: 'points', over: 64 }]

/** Whether the language's own parser was asked. */
const parse = (): ReturnType<typeof vi.spyOn> => vi.spyOn(JSON, 'parse')

afterEach(() => {
  vi.restoreAllMocks()
})

describe('a JSON that is read within its bounds', () => {
  it('reads a value as the language reads it', () => {
    expect(read('{"type":"drawing","elements":[{"x":1.5,"ok":true,"none":null}]}')).toEqual({ value: { type: 'drawing', elements: [{ x: 1.5, ok: true, none: null }] } })
  })

  it('steps over a byte order mark of UTF-8', () => {
    expect(boundedJson(new Uint8Array([0xef, 0xbb, 0xbf, ...bytesOf('[1]')]), [])).toEqual({ value: [1] })
  })

  it('reads brackets 64 deep, and refuses 65 before the parser is asked', () => {
    expect(read(nest(IMPORT_LIMITS.depth))).toHaveProperty('value')
    const asked = parse()
    expect(read(nest(IMPORT_LIMITS.depth + 1))).toEqual({ refused: { kind: 'tooDeep' } })
    expect(asked).not.toHaveBeenCalled()
  })

  it('reads 524,288 brackets, and refuses 524,289 before the parser is asked', () => {
    expect(read(row(IMPORT_LIMITS.jsonBrackets - 1))).toHaveProperty('value')
    const asked = parse()
    expect(read(row(IMPORT_LIMITS.jsonBrackets))).toEqual({ refused: { kind: 'tooManyValues' } })
    expect(asked).not.toHaveBeenCalled()
  })

  it('steps over a string of escaped quotes and backslashes that holds brackets', () => {
    const escaped = `${BACKSLASH}${QUOTE}[[{${BACKSLASH}${BACKSLASH}`
    expect(read(`{"a":"${escaped}","b":[1]}`)).toEqual({ value: { a: `${QUOTE}[[{${BACKSLASH}`, b: [1] } })
  })

  it('refuses a list, an object or a string that never closes as damaged, before the parser is asked', () => {
    const asked = parse()
    for (const open of ['{"a":[1,2', '[{"a":1}', '{"a":"never', '{"files":[[1],', `{"a":"x${BACKSLASH}`]) {
      expect(boundedJson(bytesOf(open), TOP_FILES)).toEqual({ refused: { kind: 'damaged' } })
    }
    expect(asked).not.toHaveBeenCalled()
  })

  it('refuses a bracket that closes what was not opened as damaged', () => {
    expect(read('[1]]')).toEqual({ refused: { kind: 'damaged' } })
  })

  it('refuses what is no JSON as damaged', () => {
    for (const text of ['', 'hello', '{"a":}', '{"a" 1}']) expect(read(text)).toEqual({ refused: { kind: 'damaged' } })
  })

  it('refuses bytes that are no UTF-8 as no text', () => {
    expect(boundedJson(new Uint8Array([...bytesOf('{"a":"'), 0xff, ...bytesOf('"}')]), [])).toEqual({ refused: { kind: 'notText' } })
  })

  it('reads 8 MB, and refuses 8 MB and a byte before the parser is asked', () => {
    const filled = (length: number): string => `{"a":"${'x'.repeat(length - 8)}"}`
    expect(read(filled(IMPORT_LIMITS.jsonParsedBytes))).toHaveProperty('value')
    const asked = parse()
    expect(read(filled(IMPORT_LIMITS.jsonParsedBytes + 1))).toEqual({ refused: { kind: 'tooLarge' } })
    expect(asked).not.toHaveBeenCalled()
  })

  it('refuses a file of cut values alone as too large once what it keeps of them passes the bound, and walks no cut after that', () => {
    // 1,500,000 cuts keep 12 bytes each: the bound of 8 MB is passed after about 700,000 of them.
    const cuts = 1_500_000
    const json = bytesOf(`{${`${QUOTE}files${QUOTE}:{},`.repeat(cuts - 1)}${QUOTE}files${QUOTE}:{}}`)
    const whole = Uint8Array.prototype.subarray
    let kept = 0
    Uint8Array.prototype.subarray = function counted(this: Uint8Array, ...at: [number?, number?]) {
      kept += 1
      return whole.apply(this, at)
    } as typeof whole
    try {
      expect(boundedJson(json, TOP_FILES)).toEqual({ refused: { kind: 'tooLarge' } })
    } finally {
      Uint8Array.prototype.subarray = whole
    }
    expect(kept).toBeLessThan(cuts / 2 + 1)
    expect(kept).toBeGreaterThan(IMPORT_LIMITS.jsonParsedBytes / 16)
  })
})

describe('a value that is cut out of a JSON', () => {
  it('reads the value of a cut key as null and the rest as written', () => {
    expect(read('{"files":{"a":{"dataURL":"x"}},"elements":[1]}', TOP_FILES)).toEqual({ value: { files: null, elements: [1] } })
  })

  it('cuts a list as it cuts an object, with blanks and line breaks round the colon', () => {
    expect(read('{ "files" \n:\t [1,[2]] , "a":1}', TOP_FILES)).toEqual({ value: { files: null, a: 1 } })
  })

  it('counts no bracket and no depth of a cut value', () => {
    expect(read(`{"files":${row(IMPORT_LIMITS.jsonBrackets)},"a":${nest(IMPORT_LIMITS.depth - 1)}}`, TOP_FILES)).toEqual({ value: { files: null, a: JSON.parse(nest(IMPORT_LIMITS.depth - 1)) } })
    expect(read(`{"files":${nest(IMPORT_LIMITS.depth + 1)}}`, TOP_FILES)).toEqual({ value: { files: null } })
  })

  it('counts no byte of a cut value', () => {
    const large = `{"files":{"a":"${'x'.repeat(IMPORT_LIMITS.jsonParsedBytes)}"},"a":1}`
    expect(read(large, TOP_FILES)).toEqual({ value: { files: null, a: 1 } })
  })

  it('does not cut a key that stands deeper than its depth', () => {
    expect(read('{"a":{"files":[1]}}', TOP_FILES)).toEqual({ value: { a: { files: [1] } } })
  })

  it('cuts a key with no depth wherever it stands', () => {
    expect(read('{"a":[{"files":[1]}],"files":{}}', [{ key: 'files' }])).toEqual({ value: { a: [{ files: null }], files: null } })
  })

  it('does not cut the letters of a key inside a string', () => {
    const inside = `${BACKSLASH}${QUOTE}files${BACKSLASH}${QUOTE}:[1]`
    expect(read(`{"note":"${inside}","text":"files"}`, TOP_FILES)).toEqual({ value: { note: `${QUOTE}files${QUOTE}:[1]`, text: 'files' } })
  })

  it('leaves a value that is neither a list nor an object as written', () => {
    expect(read('{"files":"none","points":7}', [...TOP_FILES, ...MANY_POINTS])).toEqual({ value: { files: 'none', points: 7 } })
  })

  it('cuts a value that holds more lists than its bound, and keeps one that holds as many', () => {
    const points = (count: number): string => `{"points":${row(count)}}`
    expect(read(points(64), MANY_POINTS)).toEqual({ value: { points: Array.from({ length: 64 }, () => []) } })
    expect(read(points(65), MANY_POINTS)).toEqual({ value: { points: null } })
  })

  it('counts the brackets and the depth of a value that was weighed and kept', () => {
    const asked = parse()
    expect(read(`{"points":${nest(IMPORT_LIMITS.depth)}}`, [{ key: 'points', over: IMPORT_LIMITS.depth }])).toEqual({ refused: { kind: 'tooDeep' } })
    const kept = `{"a":${row(IMPORT_LIMITS.jsonBrackets - 4)},"points":[[],[]]}`
    expect(read(kept, MANY_POINTS)).toEqual({ refused: { kind: 'tooManyValues' } })
    expect(asked).not.toHaveBeenCalled()
  })
})
