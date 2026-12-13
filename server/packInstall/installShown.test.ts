import { describe, expect, it } from 'vitest'
import { readPackAddresses } from '../../src/extend/packs/source'
import { LOOK_LIMITS } from './look'
import type { MemoryPack } from './look'
import { SHOWN_AT_MOST, SHOWN_FOR_MS, forget, installSent, keepShown, offeredTo, offersOf, shownFor, stillAsShown } from './installShown'
import type { Offer, Offered, Shown } from './installShown'
import { namesFolders } from './lookAddress'

/** What the server keeps of a plan for the word that its answer hands out, and how a request is held against it. */

const NOW = Date.UTC(2026, 11, 13)

function shownOf(...offered: Offered[]): Shown {
  const download = readPackAddresses(['octo/shapes/uml@0123456789abcdef0123456789abcdef01234567'])
  if ('refused' in download || !namesFolders(download)) throw new Error('the address of the rows is not read')
  return { download, from: 'github.com/octo/shapes@main', offered }
}

const INSTALL: Offered = { id: 'uml', does: 'install', replaces: null }
const REPLACE: Offered = { id: 'bpmn', does: 'replace', replaces: 'BPMN' }
/** A pack of a look, as far as these functions read it: its id. */
const pack = (id: string): MemoryPack => ({ row: { id } }) as MemoryPack
const offer = (said: Offered): Offer => ({ said, pack: pack(said.id) })

describe('the word of a plan', () => {
  it('is 22 letters that no two plans share, and names what was kept until it is forgotten', () => {
    const shown = shownOf(INSTALL)
    const [one, other] = [keepShown(shown, NOW), keepShown(shown, NOW)]
    expect([one, other].every((word) => /^[\w-]{22}$/.test(word))).toBe(true)
    expect(one).not.toBe(other)
    expect(shownFor(one, NOW)).toEqual(shown)
    forget(one)
    expect([shownFor(one, NOW), shownFor(other, NOW)]).toEqual([null, shown])
  })

  it('is good for ten minutes and not a moment longer', () => {
    const word = keepShown(shownOf(INSTALL), NOW)
    expect(SHOWN_FOR_MS).toBe(10 * 60 * 1000)
    expect([shownFor(word, NOW + SHOWN_FOR_MS - 1) === null, shownFor(word, NOW + SHOWN_FOR_MS)]).toEqual([false, null])
  })

  it('is kept among eight at the most: one more plan forgets the oldest', () => {
    const words = Array.from({ length: SHOWN_AT_MOST + 1 }, () => keepShown(shownOf(INSTALL), NOW))
    expect(SHOWN_AT_MOST).toBe(8)
    expect(words.map((word) => shownFor(word, NOW) !== null)).toEqual([false, ...Array.from({ length: SHOWN_AT_MOST }, () => true)])
  })

  it('is found by the whole text alone: no name that every object has names a plan', () => {
    for (const word of ['', '__proto__', 'constructor', 'toString']) expect(shownFor(word, NOW)).toBeNull()
  })
})

describe('a request that installs', () => {
  const tick = (id: string): { id: string; does: string } => ({ id, does: 'install' })

  it('names a word and one pack to as many as a look takes, each by its id and by install or replace', () => {
    const most = Array.from({ length: LOOK_LIMITS.packs }, (_, at) => tick(`pack-${at}`))
    expect(installSent({ word: 'w', write: [tick('uml'), { id: 'bpmn', does: 'replace' }] })).toEqual({ word: 'w', ticks: [tick('uml'), { id: 'bpmn', does: 'replace' }] })
    expect(installSent({ word: 'w', write: most })?.ticks).toHaveLength(LOOK_LIMITS.packs)
    expect(installSent({ word: 'w', write: [...most, tick('one-more')] })).toBeNull()
  })

  it('ticks only what the plan offered, with the word that the plan said of it', () => {
    expect(offeredTo([{ id: 'bpmn', does: 'replace' }], [INSTALL, REPLACE])).toEqual([REPLACE])
    expect(offeredTo([{ id: 'bpmn', does: 'install' }], [INSTALL, REPLACE])).toBeNull()
    expect(offeredTo([{ id: 'uml', does: 'install' }, { id: 'c4', does: 'install' }], [INSTALL, REPLACE])).toBeNull()
  })
})

describe('what a plan made anew offers', () => {
  it('is each pack that it installs or replaces, in the order of the look, with the pack that it replaces', () => {
    const offers = offersOf([pack('same'), pack('uml'), pack('out'), pack('bpmn')], [{ does: 'same' }, { does: 'install' }, { does: 'left-out', why: 'A fault.' }, { does: 'replace', replaces: 'BPMN' }])
    expect(offers.map(({ said }) => said)).toEqual([INSTALL, REPLACE])
    expect(offers.map((made) => made.pack.row.id)).toEqual(['uml', 'bpmn'])
  })

  it('is taken in the order of the look where every wanted pack is offered as it was shown', () => {
    const now = [offer(INSTALL), offer({ id: 'c4', does: 'install', replaces: null }), offer(REPLACE)]
    expect(stillAsShown([REPLACE, INSTALL], now)).toEqual([now[0], now[2]])
  })

  it.each<[string, Offer[]]>([
    ['is not offered any more', [offer(INSTALL)]],
    ['would be installed where it was shown as a replace', [offer(INSTALL), offer({ ...REPLACE, does: 'install', replaces: null })]],
    ['would replace another pack than was shown', [offer(INSTALL), offer({ ...REPLACE, replaces: 'Bpmn' })]],
    ['is offered by two packs of the look', [offer(INSTALL), offer(REPLACE), offer(REPLACE)]],
  ])('is taken for no pack at all where one wanted pack %s', (_, now) => {
    expect(stillAsShown([INSTALL, REPLACE], now)).toBeNull()
  })
})
