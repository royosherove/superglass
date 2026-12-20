import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isShapeTheme, packArtwork, registerShapeTheme, shapeThemes } from '../../art/registry'
import type { Extension } from '../../extend/format'
import { setKnown } from '../../extend/known'
import type { Pack, PackList } from '../../extend/packs/client'
import { forgetSetsOfPacks, laySetsOfPacks } from './setsOfPacks'

/** The icon sets of the workspace's packs as the page takes them from the rows of the list, with the server stood in. */

const AGENT = readFileSync(new URL('../../../builtin/slate/iconSet/agent.svg', import.meta.url), 'utf8')
const GRAMMAR = JSON.stringify({ paper: '#ffffff', ink: '#1b2a4a' })
const SET = { grammar: GRAMMAR, pictures: [{ name: 'agent', svg: AGENT }] }

const pack = (id: string, more: Partial<Pack> = {}): Pack => ({ id, name: `${id} look`, byHand: true, icons: [], shapes: [], mark: `mark of ${id}`, left: [], faults: [], iconSet: 'Icon set: 1 picture of its own.', ...more })
const list = (...packs: Pack[]): PackList => ({ folder: '/srv/w/packs', packs, left: [], unread: null })

/** What the server answers for the set of each pack, by folder: its files, `null` for a set it left since, nothing for no answer. */
let sets: Record<string, unknown> = {}
let asked: string[] = []

function serverStands(): void {
  vi.stubGlobal('fetch', async (address: string) => {
    asked.push(address)
    const folder = /^\/api\/packs\/([^/]+)\/iconSet$/.exec(address)?.[1] ?? ''
    return Object.hasOwn(sets, folder) ? { ok: true, json: async () => ({ iconSet: sets[folder] }) } : { ok: false, json: async () => null }
  })
}

/** The rows from outside the build, in the order of every chooser. */
const outside = (): string[] => shapeThemes().filter((theme) => theme.id.startsWith('x-')).map((theme) => `${theme.id}: ${theme.name}`)

const added = (id: string): Extension => ({ format: 'superglass-extension', version: 1, id, kind: 'icons', contract: 1, name: 'Added', about: 'A set.', by: 'agent', made: '', changed: '', accepted: true, on: true, content: { pictures: {} } })

afterEach(() => {
  forgetSetsOfPacks()
  setKnown([])
  sets = {}
  asked = []
  vi.unstubAllGlobals()
})

describe('the icon set of a pack, as the page takes it', () => {
  it('is a row after the sets that ship and before Classic shapes, by the id of its folder, once its row says a set and its files pass the check', async () => {
    serverStands()
    sets = { harbor: SET }
    await laySetsOfPacks(list(pack('harbor', { about: 'Quiet lines.' })))
    expect(asked).toEqual(['/api/packs/harbor/iconSet'])
    const rows = shapeThemes()
    expect(rows.at(-2)).toEqual({ id: 'x-harbor', name: 'harbor look (pack harbor)', description: 'Quiet lines.' })
    expect(rows.at(-1)?.id).toBe('classic')
    // Its own picture, and its grammar for a concept it has not drawn.
    expect(packArtwork('x-harbor/agent')).not.toBeNull()
    expect(packArtwork('x-harbor/queue')).not.toBeNull()
  })

  it('asks nothing of a pack whose row says no set, and of a folder whose name can stand in no id', async () => {
    serverStands()
    sets = { plain: SET, 'Not An Id': SET }
    await laySetsOfPacks(list(pack('plain', { iconSet: undefined }), pack('Not An Id')))
    expect(asked).toEqual([])
    expect(outside()).toEqual([])
  })

  it('is asked for once while the mark of its pack stands, and again when the mark moves', async () => {
    serverStands()
    sets = { harbor: SET }
    await laySetsOfPacks(list(pack('harbor')))
    await laySetsOfPacks(list(pack('harbor')))
    expect(asked).toHaveLength(1)
    await laySetsOfPacks(list(pack('harbor', { mark: 'moved', name: 'Harbor at night' })))
    expect(asked).toHaveLength(2)
    expect(outside()).toEqual(['x-harbor: Harbor at night (pack harbor)'])
  })

  it('is given back when its row no longer says a set, when its pack leaves the list, and when the server answers that the set went', async () => {
    serverStands()
    sets = { harbor: SET, quay: SET, pier: SET }
    await laySetsOfPacks(list(pack('harbor'), pack('pier'), pack('quay')))
    expect(outside()).toHaveLength(3)
    sets.pier = null
    await laySetsOfPacks(list(pack('harbor', { iconSet: undefined }), pack('pier', { mark: 'moved' })))
    expect(outside()).toEqual([])
    expect(isShapeTheme('x-harbor')).toBe(false)
  })

  it('stays as it was taken while the server does not answer for it', async () => {
    serverStands()
    sets = { harbor: SET }
    await laySetsOfPacks(list(pack('harbor')))
    sets = {}
    await laySetsOfPacks(list(pack('harbor', { mark: 'moved' })))
    expect(outside()).toEqual(['x-harbor: harbor look (pack harbor)'])
  })

  it('is not taken where its files do not pass the check of an icon set in the page', async () => {
    serverStands()
    sets = { harbor: { grammar: '{ "paper": ', pictures: [] }, quay: { grammar: GRAMMAR, pictures: [{ name: 'no-such-concept', svg: AGENT }] } }
    await laySetsOfPacks(list(pack('harbor'), pack('quay')))
    expect(outside()).toEqual([])
  })
})

describe('the rows from outside the build', () => {
  it('stand in one order: the added sets, then the sets of packs by their folder, whichever came first', async () => {
    serverStands()
    sets = { quay: SET, harbor: SET }
    await laySetsOfPacks(list(pack('quay')))
    await laySetsOfPacks(list(pack('harbor'), pack('quay')))
    expect(outside()).toEqual(['x-harbor: harbor look (pack harbor)', 'x-quay: quay look (pack quay)'])
    const giveBack = registerShapeTheme({ id: 'x-zz-added', name: 'Added later', description: '' }, { agent: AGENT })
    expect(outside()).toEqual(['x-zz-added: Added later', 'x-harbor: harbor look (pack harbor)', 'x-quay: quay look (pack quay)'])
    expect(shapeThemes().at(-1)?.id).toBe('classic')
    giveBack()
    expect(outside()).toEqual(['x-harbor: harbor look (pack harbor)', 'x-quay: quay look (pack quay)'])
    sets.pier = SET
    await laySetsOfPacks(list(pack('harbor'), pack('quay'), pack('pier')))
    expect(outside()).toEqual(['x-harbor: harbor look (pack harbor)', 'x-pier: pier look (pack pier)', 'x-quay: quay look (pack quay)'])
  })
})

describe('a pack whose set goes by an id that the shelf holds as an icon set', () => {
  it('brings no row while the shelf holds the id: added, switched off, offered or taken out', async () => {
    serverStands()
    sets = { harbor: SET }
    for (const hold of [() => setKnown([{ id: 'x-harbor', extension: added('x-harbor') }]), () => setKnown([{ id: 'x-harbor', extension: { ...added('x-harbor'), on: false } }]), () => setKnown([{ id: 'x-harbor', extension: { ...added('x-harbor'), accepted: false } }]), () => setKnown([], [{ id: 'x-harbor', kind: 'icons', name: 'Added', accepted: true }])]) {
      hold()
      await laySetsOfPacks(list(pack('harbor')))
      expect(outside()).toEqual([])
    }
    expect(asked).toEqual([])
    setKnown([])
    await laySetsOfPacks(list(pack('harbor')))
    expect(outside()).toEqual(['x-harbor: harbor look (pack harbor)'])
  })

  it('gives its set back the moment the shelf comes to hold the id, so that the added set is laid whole and stays when the row of the pack goes', async () => {
    serverStands()
    sets = { harbor: SET }
    await laySetsOfPacks(list(pack('harbor')))
    setKnown([{ id: 'x-harbor', extension: added('x-harbor') }])
    expect(isShapeTheme('x-harbor')).toBe(false)
    // The shelf's own taking lays the added set a tick later.
    const giveBack = registerShapeTheme({ id: 'x-harbor', name: 'Added', description: '' }, { agent: AGENT })
    await laySetsOfPacks(list(pack('harbor', { iconSet: undefined })))
    expect(outside()).toEqual(['x-harbor: Added'])
    expect(packArtwork('x-harbor/agent')).not.toBeNull()
    giveBack()
  })

  it('is not laid over an added set that came while its files were on their way', async () => {
    let answer: ((value: unknown) => void) | null = null
    vi.stubGlobal('fetch', () => new Promise((resolve) => (answer = resolve)))
    const laying = laySetsOfPacks(list(pack('harbor')))
    await vi.waitFor(() => expect(answer).not.toBeNull())
    setKnown([{ id: 'x-harbor', extension: added('x-harbor') }])
    const giveBack = registerShapeTheme({ id: 'x-harbor', name: 'Added', description: '' }, {})
    answer!({ ok: true, json: async () => ({ iconSet: SET }) })
    await laying
    expect(outside()).toEqual(['x-harbor: Added'])
    giveBack()
  })
})

describe('the name of a row of a pack', () => {
  it('shows the folder of the pack beside the name, so that a name written with a look-alike letter cannot pass for a set that ships', async () => {
    serverStands()
    sets = { slate2: SET }
    // "Slate" with the Cyrillic letter of code point 0x430 in the place of its "a".
    const alike = `Sl${String.fromCodePoint(0x430)}te`
    await laySetsOfPacks(list(pack('slate2', { name: alike })))
    expect(shapeThemes().find((theme) => theme.id === 'slate')?.name).toBe('Slate')
    expect(outside()).toEqual([`x-slate2: ${alike} (pack slate2)`])
  })

  it('shows 24 characters of the name at the most, and the folder whole', async () => {
    serverStands()
    sets = { 'a-folder-of-thirty-characters0': SET }
    await laySetsOfPacks(list(pack('a-folder-of-thirty-characters0', { name: 'A name of forty characters, to the last.' })))
    expect(outside()).toEqual([`x-a-folder-of-thirty-characters0: A name of forty charact${String.fromCodePoint(0x2026)} (pack a-folder-of-thirty-characters0)`])
  })
})
