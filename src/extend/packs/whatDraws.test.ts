import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cutTo } from '../../model/line'
import { sourcesOf } from '../../testing/imports'
import { boundedTo } from './sentence'
import { drawnWithin, shown, withoutEachThatDrawsNothing } from './whatDraws'

const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
const [NON_JOINER, JOINER, FILLER] = [sign(0x200c), sign(0x200d), sign(0x3164)]
const FAMILY = sign(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467)

describe('a line without the signs that draw nothing', () => {
  it('keeps each of the two joiners between two letters, and takes it out at an end, beside a blank and where three stand in a row', () => {
    for (const joiner of [NON_JOINER, JOINER]) {
      expect(drawnWithin(`a${joiner}b`, 40, boundedTo)).toBe(`a${joiner}b`)
      expect([`${joiner}ab`, `ab${joiner}`, `a ${joiner}b`, `a${joiner} b`, `a${joiner.repeat(3)}b`].map((line) => drawnWithin(line, 40, boundedTo))).toEqual(['ab', 'ab', 'a b', 'a b', 'ab'])
    }
  })

  it('keeps the joiner between the pictures of one emoji', () => {
    expect(drawnWithin(`Kin ${FAMILY}`, 40, boundedTo)).toBe(`Kin ${FAMILY}`)
  })

  it('is measured without them: 39 letters, five fillers and a letter are a line of 40 with no mark of a cut', () => {
    expect(drawnWithin(`${'n'.repeat(39)}${FILLER.repeat(5)}m`, 40, boundedTo)).toBe(`${'n'.repeat(39)}m`)
  })

  it('ends with the mark of a cut where it is longer, and with a whole picture before the mark where the cut fell inside a joined emoji', () => {
    expect(drawnWithin('s'.repeat(41), 40, boundedTo)).toBe(`${'s'.repeat(39)}…`)
    expect(drawnWithin(`${'s'.repeat(36)}${FAMILY}`, 40, boundedTo)).toBe(`${'s'.repeat(36)}${sign(0x1f468)}…`)
  })

  it('is cut with no mark where its caller cuts so, and keeps no joiner that the cut left at its end', () => {
    expect(drawnWithin(`${'n'.repeat(39)}${JOINER}mm`, 40, cutTo)).toBe('n'.repeat(39))
  })

  it('is none where nothing of a text shows, and the text itself where a letter of it does', () => {
    expect([`${FILLER} ${JOINER}`, '', `${FILLER}a`].map(shown)).toEqual(['', '', `${FILLER}a`])
  })

  it('is held against another without the joiners that stay in it', () => {
    expect(withoutEachThatDrawsNothing(`a${NON_JOINER}b${JOINER}c ${FAMILY}`)).toBe(`abc ${sign(0x1f468, 0x1f469, 0x1f467)}`)
  })
})

describe('the list of the signs that draw nothing', () => {
  it('is written in one file of those that read and show a pack', () => {
    const named = [...sourcesOf('src/extend/packs'), ...sourcesOf('src/ui/myShapes'), ...sourcesOf('src/ui/packs'), ...sourcesOf('src/packs')].filter((file) => readFileSync(file, 'utf8').includes('Default_Ignorable_Code_Point'))
    expect(named).toEqual(['src/extend/packs/whatDraws.ts'])
  })
})
