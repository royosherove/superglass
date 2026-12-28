import { describe, expect, it } from 'vitest'
import { readPackAddresses } from '../../src/extend/packs/source'
import { LOOK_LIMITS } from './look'
import type { MemoryPack } from './look'
import type { MemberOfPlan } from './membersWithInstall'
import { SHOWN_AT_MOST, SHOWN_FOR_MS, forget, installSent, keepShown, offeredTo, offersOf, shownFor, stillAsShown } from './installShown'
import type { Offer, Offered, Shown } from './installShown'

/** What the server keeps of a plan for the word that its answer hands out, and how a request is held against it. */

const NOW = Date.UTC(2026, 11, 13)
/** The workspace of the plans of these rows. */
const HERE = '/a/workspace'

function shownOf(...offered: Offered[]): Shown {
  const download = readPackAddresses(['octo/shapes/uml@0123456789abcdef0123456789abcdef01234567'])
  if ('refused' in download) throw new Error('the address of the rows is not read')
  return { workspace: HERE, download, from: 'github.com/octo/shapes@main', offered, members: new Map(), read: [] }
}

/** A pack of a look, as far as these functions read it: its id, its card, and the name and the SHA-256 of each file that an install writes. */
const pack = (id: string, name = id, files: [string, string][] = [['icons/a.svg', 'aa']]): MemoryPack => ({ row: { id }, card: { id, name }, files: files.map(([as, sha256]) => ({ as, sha256 })) }) as unknown as MemoryPack
/** The sum that a plan keeps of a pack. */
const sumOf = (made: MemoryPack): string => offersOf([made], [{ does: 'install' }])[0].said.sum
const INSTALL: Offered = { id: 'uml', does: 'install', replaces: null, sum: sumOf(pack('uml')) }
const REPLACE: Offered = { id: 'bpmn', does: 'replace', replaces: 'BPMN', sum: sumOf(pack('bpmn')) }
const offer = (said: Offered): Offer => ({ said, pack: pack(said.id) })

describe('the word of a plan', () => {
  it('is 22 letters that no two plans share, and names what was kept until it is forgotten', () => {
    const shown = shownOf(INSTALL)
    const [one, other] = [keepShown(shown, NOW), keepShown(shown, NOW)]
    expect([one, other].every((word) => /^[\w-]{22}$/.test(word))).toBe(true)
    expect(one).not.toBe(other)
    expect(shownFor(one, HERE, NOW)).toEqual(shown)
    forget(one)
    expect([shownFor(one, HERE, NOW), shownFor(other, HERE, NOW)]).toEqual([null, shown])
  })

  it('is good for ten minutes and not a moment longer', () => {
    const word = keepShown(shownOf(INSTALL), NOW)
    expect(SHOWN_FOR_MS).toBe(10 * 60 * 1000)
    expect([shownFor(word, HERE, NOW + SHOWN_FOR_MS - 1) === null, shownFor(word, HERE, NOW + SHOWN_FOR_MS)]).toEqual([false, null])
  })

  it('is kept among eight at the most: one more plan forgets the oldest', () => {
    const words = Array.from({ length: SHOWN_AT_MOST + 1 }, () => keepShown(shownOf(INSTALL), NOW))
    expect(SHOWN_AT_MOST).toBe(8)
    expect(words.map((word) => shownFor(word, HERE, NOW) !== null)).toEqual([false, ...Array.from({ length: SHOWN_AT_MOST }, () => true)])
  })

  it('is good at the workspace of its plan alone, and stays good there after another workspace asked for it', () => {
    const word = keepShown(shownOf(INSTALL), NOW)
    expect([shownFor(word, '/another/workspace', NOW), shownFor(word, `${HERE}/`, NOW), shownFor(word, HERE, NOW)]).toEqual([null, null, shownOf(INSTALL)])
  })

  it('is found by the whole text alone: no name that every object has names a plan', () => {
    for (const word of ['', '__proto__', 'constructor', 'toString']) expect(shownFor(word, HERE, NOW)).toBeNull()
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

  it('may say of a pack that its views and rules are added too, by the word true alone', () => {
    const [adds, plain] = [{ ...tick('uml'), extensions: true }, tick('c4')]
    expect(installSent({ word: 'w', write: [adds, plain] })).toEqual({ word: 'w', ticks: [adds, plain] })
    for (const extensions of [false, null, 0, 1, '', 'true', [], ['x-costs'], {}]) expect(installSent({ word: 'w', write: [{ ...tick('uml'), extensions }, plain] })).toBeNull()
    expect(installSent({ word: 'w', write: [{ ...adds, replace: true }] })).toBeNull()
    expect(installSent({ word: 'w', write: [plain], extensions: true })).toBeNull()
  })

  it('may name a pack that is installed already for its views and rules, and for nothing else', () => {
    expect(installSent({ word: 'w', write: [{ id: 'uml', does: 'same', extensions: true }] })).toEqual({ word: 'w', ticks: [{ id: 'uml', does: 'same', extensions: true }] })
    expect(installSent({ word: 'w', write: [{ id: 'uml', does: 'same' }] })).toBeNull()
  })

  it('asks for the views and rules only of a pack of which the plan showed one that is added', () => {
    const one = { id: 'x-costs', kind: 'view', name: 'Costs', sha256: 'aa' }
    const asked = (...members: MemberOfPlan[]) => offeredTo([{ id: 'uml', does: 'install', extensions: true }], { offered: [INSTALL], members: new Map([['uml', members]]) })
    expect(asked({ ...one, does: 'left', why: 'It is left.' }, { ...one, id: 'x-more', does: 'add' })).toEqual([INSTALL])
    expect(asked({ ...one, does: 'left', why: 'It is left.' }, { ...one, id: 'x-more', does: 'same' })).toBeNull()
    expect(asked()).toBeNull()
  })

  it('ticks only what the plan offered, with the word that the plan said of it', () => {
    expect(offeredTo([{ id: 'bpmn', does: 'replace' }], { offered: [INSTALL, REPLACE], members: new Map() })).toEqual([REPLACE])
    expect(offeredTo([{ id: 'bpmn', does: 'install' }], { offered: [INSTALL, REPLACE], members: new Map() })).toBeNull()
    expect(offeredTo([{ id: 'uml', does: 'install' }, { id: 'c4', does: 'install' }], { offered: [INSTALL, REPLACE], members: new Map() })).toBeNull()
  })
})

describe('what a plan made anew offers', () => {
  it('is each pack that it installs or replaces and each that is installed as it is, in the order of the look, with the pack that it replaces', () => {
    const offers = offersOf([pack('same'), pack('uml'), pack('out'), pack('bpmn')], [{ does: 'same' }, { does: 'install' }, { does: 'left-out', why: 'A fault.' }, { does: 'replace', replaces: 'BPMN' }])
    expect(offers.map(({ said }) => said)).toEqual([{ id: 'same', does: 'same', replaces: null, sum: sumOf(pack('same')) }, INSTALL, REPLACE])
    expect(offers.map((made) => made.pack.row.id)).toEqual(['same', 'uml', 'bpmn'])
  })

  it('carries one sum of each pack: the same for the same card and files, another for another card, other bytes, a file more, a file less and another order', () => {
    const [A, B]: [string, string][] = [['icons/a.svg', 'aa'], ['icons/b.svg', 'bb']]
    const others = [pack('uml', 'Another name'), pack('uml', 'uml', [['icons/a.svg', 'ab']]), pack('uml', 'uml', [A, B]), pack('uml', 'uml', [B, A]), pack('uml', 'uml', [])].map(sumOf)
    expect(INSTALL.sum).toMatch(/^[0-9a-f]{64}$/)
    expect(sumOf(pack('uml', 'uml', [A]))).toBe(INSTALL.sum)
    expect(new Set([INSTALL.sum, ...others]).size).toBe(others.length + 1)
  })

  it('is taken in the order of the look where every wanted pack is offered as it was shown', () => {
    const now = [offer(INSTALL), offer({ ...INSTALL, id: 'c4' }), offer(REPLACE)]
    expect(stillAsShown([REPLACE, INSTALL], now)).toEqual([now[0], now[2]])
  })

  it.each<[string, Offer[]]>([
    ['is not offered any more', [offer(INSTALL)]],
    ['would be installed where it was shown as a replace', [offer(INSTALL), offer({ ...REPLACE, does: 'install', replaces: null })]],
    ['would replace another pack than was shown', [offer(INSTALL), offer({ ...REPLACE, replaces: 'Bpmn' })]],
    ['is offered by two packs of the look', [offer(INSTALL), offer(REPLACE), offer(REPLACE)]],
    ['has another card or other files than were shown', [offer(INSTALL), offer({ ...REPLACE, sum: INSTALL.sum })]],
  ])('is taken for no pack at all where one wanted pack %s', (_, now) => {
    expect(stillAsShown([INSTALL, REPLACE], now)).toBeNull()
  })
})
