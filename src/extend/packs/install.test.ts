// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { askInstall, askPlan, refusesTheAddress } from './install'
import type { Refused } from './install'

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

  it('takes of a pack its id, its name, its two counts, what would be left of it and what an install does; which pack it replaces only of a replace, and why only of a pack that is left out', async () => {
    const packs = [card('new', 'install', { left: ['One picture is left.'], why: 'not said of an install', replaces: 'x' }), card('old', 'replace', { replaces: 'old' }), card('here', 'same'), card('c4', 'left-out', { why: 'Left out.' })]
    answer = { status: 200, body: planOf(packs, { said: ['One folder is no pack.'] }) }
    expect(await ask()).toEqual({
      from: 'github.com/octo/shapes@main',
      folder: 'sets',
      said: ['One folder is no pack.'],
      word: 'w'.repeat(22),
      packs: [
        { id: 'new', name: 'new pack', icons: 3, shapes: 2, left: ['One picture is left.'], does: 'install', replaces: null, why: null },
        { id: 'old', name: 'old pack', icons: 3, shapes: 2, left: [], does: 'replace', replaces: 'old', why: null },
        { id: 'here', name: 'here pack', icons: 3, shapes: 2, left: [], does: 'same', replaces: null, why: null },
        { id: 'c4', name: 'c4 pack', icons: 3, shapes: 2, left: [], does: 'left-out', replaces: null, why: 'Left out.' },
      ],
    })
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
    const marked = ['refused-address', 'no-folder', 'busy', 'too-many', 'not-reached', null].filter((code) => refusesTheAddress({ refused: true, code, says: 'x' }))
    expect(marked).toEqual(['refused-address', 'no-folder'])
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
    expect(await askInstall('w', TICKS)).toEqual({ installed: ['new', 'old'], replaced: ['old'], notInstalled: [], stopped: null })
  })

  it('says of an install that stopped at a pack the route’s sentence, what was installed and what was not, each with its why', async () => {
    answer = { status: 409, body: did({ error: 'The install stopped at "old".', code: 'not-written', installed: ['new'], replaced: [], notInstalled: [{ id: 'old', why: 'The disk is full.' }, { why: 'no id' }] }) }
    expect(await askInstall('w', TICKS)).toEqual({ installed: ['new'], replaced: [], notInstalled: [{ id: 'old', why: 'The disk is full.' }], stopped: 'The install stopped at "old".' })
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
