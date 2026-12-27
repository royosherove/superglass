import { describe, expect, it } from 'vitest'
import { markWritten } from '../../model/formatMarks'
import { FOLDER_KINDS, PACK_FILE, PACK_LIMITS, readManifest, saidBesideContract, SERVED_KINDS } from './manifest'
import type { PackKind } from './manifest'

/**
 * Under the key "extensions" a pack says the contract that its extension files were written for, and this app
 * reads nothing else there. A pack that says more is taken as before and is told so in one sentence of fixed
 * words: the first such key as a stranger's text is shown, the others by their count.
 */

/** The text of a small file whose word under "extensions" is this JSON text, beside a kind that is said as ever. */
const smallFile = (word: string, beside = '"shapes":{"contract":1}'): string => `{"format":${JSON.stringify(markWritten('pack'))},"version":1,"name":"Weaving","brings":{${beside},"extensions":${word}}}`

/** What the reader takes of such a file and what it says was left. */
function read(word: string, kinds: readonly PackKind[] = FOLDER_KINDS, beside?: string): { brings: readonly PackKind[]; left: string[] } {
  const made = readManifest(smallFile(word, beside), kinds, PACK_FILE)
  if (!made.ok) throw new Error(made.faults.join(' '))
  return { brings: made.said.brings, left: made.said.left }
}

const SAYS = (first: string, others = ''): string => `Beside "contract", "brings.extensions" says ${first}${others}: this app reads the contract alone there, and the rest was left.`
const isTheSentence = (sentence: string): boolean => sentence.startsWith('Beside "contract"')

describe('a pack that says a key beside the contract under "extensions"', () => {
  it('one key: the pack is taken as before, and one sentence names the key', () => {
    expect(read('{"contract":1,"files":["x-threads"]}')).toEqual({ brings: ['shapes', 'extensions'], left: [SAYS('"files"')] })
  })

  it('three keys: the first is named and the others are counted', () => {
    expect(read('{"order":2,"contract":1,"files":[],"run":"zq"}').left).toEqual([SAYS('"order"', ' and 2 other keys')])
    expect(read('{"contract":1,"files":[],"run":"zq"}').left).toEqual([SAYS('"files"', ' and 1 other key')])
  })

  it('2,000 keys in a small file within its bytes: one sentence, with room in a row of the app', () => {
    const word = `{"contract":1,${Array.from({ length: 2_000 }, (_, at) => `"${at.toString(36)}":0`).join(',')}}`
    expect(smallFile(word).length).toBeLessThanOrEqual(PACK_LIMITS.manifestBytes)
    const { brings, left } = read(word)
    expect(brings).toContain('extensions')
    expect(left).toEqual([SAYS('"0"', ' and 1,999 other keys')])
    expect(left[0].length).toBeLessThan(200)
  })

  it('walks the keys once and reads nothing under a key', () => {
    let walks = 0
    let reads = 0
    const word = new Proxy<Record<string, unknown>>(
      { contract: 1, files: ['zq'], run: 'zq', order: 2 },
      {
        ownKeys: (target) => ((walks += 1), Reflect.ownKeys(target)),
        get: (target, key) => ((reads += 1), Reflect.get(target, key)),
      },
    )
    expect(saidBesideContract(word)).toEqual({ first: 'files', others: 2 })
    expect({ walks, reads }).toEqual({ walks: 1, reads: 0 })
    expect(saidBesideContract({ contract: 1 })).toBeNull()
  })

  it.each(['__proto__', 'constructor', 'hasOwnProperty'])('the key %s is named as any other, and nothing of it is kept', (key) => {
    const { brings, left } = read(`{"contract":1,"${key}":{"zq":1}}`)
    expect(brings).toContain('extensions')
    expect(left).toEqual([SAYS(`"${key}"`)])
    expect(({} as Record<string, unknown>).zq).toBeUndefined()
  })

  it('a key of 300 letters is cut, and the sentence keeps its room with the largest count', () => {
    const long = 'n'.repeat(300)
    // Keys that are no whole number: an object hands those first, whatever the file's order.
    const word = `{"contract":1,"${long}":0,${Array.from({ length: 1_999 }, (_, at) => `"k${at.toString(36)}":0`).join(',')}}`
    expect(smallFile(word).length).toBeLessThanOrEqual(PACK_LIMITS.manifestBytes)
    const [sentence] = read(word).left
    expect(sentence).toBe(SAYS(`"${'n'.repeat(40)}${String.fromCharCode(8230)}"`, ' and 1,999 other keys'))
    expect(sentence.length).toBeLessThan(200)
  })

  it.each([10, 27, 8238])('a key with the character %i: the sentence holds no such character', (code) => {
    const key = `zq${String.fromCharCode(code)}zq`
    const [sentence] = read(`{"contract":1,${JSON.stringify(key)}:0}`).left
    expect(sentence).toBe(SAYS('"zq zq"'))
    expect([...sentence].every((letter) => letter.charCodeAt(0) >= 32 && letter.charCodeAt(0) !== code)).toBe(true)
  })

  it.each(['[1]', '"contract 1"', 'null'])('a word %s under "extensions" is left as before, as a kind that this app does not know', (word) => {
    const { brings, left } = read(word)
    expect(brings).toEqual(['shapes'])
    expect(left).toHaveLength(1)
    expect(left.some(isTheSentence)).toBe(false)
  })

  it('the road that does not take the kind says no such sentence', () => {
    const { brings, left } = read('{"contract":1,"files":[]}', SERVED_KINDS)
    expect(brings).toEqual(['shapes'])
    expect(left.some(isTheSentence)).toBe(false)
  })

  it('the pictures, the shapes and an icon set say what they said', () => {
    expect(read('{"contract":1}', FOLDER_KINDS, '"shapes":{"contract":1,"files":[]},"icons":{"contract":1,"run":"zq"}').left).toEqual([])
    const ofSet = read('{"contract":1}', FOLDER_KINDS, '"iconSet":{"contract":1,"order":3,"files":[]}').left
    expect(ofSet).toHaveLength(1)
    expect(ofSet.some(isTheSentence)).toBe(false)
  })
})
