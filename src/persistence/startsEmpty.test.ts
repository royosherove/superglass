import { describe, expect, it } from 'vitest'
import { startsEmpty } from './startsEmpty'

/*
 * Which page starts on an empty drawing: the simple UI is this browser's own, no drawing came back, and the
 * address is plain. Every other page starts on the first-run example, as it always did.
 */

const starts = (simpleIsOwn: boolean, nothingCameBack: boolean, address = ''): boolean =>
  startsEmpty({ simpleIsOwn, nothingCameBack, address: new URLSearchParams(address) })

/** A page where the first two facts hold: what its address alone makes of it. */
const withAddress = (address: string): boolean => starts(true, true, address)

describe('which page starts on an empty drawing, by what the browser keeps and what the address says', () => {
  it.each([
    ['a browser that keeps nothing (a new install), a plain address', true, true, '', true],
    ['the same loaded again untouched: the first run kept `lean` and no drawing', true, true, '', true],
    ['a browser that keeps `lean` and no drawing, a plain address', true, true, '', true],
    ['a browser that keeps `lean` and a drawing, a plain address', true, false, '', false],
    ['a browser that keeps `lean` and a drawing, an address that is not plain', true, false, 'view=story', false],
    ['a browser that keeps nothing, `?shell=lean`', true, true, 'shell=lean', true],
    ['a browser that keeps nothing or keeps `lean`, `?shell=full`', true, true, 'shell=full', false],
    ['a browser that keeps `full`, or keys of the app and no choice, a plain address', false, true, '', false],
    ['a browser that keeps `full`, or keys of the app and no choice, `?shell=lean`', false, true, 'shell=lean', false],
    ['any browser, an address that names an example', true, true, 'sample=tiny', false],
    ['a practice page of a tutorial, which is in the classic UI on a drawing of its own', false, false, 'tutorial=first-steps', false],
    ['a browser that keeps `lean`, its drawing damaged and set aside, a plain address', true, true, '', true],
    ['a browser that may keep nothing (storage refused), a plain address', true, true, '', true],
  ] as const)('%s', (_page, simpleIsOwn, nothingCameBack, address, empty) => {
    expect(starts(simpleIsOwn, nothingCameBack, address)).toBe(empty)
  })

  it('needs each of the first two facts: neither alone starts a page empty', () => {
    expect([starts(true, false), starts(false, true), starts(false, false)]).toEqual([false, false, false])
  })
})

describe('which address is plain, option by option of the page', () => {
  it.each([
    ['sample=tiny', false],
    ['mode=2d', true],
    ['mode=3d', true],
    ['theme=dark', false],
    ['theme=light', false],
    ['ui=0', false],
    ['app=factory', false],
    ['app=basic', false],
    ['shell=lean', true],
    ['shell=full', false],
    ['view=build', false],
    ['scenario=day', false],
    ['lens=cost', false],
    ['overlay=cost', false],
    ['part=lead', false],
    ['whatif=more', false],
    ['beat=2', false],
    ['at=12', false],
    ['play=1', false],
    ['present=1', false],
    ['doc=abc', false],
    ['tutorial=offer', false],
    ['agent=native', true],
  ] as const)('?%s: %s', (address, plain) => {
    expect(withAddress(address)).toBe(plain)
  })

  it('is plain with all three allowed options at once, in any order', () => {
    expect(withAddress('shell=lean&mode=3d&agent=native')).toBe(true)
    expect(withAddress('agent=native&mode=2d&shell=lean')).toBe(true)
  })

  it('is not plain with one option that is not allowed among the allowed ones', () => {
    expect(withAddress('shell=lean&mode=3d&theme=dark')).toBe(false)
  })

  it('is not plain where an allowed option says another word, says nothing, or stands twice', () => {
    for (const address of ['mode=4d', 'mode=', 'mode', 'mode=3D', 'shell=LEAN', 'shell=', 'agent=other', 'agent= native', 'mode=2d&mode=3d', 'shell=lean&shell=lean', 'shell=lean&shell=full']) {
      expect(withAddress(address), address).toBe(false)
    }
  })

  it('is not plain with an option that nobody thought of, also one that every object has a name for', () => {
    const everyObjectHas = ['constructor', 'toString', 'hasOwnProperty', String.fromCodePoint(95, 95, 112, 114, 111, 116, 111, 95, 95)]
    for (const option of ['new', '', ...everyObjectHas]) {
      expect(withAddress(`${encodeURIComponent(option)}=lean`), option).toBe(false)
    }
  })
})
