// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { fileEndsRead } from '../../model/fileEnds'
import { registerBuiltInKinds } from '../builtInKinds'
import { EXTENSION_LIMITS } from '../format'
import { workOf } from '../kinds'
import { RULE_LEVELS } from '../rule/vocabulary'
import { kindsWithRow } from '../ways'
import { CARD_SAYS } from './card'
import { askInstall, askPlan, MEMBER_SAYS_MOST, refusesTheAddress } from './install'
import { PACK_LIMITS } from './manifest'
import { cardMember } from './memberOnCard'
import { packExtensions } from './packExtensions'
import { PLAN_SAYS } from './planMembers'
import { SAMPLE_PICTURES_MOST } from './sampleFiles'
import { checkedFirst, firings } from './testing/potteryMembers'
import type { PlannedMember, Refused } from './install'
import type { MemberPlanned } from './planMembers'

/** The page's asker of an install of packs from GitHub, with the server stood in. */

interface Sent {
  address: string
  init: RequestInit
}
let sent: Sent[] = []
/** What the stood-in server answers the next request: a status and a body; a body that is no JSON; no answer at all; or none until the request is ended. */
type Answer = { status: number; body: unknown } | 'no json' | 'fails' | 'never'
let answer: Answer = 'fails'

const NOT_ANSWERED: Refused = { refused: true, code: null, says: null }
const card = (id: string, does: string, more: object = {}) => ({ id, name: `${id} pack`, about: 'About it', release: '1.0.0', shapes: 2, icons: 3, samples: [], left: [], notes: [], faults: [], does, ...more })
const planOf = (packs: unknown[], more: object = {}) => ({ from: 'github.com/octo/shapes@main', folder: 'sets', commit: 'c'.repeat(40), into: '/w/packs', said: [], notLookedAt: 0, packs, word: 'w'.repeat(22), ...more })
const ask = (address = 'octo/shapes/sets') => askPlan(address, new AbortController().signal)

beforeEach(() => {
  sent = []
  answer = 'fails'
  document.head.innerHTML = '<meta name="superglass-packs" content="1">'
  vi.stubGlobal('fetch', (address: string, init: RequestInit = {}) => {
    sent.push({ address, init })
    if (answer === 'fails') return Promise.reject(new TypeError('Failed to fetch'))
    if (answer === 'never') return new Promise((_, refuse) => init.signal?.addEventListener('abort', () => refuse(init.signal?.reason)))
    const came = answer
    return Promise.resolve({ status: came === 'no json' ? 200 : came.status, json: async () => (came === 'no json' ? JSON.parse('<html>') : came.body) })
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  document.head.innerHTML = ''
})

describe('asking what an install would do', () => {
  it('is one POST of JSON to the route of the page’s own address: the address as it was handed in, the type of the body as its one header, and the asker’s signal', async () => {
    answer = { status: 200, body: planOf([]) }
    const asker = new AbortController()
    await askPlan(' https://github.com/octo/shapes/tree/main/sets?x=1 ', asker.signal)
    expect(sent).toEqual([{ address: '/api/pack-install', init: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ address: ' https://github.com/octo/shapes/tree/main/sets?x=1 ' }), signal: asker.signal } }])
  })

  it('takes of a pack its id, its name, its two counts, what would be left of it, what an install does and its samples; which pack it replaces only of a replace, and why only of a pack that is left out', async () => {
    const packs = [card('new', 'install', { left: ['One picture is left.'], why: 'not said of an install', replaces: 'x' }), card('old', 'replace', { replaces: 'old' }), card('here', 'same'), card('c4', 'left-out', { why: 'Left out.' })]
    answer = { status: 200, body: planOf(packs, { said: ['One folder is no pack.'] }) }
    expect(await ask()).toEqual({
      from: 'github.com/octo/shapes@main',
      folder: 'sets',
      said: ['One folder is no pack.'],
      word: 'w'.repeat(22),
      pictures: [],
      sets: [],
      packs: [
        { id: 'new', name: 'new pack', icons: 3, shapes: 2, left: ['One picture is left.'], does: 'install', replaces: null, why: null, samples: [], members: [] },
        { id: 'old', name: 'old pack', icons: 3, shapes: 2, left: [], does: 'replace', replaces: 'old', why: null, samples: [], members: [] },
        { id: 'here', name: 'here pack', icons: 3, shapes: 2, left: [], does: 'same', replaces: null, why: null, samples: [], members: [] },
        { id: 'c4', name: 'c4 pack', icons: 3, shapes: 2, left: [], does: 'left-out', replaces: null, why: 'Left out.', samples: [], members: [] },
      ],
    })
  })

  it('takes what the icon set of a pack holds, as one sentence of the server\'s: none of a pack that brings no set, and none where it is no text', async () => {
    const packs = [card('look', 'install', { iconSet: '12 pictures of its own, 342 from its grammar.' }), card('plain', 'install'), card('odd', 'install', { iconSet: 7 }), card('long', 'install', { iconSet: 'x'.repeat(2_000) })]
    answer = { status: 200, body: planOf(packs) }
    const plan = await ask()
    expect('packs' in plan! && plan.packs.map((pack) => pack.iconSet)).toEqual(['12 pictures of its own, 342 from its grammar.', undefined, undefined, `${'x'.repeat(399)}…`])
  })

  it('says what became of the words of the set first in that sentence, and no word of words where the pack has no set that an install writes', async () => {
    const words = '2 words were laid as paths.'
    answer = { status: 200, body: planOf([card('worded', 'install', { iconSet: '12 pictures of its own.', iconSetWords: words }), card('odd', 'install', { iconSet: '12 pictures of its own.', iconSetWords: 7 }), card('alone', 'install', { iconSetWords: words })]) }
    const plan = await ask()
    expect('packs' in plan! && plan.packs.map((pack) => pack.iconSet)).toEqual([`${words} 12 pictures of its own.`, '12 pictures of its own.', undefined])
  })

  it('passes over what is no pack of a plan, takes a pack under one id once, reads a count that is no count as none, and cuts a sentence that is too long', async () => {
    const long = 'x'.repeat(2_000)
    const packs = [null, 'text', { id: 7, does: 'install' }, { id: '', does: 'install' }, card('odd', 'delete'), card('one', 'install', { icons: '3', shapes: -1, name: 9 }), card('one', 'replace'), card('out', 'left-out', { why: long })]
    answer = { status: 200, body: planOf(packs, { said: [long, 2] }) }
    const plan = await ask()
    expect(plan).toMatchObject({ packs: [{ id: 'one', name: '', icons: 0, shapes: 0, does: 'install' }, { id: 'out' }] })
    const said = 'said' in plan! ? [plan.said, plan.packs[1].why] : []
    expect(said).toEqual([[`${'x'.repeat(199)}…`], `${'x'.repeat(399)}…`])
  })

  it.each<[string, Answer, Refused]>([
    ['the route’s word and its sentence', { status: 409, body: { error: 'Another address is being looked at.', code: 'busy' } }, { refused: true, code: 'busy', says: 'Another address is being looked at.' }],
    ['no answer of the route where a refusal has no word', { status: 403, body: { error: 'Forbidden' } }, NOT_ANSWERED],
    ['no answer of the route where a 200 is no plan', { status: 200, body: { packs: [] } }, NOT_ANSWERED],
    ['no answer of the route where the body is no JSON', 'no json', NOT_ANSWERED],
    ['no answer of the route where nothing came', 'fails', NOT_ANSWERED],
  ])('says of a refusal %s', async (_, came, refused) => {
    answer = came
    expect(await ask()).toEqual(refused)
  })

  it('knows the two refusals that are about the typed text', () => {
    const marked = ['refused-address', 'no-pack', 'busy', 'too-many', 'not-reached', null].filter((code) => refusesTheAddress({ refused: true, code, says: 'x' }))
    expect(marked).toEqual(['refused-address'])
  })

  it('answers null where the asker ended the request, and the request ends with it', async () => {
    answer = 'never'
    const asker = new AbortController()
    const asking = askPlan('octo/shapes/sets', asker.signal)
    asker.abort()
    expect([await asking, sent[0].init.signal?.aborted]).toEqual([null, true])
  })

  it('asks nothing on a page that no server of packs handed out', async () => {
    document.head.innerHTML = ''
    expect([await ask(), await askInstall('w', [{ id: 'new', does: 'install' }]), sent]).toEqual([NOT_ANSWERED, NOT_ANSWERED, []])
  })
})

describe('asking for an install', () => {
  const TICKS = [{ id: 'new', does: 'install' as const }, { id: 'old', does: 'replace' as const }]
  const did = (more: object = {}) => ({ from: 'github.com/octo/shapes@main', folder: 'sets', commit: 'c'.repeat(40), into: '/w/packs', installed: ['new', 'old'], replaced: [{ id: 'old', to: '/w/packs/.removed/old-1' }], notInstalled: [], ...more })

  it('is one POST of the word and the ticked packs, with no signal: an install is not called off', async () => {
    answer = { status: 200, body: did() }
    await askInstall('the-word', TICKS)
    expect(sent).toEqual([{ address: '/api/pack-install', init: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ word: 'the-word', write: TICKS }), signal: undefined } }])
  })

  it('says which packs were installed and which of them replaced one, each by its id and no path', async () => {
    answer = { status: 200, body: did() }
    expect(await askInstall('w', TICKS)).toEqual({ installed: ['new', 'old'], replaced: ['old'], notInstalled: [], stopped: null, members: [] })
  })

  it('says of an install that stopped at a pack the route’s sentence, what was installed and what was not, each with its why', async () => {
    answer = { status: 409, body: did({ error: 'The install stopped at "old".', code: 'not-written', installed: ['new'], replaced: [], notInstalled: [{ id: 'old', why: 'The disk is full.' }, { why: 'no id' }] }) }
    expect(await askInstall('w', TICKS)).toEqual({ installed: ['new'], replaced: [], notInstalled: [{ id: 'old', why: 'The disk is full.' }], stopped: 'The install stopped at "old".', members: [] })
  })

  it.each<[string, Answer, Refused]>([
    ['the route’s word and its sentence', { status: 409, body: { error: 'Look at the address again.', code: 'not-shown' } }, { refused: true, code: 'not-shown', says: 'Look at the address again.' }],
    ['no answer of the route where nothing came', 'fails', NOT_ANSWERED],
    ['no answer of the route where the body is no JSON', 'no json', NOT_ANSWERED],
  ])('says of a refusal %s', async (_, came, refused) => {
    answer = came
    expect(await askInstall('w', TICKS)).toEqual(refused)
  })
})

describe('the icon sets of the packs of a plan', () => {
  const SET = '1 picture of its own, 178 from its grammar.'
  const FILES = { grammar: '{"ink":"#1b2a4a"}', pictures: [{ name: 'agent', svg: 'the picture of agent' }] }
  const setsOf = async (packs: unknown[]) => {
    answer = { status: 200, body: planOf(packs) }
    const plan = await ask()
    if (plan === null || 'refused' in plan) throw new Error('no plan came')
    return plan.sets
  }

  it('hands on beside the plan what the answer hands of the icon set of a pack that an install would write with its set, under the id of the pack; the plan that is kept holds no text of it', async () => {
    answer = { status: 200, body: planOf([card('new', 'install', { iconSet: SET, iconSetFiles: FILES }), card('old', 'replace', { replaces: 'old', iconSet: SET, iconSetFiles: { grammar: null, pictures: [] } })]) }
    const plan = await ask()
    if (plan === null || 'refused' in plan) throw new Error('no plan came')
    expect(plan.sets).toEqual([{ of: 'new', files: FILES }, { of: 'old', files: { grammar: null, pictures: [] } }])
    expect(JSON.stringify(plan.packs)).not.toContain('the picture of')
  })

  it('hands on none of a pack that an install would not write, and none of a pack whose answer says no icon set', async () => {
    expect(await setsOf([card('here', 'same', { iconSet: SET, iconSetFiles: FILES }), card('out', 'left-out', { why: 'Left out.', iconSet: SET, iconSetFiles: FILES }), card('plain', 'install', { iconSetFiles: FILES })])).toEqual([])
  })

  it('takes a set whole or not at all: a seventh picture, a picture of more signs than a set keeps, a grammar of more signs than its file has bytes, and a part that is no text each leave the set out, never the row', async () => {
    const picture = (svg: unknown, name: unknown = 'agent') => ({ name, svg })
    const whole = { grammar: 'g'.repeat(8_000), pictures: Array.from({ length: 6 }, (_, at) => picture('p'.repeat(12_000), `c${at}`)) }
    const parts: unknown[] = [
      whole,
      { ...whole, pictures: [...whole.pictures, picture('p', 'c6')] },
      { grammar: null, pictures: [picture('p'.repeat(12_001))] },
      { grammar: 'g'.repeat(8_001), pictures: [] },
      { grammar: 7, pictures: [] },
      { pictures: [] },
      { grammar: null, pictures: [picture(7)] },
      { grammar: null, pictures: [picture('p', '')] },
      { grammar: null, pictures: [picture('p', 'n'.repeat(81))] },
      { grammar: null, pictures: 'p' },
      'files',
    ]
    answer = { status: 200, body: planOf(parts.map((iconSetFiles, at) => card(`pack-${at}`, 'install', { iconSet: SET, iconSetFiles }))) }
    const plan = await ask()
    if (plan === null || 'refused' in plan) throw new Error('no plan came')
    expect(plan.sets).toEqual([{ of: 'pack-0', files: whole }])
    expect(plan.packs).toHaveLength(parts.length)
  })
})

describe('the samples of the packs of a plan', () => {
  const SHAPE = JSON.stringify({ name: 'Data object', hint: 'A record that a task reads', group: 'Architecture', kind: 'cylinder', style: { fill: '#8e47ff' } })
  const NO_SHAPE = { kind: null, fill: null }
  const pictured = (...ids: string[]) => ids.map((id) => ({ id, picture: `picture of ${id}` }))

  /** The plan of an answer whose packs hand these samples, each pack one that would be installed unless `does` says another. */
  async function planWith(samplesOfPacks: unknown[], does = 'install') {
    answer = { status: 200, body: planOf(samplesOfPacks.map((sampleFiles, at) => card(`pack-${at}`, does, { sampleFiles }))) }
    const plan = await ask()
    if (plan === null || 'refused' in plan) throw new Error('no plan came')
    return plan
  }

  it('keeps of a sample the name, the kind and the colour that the reader of a copied shape takes of its file, and its id as its name where no file is taken; the text of its picture waits beside the plan, under its sample', async () => {
    const { packs, pictures } = await planWith([[{ id: 'data', shape: SHAPE, picture: 'P1' }, { id: 'no-file', picture: 'P2' }, { id: 'not-taken', shape: '{ "kind": "no such kind" }' }, { id: 'alone' }]])
    const [{ samples }] = packs
    expect(samples).toEqual([{ name: 'Data object', kind: 'cylinder', fill: '#8e47ff' }, { name: 'no-file', ...NO_SHAPE }, { name: 'not-taken', ...NO_SHAPE }, { name: 'alone', ...NO_SHAPE }])
    expect(pictures).toEqual([
      { of: samples[0], text: 'P1' },
      { of: samples[1], text: 'P2' },
    ])
    expect(pictures[1].of).toBe(samples[1])
  })

  it('takes six samples of a pack: a seventh is passed over, and so is a second one under one id', async () => {
    const { packs, pictures } = await planWith([pictured('a', 'b', 'c', 'd', 'e', 'f', 'g'), [{ id: 'a' }, { id: 'a', picture: 'of the second a' }, { id: 'b' }]])
    expect(packs.map(({ samples }) => samples.map(({ name }) => name))).toEqual([['a', 'b', 'c', 'd', 'e', 'f'], ['a', 'b']])
    expect(pictures.map(({ text }) => text)).toEqual(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => `picture of ${id}`))
  })

  it('hands on the pictures of twelve packs of six samples and no more: the sample of a picture past them is kept without it', async () => {
    const { packs, pictures } = await planWith(Array.from({ length: 13 }, () => pictured('a', 'b', 'c', 'd', 'e', 'f')))
    expect([SAMPLE_PICTURES_MOST, pictures.length]).toEqual([12 * PACK_LIMITS.samples, 72])
    expect(pictures.every(({ of }) => packs.slice(0, 12).some(({ samples }) => samples.includes(of)))).toBe(true)
    expect(packs[12].samples).toHaveLength(6)
  })

  it('holds a text to the bound of its file by its count of signs, never of bytes: a picture of 60,000 signs of three bytes each waits and one of 60,001 signs does not; a file of a shape of more than 8,000 signs is not read', async () => {
    const wide = String.fromCodePoint(0x20ac).repeat(60_000)
    const padded = (signs: number): string => SHAPE + ' '.repeat(signs - SHAPE.length)
    const { packs, pictures } = await planWith([[{ id: 'wide', picture: wide }, { id: 'long', picture: 'x'.repeat(60_001) }, { id: 'fits', shape: padded(8_000) }, { id: 'too-long', shape: padded(8_001) }]])
    expect(pictures.map(({ text }) => text)).toEqual([wide])
    expect(packs[0].samples.map(({ name }) => name)).toEqual(['wide', 'long', 'Data object', 'too-long'])
  })

  it('takes no sample of a pack that an install would not write, whatever the answer holds', async () => {
    const taken = []
    for (const does of ['install', 'replace', 'same', 'left-out']) {
      const { packs, pictures } = await planWith([pictured('a', 'b')], does)
      taken.push([packs[0].samples.length, pictures.length])
    }
    expect(taken).toEqual([[2, 2], [2, 2], [0, 0], [0, 0]])
  })

  it('drops for a field of the wrong kind that one sample or that one text, and never the row', async () => {
    const { packs, pictures } = await planWith(['a text', [null, 7, { id: 7 }, { id: '' }, { id: 'kept', shape: 9, picture: ['x'] }, { id: '__proto__', shape: {}, picture: 'P' }]])
    expect(packs.map(({ id, samples }) => [id, samples])).toEqual([['pack-0', []], ['pack-1', [{ name: 'kept', ...NO_SHAPE }, { name: '__proto__', ...NO_SHAPE }]]])
    expect(pictures).toEqual([{ of: packs[1].samples[1], text: 'P' }])
  })
})

describe('the views and rules that an answer names under a pack', () => {
  const sign = (number: number): string => String.fromCodePoint(number)
  const SAYS = 'In this pack, not added. Once you add it: It adds a tab beside Bottleneck.'
  const member = (id: string, more: object = {}) => ({ id, kind: 'view', name: 'Glaze runs', says: SAYS, ...more })
  /** The members that the reader takes of one pack whose answer holds `extensions` under that key. */
  const membersOf = async (extensions: unknown, does = 'install'): Promise<PlannedMember[]> => {
    answer = { status: 200, body: planOf([card('pottery', does, { extensions })]) }
    const plan = await ask()
    if (plan === null || 'refused' in plan) throw new Error('no plan')
    return plan.packs[0].members
  }
  const idsOf = async (extensions: unknown): Promise<string[]> => (await membersOf(extensions)).map(({ id }) => id)

  it('reads a view and a rule in the order of the answer, each as its id, the id of its kind, its name and its sentence, and no key more', async () => {
    const rule = { id: 'x-checked-first', kind: 'rule', name: 'Checked first', says: 'In this pack, not added. Once you add it: It adds a rule.', adds: true, file: 'x-checked-first.json' }
    expect(await membersOf([member('x-glaze-runs'), rule])).toEqual([
      { id: 'x-glaze-runs', kind: 'view', name: 'Glaze runs', says: SAYS },
      { id: 'x-checked-first', kind: 'rule', name: 'Checked first', says: 'In this pack, not added. Once you add it: It adds a rule.' },
    ])
  })

  it('reads the first twelve entries of thirteen', async () => {
    const thirteen = Array.from({ length: 13 }, (_, at) => member(`x-kiln-${at}`))
    expect(await idsOf(thirteen)).toEqual(thirteen.slice(0, 12).map(({ id }) => id))
    expect(PACK_LIMITS.extensionFiles).toBe(12)
  })

  it('looks at twelve entries of a list of 100,000: the others are never read', async () => {
    const read = new Set<string>()
    const many = new Proxy(Array.from({ length: 100_000 }, (_, at) => member(`x-kiln-${at}`)), {
      get(list, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) read.add(key)
        return Reflect.get(list, key, receiver)
      },
    })
    expect((await membersOf(many)).length).toBe(12)
    expect(read.size).toBe(12)
  })

  it('passes over a second entry of one id', async () => {
    expect(await membersOf([member('x-kiln'), member('x-kiln', { name: 'Second' }), member('x-wheel')])).toEqual([member('x-kiln'), member('x-wheel')])
  })

  it('passes over an entry whose id is no id of an extension, and lays nothing on the prototype of every object', async () => {
    const before = Object.getOwnPropertyNames(Object.prototype).length
    const ids = ['__proto__', 'constructor', 'X-KILN', `x-${'k'.repeat(31)}`, 'kiln', '', 7, { id: 'x-kiln' }, ['x-kiln'], null]
    const noEntries = [JSON.parse('{ "__proto__": { "id": "x-from-above", "kind": "view", "name": "Above", "says": "Said." } }'), Object.create(member('x-inherited')), [member('x-in-a-list')], 'x-kiln', 7, null]
    expect(await idsOf([...ids.map((id) => ({ ...member('x-kiln'), id })), member(`x-${'k'.repeat(30)}`)])).toEqual([`x-${'k'.repeat(30)}`])
    expect(await idsOf([...noEntries, member('x-kiln')])).toEqual(['x-kiln'])
    expect(Object.getOwnPropertyNames(Object.prototype).length).toBe(before)
    expect(({} as Record<string, unknown>).id).toBeUndefined()
  })

  it('passes over an entry whose kind is no text of 32 small letters, digits and hyphens at the most', async () => {
    const kinds = [7, 'k'.repeat(33), 'a view', 'View', '', null, ['view'], { id: 'view' }]
    const entries = [...kinds.map((kind, at) => member(`x-odd-${at}`, { kind })), member('x-long-kind', { kind: 'k'.repeat(32) }), member('x-new-kind', { kind: 'gauge-2' })]
    expect((await membersOf(entries)).map(({ id, kind }) => [id, kind])).toEqual([['x-long-kind', 'k'.repeat(32)], ['x-new-kind', 'gauge-2']])
  })

  it('keeps a name of 24 letters whole and cuts one of 25, with the sign of a cut as its last', async () => {
    const [fits, cut] = await membersOf([member('x-fits', { name: 'N'.repeat(24) }), member('x-cut', { name: 'N'.repeat(25) })])
    expect(EXTENSION_LIMITS.name).toBe(24)
    expect(fits.name).toBe('N'.repeat(24))
    expect(cut.name).toBe(`${'N'.repeat(23)}${sign(0x2026)}`)
  })

  it('shows a name with a line break, a mark that turns the direction of text and a zero-width blank as one line of what draws', async () => {
    const names = [`Glaze${sign(0x0a)}runs`, `Glaze ${sign(0x202e)}runs`, `Glaze ${sign(0x200b)}runs`, `Glaze${sign(0x2028)}runs`]
    const read = await membersOf(names.map((name, at) => member(`x-marked-${at}`, { name })))
    expect(read.map(({ name }) => name)).toEqual(['Glaze runs', 'Glaze runs', 'Glaze runs', 'Glazeruns'])
  })

  it('names one of whose name nothing shows by its id, and passes over one whose name is no text', async () => {
    const blank = [`${sign(0x200b)}${sign(0x202e)}${sign(0x0a)} `, '', ...[0x2800, 0x3164, 0x115f, 0xffa0, 0xad, 0x2060, 0x180e].map(sign)]
    expect((await membersOf(blank.map((name, at) => member(`x-blank-${at}`, { name })))).map(({ name }) => name)).toEqual(blank.map((_, at) => `x-blank-${at}`))
    const names = [7, null, ['Glaze runs'], { name: 'Glaze runs' }]
    expect(await idsOf([...names.map((name, at) => member(`x-unnamed-${at}`, { name })), member('x-named')])).toEqual(['x-named'])
  })

  it('shows whole, on one line, a name written from the right and a name with signs joined to one picture', async () => {
    const fromTheRight = [0x5db, 0x5d1, 0x5e9, 0x5df].map(sign).join('')
    const family = [0x1f469, 0x200d, 0x1f467].map(sign).join('')
    const read = await membersOf([member('x-right', { name: fromTheRight }), member('x-joined', { name: `Kiln ${family}` })])
    expect(read.map(({ name }) => name)).toEqual([fromTheRight, `Kiln ${family}`])
  })

  it('keeps a sentence of the room of a member sentence whole and cuts one of a letter more, with the sign of a cut as its last', async () => {
    const [fits, cut, lines] = await membersOf([member('x-fits', { says: 's'.repeat(MEMBER_SAYS_MOST) }), member('x-cut', { says: 's'.repeat(MEMBER_SAYS_MOST + 1) }), member('x-lines', { says: `Said${sign(0x0a)}on two${sign(0x202e)} lines.` })])
    expect(MEMBER_SAYS_MOST).toBe(500)
    expect(fits.says).toBe('s'.repeat(500))
    expect(cut.says).toBe(`${'s'.repeat(499)}${sign(0x2026)}`)
    expect(lines.says).toBe('Said on two lines.')
  })

  it('passes over an entry whose sentence is no text, or a text of which nothing shows', async () => {
    const said = [['Said.'], 7, null, { says: 'Said.' }, '', ` ${sign(0x200b)}`]
    expect(await idsOf([...said.map((says, at) => member(`x-unsaid-${at}`, { says })), member('x-said')])).toEqual(['x-said'])
  })

  it('reads no member where the key is no list, and the row of the pack stands', async () => {
    for (const extensions of [{ 0: member('x-kiln'), length: 1 }, 'x-kiln', 7, null, true]) {
      answer = { status: 200, body: planOf([card('pottery', 'install', { extensions })]) }
      expect(await ask()).toMatchObject({ packs: [{ id: 'pottery', does: 'install', members: [] }] })
    }
  })

  it('reads an empty list as it reads an answer with no key: no member, and the row of the pack stands', async () => {
    expect(await membersOf([])).toEqual([])
    answer = { status: 200, body: planOf([card('pottery', 'install', { extensions: [] })]) }
    expect(await ask()).toMatchObject({ packs: [{ id: 'pottery', does: 'install', members: [] }] })
  })

  it('reads no member of a pack that is installed already or left out, whatever the answer holds', async () => {
    const read = []
    for (const does of ['install', 'replace', 'same', 'left-out']) read.push((await membersOf([member('x-kiln'), member('x-wheel')], does)).length)
    expect(read).toEqual([2, 2, 0, 0])
  })

  it('reads those of a pack that is installed already where the answer says that one of them can be added', async () => {
    const [sameToo, sameNone, out] = await Promise.all((['same', 'same', 'left-out'] as const).map(async (does, at) => {
      answer = { status: 200, body: planOf([card('pottery', does, { extensions: [member('x-kiln'), member('x-wheel')], extensionsToAdd: at === 1 ? ['x-other'] : ['x-wheel'] })]) }
      const came = await ask()
      return came && 'packs' in came ? [came.packs[0].members.map(({ id }) => id), came.packs[0].adds] : came
    }))
    expect([sameToo, sameNone, out]).toEqual([[['x-kiln', 'x-wheel'], ['x-wheel']], [[], undefined], [[], undefined]])
  })

  it('reads the answer of a server that names no member as the plan of today, with an empty list', async () => {
    answer = { status: 200, body: planOf([card('pottery', 'install', { left: ['One picture is left.'] })], { said: ['One folder is no pack.'] }) }
    expect(JSON.stringify(await ask())).toBe(
      '{"from":"github.com/octo/shapes@main","folder":"sets","said":["One folder is no pack."],"packs":[{"id":"pottery","name":"pottery pack","icons":3,"shapes":2,"left":["One picture is left."],"does":"install","replaces":null,"why":null,"samples":[],"members":[]}],"word":"wwwwwwwwwwwwwwwwwwwwww","pictures":[],"sets":[]}',
    )
  })

  describe('the room of a member sentence', () => {
    beforeAll(async () => {
      registerBuiltInKinds()
      await Promise.all(kindsWithRow().map((kind) => workOf(kind.id)))
    })

    it('holds the longest sentence that the maker of a card makes: the sentence alone, without the word of the kind, the name and the id of its line', async () => {
      const [end] = fileEndsRead('extension')
      const longestId = `x-${'i'.repeat(30)}`
      const longestName = 'N'.repeat(EXTENSION_LIMITS.name)
      const files = [firings(longestId, longestName), ...RULE_LEVELS.map((level) => ({ ...checkedFirst(longestId, level), name: longestName }))]
      const made = files.flatMap((extension) => {
        const [judged] = packExtensions([{ name: `${longestId}${end}`, text: JSON.stringify(extension) }])
        if ('left' in judged) throw new Error(judged.left)
        return Object.values(PLAN_SAYS).map((why) => cardMember(judged.member, { id: longestId, does: 'left', why, note: CARD_SAYS.lookAlike } satisfies MemberPlanned))
      })
      const longest = made.toSorted((a, b) => b.says.length - a.says.length)[0]
      expect(made.length).toBe(3 * Object.keys(PLAN_SAYS).length)
      expect(longest.says.length).toBe(445)
      expect(longest.says.length).toBeLessThanOrEqual(MEMBER_SAYS_MOST)
      expect(await membersOf([longest])).toEqual([longest])
    })
  })
})

describe('the views and rules that an install adds', () => {
  const member = (id: string, more: object = {}) => ({ id, kind: 'view', name: 'Kiln', says: 'Said.', ...more })
  const planned = async (more: object, does = 'install') => {
    answer = { status: 200, body: planOf([card('pottery', does, { extensions: [member('x-kiln'), member('x-wheel')], ...more })]) }
    const plan = await ask()
    return plan !== null && 'packs' in plan ? plan.packs[0].adds : plan
  }

  it('are those of the lines of a pack that the answer names as ones to add, in the order of the lines', async () => {
    expect(await planned({ extensionsToAdd: ['x-wheel', 'x-kiln', 'x-kiln'] })).toEqual(['x-kiln', 'x-wheel'])
    for (const extensionsToAdd of [undefined, [], ['x-other'], 'x-kiln', { 0: 'x-kiln', length: 1 }, 7, null]) expect(await planned({ extensionsToAdd })).toBeUndefined()
    expect(await planned({ extensionsToAdd: ['x-kiln'] }, 'left-out')).toBeUndefined()
  })

  it('are none where the answer names one that has no line: nothing is offered that the list does not show', async () => {
    for (const more of ['x-other', 7, null]) expect(await planned({ extensionsToAdd: ['x-kiln', more] })).toBeUndefined()
    const unread = { extensions: [member('x-kiln'), member('x-wheel', { says: '' })] }
    expect(await planned({ ...unread, extensionsToAdd: ['x-kiln', 'x-wheel'] })).toBeUndefined()
    expect(await planned({ ...unread, extensionsToAdd: ['x-kiln'] })).toEqual(['x-kiln'])
  })

  const wanted = [{ id: 'pottery', does: 'install' as const, extensions: true as const }, { id: 'glass', does: 'install' as const }]
  const installed = async (more: object, status = 200) => {
    answer = { status, body: { installed: ['pottery', 'glass'], replaced: [], notInstalled: [], ...more } }
    const came = await askInstall('w', wanted)
    return 'refused' in came ? came : came.members
  }
  const became = (id: string, more: object = {}) => ({ ...member(id, more), pack: 'pottery' })

  it('come back with what became of each, those that were added first, for the packs that asked for it', async () => {
    expect(await installed({ added: [became('x-kiln')], notAdded: [became('x-wheel', { says: 'Why.' }), { ...became('x-glass'), pack: 'glass' }] })).toEqual([
      { ...became('x-kiln'), added: true },
      { ...became('x-wheel', { says: 'Why.' }), added: false },
    ])
    expect(JSON.parse(String(sent[0].init.body)).write).toEqual(wanted)
  })

  it('are read of an install that stopped too, each entry for what it must be', async () => {
    const odd = [null, 7, 'x-kiln', { ...became('x-kiln'), pack: 7 }, { ...became('x-kiln'), id: 'no id' }, { ...became('x-kiln'), says: '' }]
    expect(await installed({ code: 'not-written', error: 'It stopped.', added: [...odd, became('x-wheel')], notAdded: 'none' }, 409)).toEqual([{ ...became('x-wheel'), added: true }])
    expect(await installed({})).toEqual([])
  })
})
