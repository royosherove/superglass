import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { registerAllCommands } from '../commands/defs'
import { getCommand } from '../commands/registry'
import { NAME } from '../name.mjs'
import { registerBuiltInKinds } from './builtInKinds'
import { kinds } from './kinds'
import { noteRow, registerNoteKind } from './testKind'
import { EXTRA_SHAPES, PACK_WAY, WHO_ADDS, ways } from './ways'

/** The one table of what a person can add of their own: the pack, then a row for every kind of the registry. */

const backs: (() => void)[] = []
beforeEach(() => registerBuiltInKinds())
afterEach(() => {
  while (backs.length > 0) backs.pop()!()
})

describe('the table of what can be added', () => {
  it('has four rows: the pack first, then the kinds in the order of the registry', () => {
    expect(ways().map((row) => row.id)).toEqual(['pack', ...kinds().map((kind) => kind.id)])
    expect(ways().map((row) => row.name)).toEqual(['Pack', 'View', 'Icon set', 'Rule'])
  })

  it('says of the pack what it brings and that it is installed, and no word of it says icon', () => {
    expect(PACK_WAY.about).toBe('New shapes, and pictures to place, in a folder that you install.')
    expect(PACK_WAY.page.heading).toBe('A pack')
    expect([PACK_WAY.name, PACK_WAY.about, PACK_WAY.page.heading, PACK_WAY.cannot].join(' ')).not.toMatch(/icon/i)
  })

  it('makes the row of a kind from the registry: its name, what it is and what a person says for one', () => {
    for (const kind of kinds()) {
      const row = ways().find((way) => way.id === kind.id)!
      expect([row.name, row.about, row.ask], kind.id).toEqual([kind.name, kind.about, kind.ask])
      expect([row.whoMakes, row.door, row.page.file], kind.id).toEqual(['chat', 'extend.manage', 'extensions.md'])
      expect(row.check, kind.id).toBe(`${NAME.command} extension try <file>`)
    }
  })

  it('gains a row by itself when a fourth kind is registered, and loses it when the kind is taken back', async () => {
    const before = ways().length
    backs.push(registerNoteKind())
    const row = ways()[ways().length - 1]
    expect(ways()).toHaveLength(before + 1)
    expect([row.id, row.name, row.about, row.ask, row.whoMakes, row.door]).toEqual(['note', noteRow.name, noteRow.about, noteRow.ask, 'chat', 'extend.manage'])
    // Its examples are the kind's own, by their names; a kind that ships none has none.
    expect(await row.examples()).toEqual(((await noteRow.examples?.()) ?? []).map((example) => example.name))
    backs.pop()!()
    expect(ways()).toHaveLength(before)
  })

  it('names for every row a door that is a command of the app', () => {
    registerAllCommands()
    for (const row of ways()) expect(getCommand(row.door), `${row.id}: ${row.door}`).toBeDefined()
    expect(PACK_WAY.door).toBe('settings.iconPacks')
  })

  it('says of the pack that an agent with a terminal or a hand makes it, never the chat', () => {
    expect(PACK_WAY.whoMakes).toBe('ownAgentOrHand')
    expect([PACK_WAY.check, PACK_WAY.page.file]).toEqual([`${NAME.command} pack check <folder>`, 'extend.md'])
    for (const said of [PACK_WAY.about, PACK_WAY.ask, PACK_WAY.whoAdds, PACK_WAY.cannot]) expect(said).not.toMatch(/\bchat\b/i)
  })

  it('fills every field of every row: a sentence ends with a full stop and no field is empty', () => {
    for (const row of ways()) {
      for (const said of [row.about, row.whoAdds, row.cannot]) expect(said, row.id).toMatch(/^[A-Z].*\.$/)
      for (const said of [row.id, row.name, row.ask, row.check, row.door, row.page.file, row.page.heading]) expect(said.trim(), row.id).not.toBe('')
    }
    expect(WHO_ADDS).toMatch(/^[A-Z].*\.$/)
  })

  it('lists the examples of a row by their names: the starter pack, and what each kind ships', async () => {
    expect(await PACK_WAY.examples()).toEqual(['hello'])
    const named = Object.fromEntries(await Promise.all(ways().map(async (row) => [row.id, await row.examples()] as const)))
    for (const kind of kinds()) expect(named[kind.id], kind.id).toEqual(((await kind.examples?.()) ?? []).map((example) => example.name))
    expect(named.view.length + named.icons.length + named.rule.length).toBe(5)
  })

  it('names a heading that the page of the kinds has', () => {
    const page = readFileSync(new URL('../../skills/superglass/extensions.md', import.meta.url), 'utf8')
    for (const row of ways().filter((way) => way.page.file === 'extensions.md')) expect(page, row.id).toContain(`\n## ${row.page.heading}\n`)
  })

  it('types the address of the extra shapes once, as an address that parses and is never fetched', () => {
    const address = new URL(EXTRA_SHAPES)
    expect([address.protocol, address.hostname, address.search, address.hash]).toEqual(['https:', 'github.com', '', ''])
    expect(address.pathname.split('/').filter(Boolean)).toHaveLength(2)
  })
})
