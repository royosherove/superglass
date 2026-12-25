import { describe, expect, it } from 'vitest'
import { findPack, listPacks } from '../cli/commands/catalogue'
import { cardOfRow, copiedPackForTools, PACK_LIST_MOST, PACK_WORDS_ARE_DATA, packsWithoutSentence } from '../src/api/copiedPackPage'
import { PACK_LIMITS, PACK_ROWS_MOST } from '../src/extend/packs/manifest'
import type { PackRow } from '../src/extend/packs/manifest'
import { YOUR_PACKS } from '../src/extend/packs/yourPacks'
import { packsText, packText } from './text'

/** What get_catalogue says of the packs that a person installed: the block after the packs of the app, and the page of one. */

const row = (id: string, over: Partial<PackRow> = {}): PackRow => ({ id, name: id, about: `What ${id} holds.`, release: '', from: null, mark: 'm', icons: [], shapes: [], left: [], faults: [], ...over })
const yours = (...packs: PackRow[]): { folder: string; packs: PackRow[]; left: string[]; unread: null } => ({ folder: 'packs', packs, left: [], unread: null })

describe('the packs of a workspace in the texts of get_catalogue', () => {
  it('says them after the icon sets of the app, under the heading of Settings, and says the packs of the app as before', () => {
    const today = packsText(listPacks())
    expect(today).not.toContain(YOUR_PACKS)
    expect(packsText({ ...listPacks(), yours: yours(row('band', { name: 'Band' }), row('c4')) })).toBe(
      [
        today,
        '',
        YOUR_PACKS,
        PACK_WORDS_ARE_DATA,
        '- "band": "Band", 0 shapes and 0 pictures. "What band holds."',
        '- "c4": "c4", 0 shapes and 0 pictures. "What c4 holds." Asked for by this name, the page is the one of the pack c4 that comes with the app.',
        'Ask again with the id of one, the first word in quotation marks of its line, as "pack" to read its page.',
      ].join('\n'),
    )
  })

  it('names the shape theme that the icon set of an installed pack is, in the list, and the operation that takes it on the page', () => {
    const band = row('band', { name: 'Band', iconSet: '1 picture of its own, 189 from its grammar.' })
    expect(packsText({ ...listPacks(), yours: yours(band) })).toContain('\n- "band": "Band", 0 shapes and 0 pictures. Its icon set is the shape theme x-band. "What band holds."\n')
    expect(packText({ yours: { card: cardOfRow(band), shapes: [] } })).toContain('Its icon set is the shape theme x-band: the operation setSettings with that id as its shapeTheme puts a drawing in it')
  })

  it('says in one sentence that the packs of the workspace could not be read, after the packs of the app', () => {
    expect(packsText({ ...listPacks(), yoursNotRead: true })).toBe(`${packsText(listPacks())}\n\nThe packs installed in this workspace could not be read.`)
  })

  it('answers the page of an installed pack, and of one whose page was not handed what the list says of it', () => {
    const installed = { card: cardOfRow(row('band', { name: 'Band' })), shapes: [] }
    expect(packText({ yours: installed })).toBe(copiedPackForTools(installed))
    expect(packText({ yours: installed, pageNotRead: true })).toBe(`${copiedPackForTools(installed)}\n\nThe page of this pack could not be read: this is what the list says of it.`)
  })

  it('refuses nothing where the server does not hand the packs: no server answers, or one of an older build that has no address for a page', async () => {
    const unreachable = async (): Promise<never> => {
      throw new Error('no server')
    }
    const notFound = async (): Promise<{ status: number; body: unknown }> => ({ status: 404, body: { error: 'There is no such address.' } })
    for (const from of [unreachable, notFound]) {
      expect(await listPacks(from)).toEqual({ ...listPacks(), yoursNotRead: true })
      expect(await findPack('c4', from)).toEqual(findPack('c4'))
      await expect(findPack('band', from)).rejects.toThrow(/^No pack that comes with the app is called "band"\. Packs of shapes: abstract, .*\. Icon sets: [a-z, -]+\.$/)
    }
    const asked: string[] = []
    const older = async (address: string): Promise<{ status: number; body: unknown }> => {
      asked.push(address)
      return address === '/api/packs' ? { status: 200, body: yours(row('band', { name: 'Band' }), row('a b')) } : notFound()
    }
    expect(await findPack('band', older)).toEqual({ yours: { card: cardOfRow(row('band', { name: 'Band' })), shapes: [] }, pageNotRead: true })
    await findPack('a b', older)
    await expect(findPack('band/../a b', older)).rejects.toThrow(/Your packs: "band", "a b"\.$/)
    expect(asked).toEqual(['/api/packs', '/api/packs/band/page', '/api/packs', '/api/packs/a%20b/page', '/api/packs'])
  })

  it('takes a list or a page of another form than this build reads for not handed, and says what it can', async () => {
    const { shapes: _none, ...rowOfAnOlderBuild } = row('band')
    const olderRows = async (): Promise<{ status: number; body: unknown }> => ({ status: 200, body: { folder: 'packs', packs: [rowOfAnOlderBuild], left: [], unread: null } })
    expect(await listPacks(olderRows)).toEqual({ ...listPacks(), yoursNotRead: true })
    const { faults: _gone, ...cardOfAnotherForm } = cardOfRow(row('band'))
    const otherPage = async (address: string): Promise<{ status: number; body: unknown }> => ({ status: 200, body: address === '/api/packs' ? yours(row('band')) : { card: cardOfAnotherForm, shapes: [] } })
    expect(await findPack('band', otherPage)).toEqual({ yours: { card: cardOfRow(row('band')), shapes: [] }, pageNotRead: true })
  })

  it('takes a list or a page that holds another thing where this build reads a text for not handed too, and says what it can', async () => {
    const listed = { card: cardOfRow(row('band')), shapes: [] }
    const said = `${copiedPackForTools(listed)}\n\nThe page of this pack could not be read: this is what the list says of it.`
    const noText = [7, null, ['a list'], { an: 'object' }]
    const cards = ['author', 'license', 'use', 'together'].flatMap((key) => noText.map((value) => ({ [key]: value })))
    const lists = ['left', 'notes', 'faults'].flatMap((key) => [{ [key]: [7] }, { [key]: ['a text', null] }])
    for (const over of [...cards, ...lists, { samples: [7] }, { samples: [{ id: 'one', name: 7 }] }, { samples: [{ id: 7, name: 'One' }] }]) {
      const from = async (address: string): Promise<{ status: number; body: unknown }> => ({ status: 200, body: address === '/api/packs' ? yours(row('band')) : { card: { ...listed.card, ...over }, shapes: [] } })
      expect(packText(await findPack('band', from)), JSON.stringify(over)).toBe(said)
    }
    for (const over of ['icons', 'shapes', 'left', 'faults'].flatMap((key) => [{ [key]: [7] }, { [key]: ['a text', null] }])) {
      const from = async (): Promise<{ status: number; body: unknown }> => ({ status: 200, body: yours({ ...row('band'), ...over }) })
      expect(packsText(await listPacks(from)), JSON.stringify(over)).toBe(`${packsText(listPacks())}\n\nThe packs installed in this workspace could not be read.`)
    }
    // What a pack need not say is not there, and the answer is taken.
    const whole = { card: { ...listed.card, author: 'Four friends', samples: [{ id: 'one', name: 'One' }], left: ['a text'] }, shapes: [] }
    const taken = async (address: string): Promise<{ status: number; body: unknown }> => ({ status: 200, body: address === '/api/packs' ? yours(row('band')) : whole })
    expect(await findPack('band', taken)).toEqual({ yours: whole })
  })

  it('holds the list of forty packs that a function hands, with sentences of why at their bound in fillers, inside its bound, and the page of the last short row, asked for by the id of its line, says its sentence of why', async () => {
    const filler = String.fromCodePoint(0x115f)
    const packs = Array.from({ length: PACK_ROWS_MOST }, (_, at) => row(`ferry${at}`, { name: `Ferry ${at}`, faults: [`Why${at} ${filler.repeat(PACK_LIMITS.sentence - 8)}`] }))
    const from = async (address: string): Promise<{ status: number; body: unknown }> => {
      const asked = packs.find((pack) => address === `/api/packs/${pack.id}/page`)
      return { status: 200, body: asked ? { card: cardOfRow(asked), shapes: [] } : yours(...packs) }
    }
    const text = packsText(await listPacks(from))
    const lines = text.slice(text.indexOf(YOUR_PACKS)).split('\n')
    expect(lines.join('\n').length).toBeLessThanOrEqual(PACK_LIST_MOST)
    expect(lines.at(-1)).toBe('Ask again with the id of one, the first word in quotation marks of its line, as "pack" to read its page.')
    expect(lines.filter((line) => line.startsWith('- "'))).toHaveLength(PACK_ROWS_MOST)
    const short = lines.filter((line) => line.endsWith('. Not read.'))
    expect(lines.indexOf(packsWithoutSentence(short.length))).toBe(lines.indexOf(short[0]) - 1)
    const last = PACK_ROWS_MOST - 1
    const id = /^- "([^"]*)"/.exec(short.at(-1) ?? '')?.[1] ?? ''
    expect(id).toBe(`ferry${last}`)
    expect(short.at(-1)).not.toContain(`Why${last}`)
    expect(packText(await findPack(id, from))).toContain(`${PACK_WORDS_ARE_DATA}\n- "${id}": "Ferry ${last}". Not read: Why${last} \\u115f`)
  })
})
