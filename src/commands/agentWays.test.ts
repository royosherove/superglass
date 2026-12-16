// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { AGENT_WAYS, agentWayOf } from '../api/agentWays'
import type { AgentWayTable } from '../api/agentWays'
import { OP_NAMES } from '../api/ops'
import type { OpName } from '../api/ops'
import { UI_ACTION_TYPES } from '../api/view'
import type { UiAction } from '../api/view'
import { registerEveryCommand } from './defs/everyCommand'
import { allCommands } from './registry'

/*
 * Every command of the app against the table of what an agent does in its place (src/api/agentWays.ts), over
 * the real registry: a command either has a row there, or its namespace is listed there as having none. The
 * commands that the page lays when it mounts are walked from a list here. The judgment is one pure function,
 * so each of its sentences is also seen on made-up ids.
 */

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

const TABLE = 'src/api/agentWays.ts'

/**
 * A command that adds a shape of a pack which a person copied is made from that person's folder while the app
 * runs, so the registry of a test has none: this made-up id stands for them.
 */
const COPIED_SHAPE = 'insert.concept.x-garden.rose'

/**
 * The commands that the page lays when it mounts, so the registry of a test has none: each id with the file
 * that types it, from the root of the repository.
 */
const LAID_BY_THE_PAGE: Readonly<Record<string, string>> = {
  'help.messages': 'src/ui/Toasts.tsx',
  'help.menuBar': 'src/ui/chrome/AppMenus.tsx',
  'view.shell.more': 'src/ui/lean/leanCommands.ts',
  'view.shell.bars': 'src/ui/lean/leanCommands.ts',
  'view.shell.keepSide': 'src/ui/lean/leanCommands.ts',
  'view.shell.keepUnder': 'src/ui/lean/leanCommands.ts',
}

/** The letters of an id before its first dot. */
const namespaceOf = (id: string): string => id.split('.')[0]

const noWay = (id: string): string =>
  `The command "${id}" has no way for an agent. Add a row for it in ${TABLE} that says one of: op (the operation of apply_ops that does it), view (the action on the person's view that does it), tool (the tool of the MCP server that does it), person (why it stays with the person: one of the four reasons there).`
const noCommand = (id: string): string => `The row "${id}" of ${TABLE} names no command. Remove the row, or name the command as it is now.`
const noCommandBegins = (start: string): string => `No command begins with "${start}". Remove that family from ${TABLE}, or write it as the ids begin now.`
const familyUnsaid = (start: string): string => `The family "${start}" of ${TABLE} has no row. Give it one, as a command has.`
const twice = (id: string): string => `"${id}" stands in two places of ${TABLE}: with a way, and with none. Keep one.`
const notAnOperation = (id: string, op: string): string => `The row "${id}" of ${TABLE} names "${op}", which is no operation of apply_ops. Operations: ${OP_NAMES.join(', ')}.`
const notAnAction = (id: string, view: string): string => `The row "${id}" of ${TABLE} names "${view}", which is no action on the person's view. Actions: ${UI_ACTION_TYPES.join(', ')}.`
const rowOfUnclassed = (id: string): string =>
  `The row "${id}" of ${TABLE} is of the namespace "${namespaceOf(id)}", which the same file lists as having no rows. Take the namespace off that list, or remove the row.`
const notTyped = (id: string, file: string): string => `The file ${file} no longer types the command "${id}". Name the command and its file as they are now, in the list of the commands that the page lays.`
const noSuchNamespace = (name: string): string => `No command is of the namespace "${name}". Take it off the list of namespaces with no rows in ${TABLE}.`

/** Everything that is wrong between the ids of the commands and a table, one sentence each. */
function faultsOf(ids: readonly string[], table: AgentWayTable): string[] {
  const commands = new Set(ids)
  const unclassed = new Set(table.unclassed)
  const keys = [...Object.keys(table.ways), ...Object.keys(table.owed)]
  return [
    ...ids.filter((id) => !unclassed.has(namespaceOf(id)) && agentWayOf(id, table) === undefined).map(noWay),
    ...keys.filter((key) => !table.families.includes(key) && !commands.has(key)).map(noCommand),
    ...table.families.filter((start) => !ids.some((id) => id.startsWith(start))).map(noCommandBegins),
    ...table.families.filter((start) => !keys.includes(start)).map(familyUnsaid),
    ...Object.keys(table.ways).filter((key) => Object.hasOwn(table.owed, key)).map(twice),
    ...Object.entries(table.ways).flatMap(([key, way]) => [
      ...('op' in way && !OP_NAMES.includes(way.op) ? [notAnOperation(key, way.op)] : []),
      ...('view' in way && !(UI_ACTION_TYPES as readonly string[]).includes(way.view) ? [notAnAction(key, way.view)] : []),
    ]),
    ...keys.filter((key) => unclassed.has(namespaceOf(key))).map(rowOfUnclassed),
    ...table.unclassed.filter((name) => !ids.some((id) => namespaceOf(id) === name)).map(noSuchNamespace),
  ]
}

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

describe('every command of the app', () => {
  it('has a way for an agent or a reason why it stays with the person, or is of a namespace listed as having no rows', () => {
    expect(faultsOf([...allCommands().map((command) => command.id), COPIED_SHAPE, ...Object.keys(LAID_BY_THE_PAGE)], AGENT_WAYS)).toEqual([])
  })

  it('that the page lays when it mounts is still typed in the file that lays it', () => {
    const gone = Object.entries(LAID_BY_THE_PAGE).filter(([id, file]) => !readFileSync(file, 'utf8').includes(`id: '${id}'`))
    expect(gone.map(([id, file]) => notTyped(id, file))).toEqual([])
  })

  it('that adds a shape of a copied pack has no way for an agent, by a family of its own', () => {
    expect(agentWayOf(COPIED_SHAPE)).toEqual({ owed: 'packShape' })
    expect(agentWayOf('insert.concept.agent')).toEqual({ op: 'addShape' })
  })
})

describe('the judgment, on made-up commands', () => {
  const IDS = ['edit.example', 'edit.other', 'insert.thing.one', 'insert.thing.own-two', 'view.top']
  const SOUND: AgentWayTable = {
    ways: { 'edit.example': { op: 'updateShape' }, 'insert.thing.': { op: 'addShape' } },
    owed: { 'edit.other': 'copy', 'insert.thing.own-': 'packShape' },
    families: ['insert.thing.', 'insert.thing.own-'],
    unclassed: ['view'],
  }
  const withWays = (ways: AgentWayTable['ways']): AgentWayTable => ({ ...SOUND, ways: { ...SOUND.ways, ...ways } })

  it('finds nothing wrong where every command has its row', () => {
    expect(faultsOf(IDS, SOUND)).toEqual([])
  })

  it('names every command that has no row, and says what a row can say', () => {
    expect(faultsOf([...IDS, 'edit.new', 'edit.newer'], SOUND)).toEqual([noWay('edit.new'), noWay('edit.newer')])
    expect(noWay('edit.new')).toContain('one of: op (the operation of apply_ops that does it), view (')
  })

  it('names a command of a namespace that is nowhere in the table', () => {
    expect(faultsOf([...IDS, 'other.thing'], SOUND)).toEqual([noWay('other.thing')])
  })

  it('names a row, with a way or with none, that no command bears', () => {
    expect(faultsOf(IDS, withWays({ 'edit.gone': { view: 'select' } }))).toEqual([noCommand('edit.gone')])
    expect(faultsOf(IDS, { ...SOUND, owed: { ...SOUND.owed, 'edit.left': 'align' } })).toEqual([noCommand('edit.left')])
  })

  it('names a family that no command begins with, and one that has no row', () => {
    expect(faultsOf(['edit.example', 'edit.other', 'view.top'], SOUND)).toEqual([noCommandBegins('insert.thing.'), noCommandBegins('insert.thing.own-')])
    expect(faultsOf([...IDS, 'edit.more.one'], { ...SOUND, families: [...SOUND.families, 'edit.more.'] })).toEqual([noWay('edit.more.one'), familyUnsaid('edit.more.')])
  })

  it('names an operation and an action that are none', () => {
    expect(faultsOf(IDS, withWays({ 'edit.example': { op: 'paintShape' as OpName } }))).toEqual([notAnOperation('edit.example', 'paintShape')])
    expect(faultsOf(IDS, withWays({ 'edit.example': { view: 'wave' as UiAction['type'] } }))).toEqual([notAnAction('edit.example', 'wave')])
  })

  it('names an id that stands with a way and with none', () => {
    expect(faultsOf(IDS, withWays({ 'edit.other': { op: 'updateShape' } }))).toEqual([twice('edit.other')])
  })

  it('names a row of a namespace that is listed as having no rows, and a listed namespace that no command is of', () => {
    expect(faultsOf(IDS, withWays({ 'view.top': { view: 'view' } }))).toEqual([rowOfUnclassed('view.top')])
    expect(faultsOf(IDS, { ...SOUND, unclassed: ['view', 'gone'] })).toEqual([noSuchNamespace('gone')])
  })

  it('answers by the id itself before a family, and by the longest family', () => {
    const table = withWays({ 'insert.thing.one': { tool: 'get_catalogue', chat: true } })
    expect(agentWayOf('insert.thing.one', table)).toEqual({ tool: 'get_catalogue', chat: true })
    expect(agentWayOf('insert.thing.three', table)).toEqual({ op: 'addShape' })
    expect(agentWayOf('insert.thing.own-two', table)).toEqual({ owed: 'packShape' })
    expect(agentWayOf('edit.unknown', table)).toBeUndefined()
  })
})
