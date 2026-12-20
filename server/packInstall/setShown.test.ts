import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { drawableConcepts } from '../../src/art/grammar'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { SET_SHOWN_LIMITS } from '../../src/extend/packs/sampleFiles'
import { lookAt } from './look'
import type { LookedPack } from './look'
import { setShownOf } from './setShown'
import { hostilePictures, notAsWrittenOut } from './testing/hostilePictures'
import { lay, smallFile, SVG } from './testing/laid'
import type { Laid } from './testing/laid'

/**
 * What an answer of a look hands of the icon set of a pack, for the list to draw before an install: the form
 * that the check of a set wrote out, of a few pictures and the grammar, and nothing of a set that was left.
 */

const SLATE = fileURLToPath(new URL('../../builtin/slate/iconSet', import.meta.url))
const SET_SHOWN_MOST = SET_SHOWN_LIMITS.pictures
const GRAMMAR = JSON.stringify({ ink: '#1b2a4a', paper: '#ffffff' })
const picture = (concept: string): string => fs.readFileSync(path.join(SLATE, `${concept}.svg`), 'utf8')
/** Concepts that Slate draws by hand, in the order of the catalogue. */
const BY_HAND = drawableConcepts().flatMap(({ id }) => (fs.existsSync(path.join(SLATE, `${id}.svg`)) ? [id] : []))

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-set-shown-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** A look at one pack that says it brings pictures to place and an icon set of these files. */
function looked(set: { [name: string]: Laid }): LookedPack {
  made += 1
  const look = lookAt(lay(path.join(root, `at-${made}`, 'mine'), { [PACK_FILE]: smallFile('Mine', 'icons', 'iconSet'), icons: { 'crate.svg': SVG }, iconSet: set }))
  if ('refused' in look || look.packs.length !== 1) throw new Error('the folder is not one pack')
  return look.packs[0]
}

describe('what a look hands of the icon set of a pack before an install', () => {
  it('hands the grammar and each picture as the check of a set wrote it out, which is what an install writes, and not the bytes of a file', () => {
    const [first] = BY_HAND
    const pack = looked({ [`${first}.svg`]: `${picture(first)}\n\n`, 'grammar.json': GRAMMAR })
    const [shown] = setShownOf([pack], [{ does: 'install' }])

    expect(pack.card.iconSet).toBeDefined()
    expect(shown).toEqual({ grammar: pack.files.find(({ kind }) => kind === 'setGrammar')?.writes, pictures: [{ name: first, svg: pack.files.find(({ kind }) => kind === 'setPicture')?.writes }] })
    expect(shown?.grammar).not.toBe(GRAMMAR)
    expect(JSON.parse(shown?.grammar ?? '{}')).toMatchObject(JSON.parse(GRAMMAR))
    expect(notAsWrittenOut(shown?.pictures[0].svg ?? '')).toBeNull()
    expect(shown?.pictures[0].svg).not.toBe(`${picture(first)}\n\n`)
  })

  it(`hands the pictures of the first ${SET_SHOWN_MOST} concepts of the catalogue that the set draws by hand and no more, whatever the names of the files`, () => {
    const many = BY_HAND.slice(0, SET_SHOWN_MOST + 3)
    expect(many).toHaveLength(SET_SHOWN_MOST + 3)
    const pack = looked(Object.fromEntries([...many].reverse().map((concept) => [`${concept}.svg`, picture(concept)])))
    const [shown] = setShownOf([pack], [{ does: 'replace', replaces: 'mine' }])

    expect(shown?.grammar).toBeNull()
    expect(shown?.pictures.map(({ name }) => name)).toEqual(many.slice(0, SET_SHOWN_MOST))
  })

  /** A pack as a look hands one, made here: its card says a set, and its files are what the check would have written, of any size. */
  const madePack = (grammar: string | null, pictures: string[]) => {
    const { card } = looked({ 'grammar.json': GRAMMAR })
    const files = [...(grammar === null ? [] : [{ kind: 'setGrammar', name: 'grammar', writes: grammar }]), ...pictures.map((writes, at) => ({ kind: 'setPicture', name: BY_HAND[at], writes }))]
    return { card, files } as Parameters<typeof setShownOf>[0][number]
  }
  const INSTALL = { does: 'install' } as const
  const { pictureBytes, grammarBytes, answerBytes } = SET_SHOWN_LIMITS

  it('hands a set whose grammar and pictures are each at their bytes, and nothing of a set of which one is a byte past them: a set is handed whole or not at all', () => {
    const atBound = madePack('g'.repeat(grammarBytes), ['p'.repeat(pictureBytes), 'p'])
    expect(setShownOf([atBound, madePack('g'.repeat(grammarBytes + 1), ['p']), madePack('g', ['p', 'p'.repeat(pictureBytes + 1)]), madePack(null, ['p'])], [INSTALL, INSTALL, INSTALL, INSTALL]).map((shown) => shown && shown.pictures.length)).toEqual([2, null, null, 1])
  })

  it('lets the sets of one answer take so many bytes in it and no more, as JSON writes them: the first set that does not fit and every set after it are left out, a small one too', () => {
    const full = madePack('g'.repeat(grammarBytes), Array.from({ length: SET_SHOWN_MOST }, () => 'p'.repeat(pictureBytes)))
    const small = madePack(null, ['p'])
    const packs = [...Array.from({ length: 12 }, () => full), small]
    const shown = setShownOf(packs, packs.map(() => INSTALL))
    const taken = shown.flatMap((one) => (one ? [one.grammar ?? '', ...one.pictures.flatMap(({ name, svg }) => [name, svg])] : [])).reduce((sum, text) => sum + Buffer.byteLength(JSON.stringify(text)), 0)
    const handed = shown.filter((one) => one !== null).length

    expect(taken).toBeLessThanOrEqual(answerBytes)
    expect([handed > 0 && handed < 12, shown.slice(handed).every((one) => one === null)]).toEqual([true, true])
    expect(setShownOf([small], [INSTALL])).toEqual([{ grammar: null, pictures: [{ name: BY_HAND[0], svg: 'p' }] }])
  })

  it.each(['same', 'left-out'] as const)('hands nothing of a pack that an install would not write: %s', (does) => {
    const pack = looked({ 'grammar.json': GRAMMAR })
    expect(setShownOf([pack], [does === 'same' ? { does } : { does, why: 'x' }])).toEqual([null])
  })

  it('hands nothing of a pack that brings no set, and nothing of a set that the check left: no text of a picture that holds more than a drawing is in what is handed', () => {
    const [first, second] = BY_HAND
    const hostile = hostilePictures(picture(first)).filter((_, at) => at % 9 === 0)
    expect(hostile.length).toBeGreaterThan(20)
    for (const { how, svg } of hostile) {
      const pack = looked({ [`${first}.svg`]: svg, [`${second}.svg`]: picture(second), 'grammar.json': GRAMMAR })
      const shown = setShownOf([pack], [{ does: 'install' }])
      // A picture that the check takes after all is handed as the check wrote it out.
      const texts = shown[0] ? shown[0].pictures.map((one) => one.svg) : []
      expect([how, pack.card.iconSet === undefined ? shown : texts.map(notAsWrittenOut)]).toEqual([how, pack.card.iconSet === undefined ? [null] : texts.map(() => null)])
    }
    const none = { ...looked({ 'grammar.json': GRAMMAR }), files: [] }
    expect(setShownOf([{ card: { ...none.card, iconSet: undefined }, files: none.files }], [{ does: 'install' }])).toEqual([null])
  })
})
