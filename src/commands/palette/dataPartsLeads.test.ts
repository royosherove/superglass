// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { conceptById, CONCEPTS } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { libraryEntries, searchLibrary } from '../../ui/rail/library'
import { packGroups } from '../../ui/rail/packGroups'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { AS_LONG_AS_IT_TAKES, hintTypingsOf, leadsTo, ledElsewhere, ledInTheLibrary, typingsOf } from './packLeads'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * WHAT LED BEFORE THE PACK “DATA PARTS” CAME STILL LEADS. Every beginning of the names of its ten shapes, of every word of their hints and of
 * their everyday words, typed into the list of commands and into the Library. Walked on the real registry, in the classic and the simple UI, in
 * AI factory and in Basic, with the list opened for anything and by “/” to add a shape. A typing leads to its first row, or to the first row
 * that can run where the first is greyed; scattered letters alone lead to nothing.
 *
 * A command led for each whole name, “record”, “key” and “pointer”: it leads still, and the shape stands right under it, the first of the shapes.
 * So it is for “column” and “schema”. An older shape led for “index” and “query”: the shape of that name leads for the name typed whole, in
 * every list, and what begins the name leads where it led.
 * Where nothing led, the shape that says the words leads: “key family”, “primary key”, “pk”, “expiry”, “ledger”, “journal”.
 * “change stream” led to the command that changes the interface in the classic UI: it leads still where the list is opened for anything, and
 * the Change stream stands right under it. In the simple UI an Event stream led: the Change stream leads there, the Event stream right under
 * it. For “cdc” and “stream” an Event stream leads still, the Change stream right under it.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface outlives a test: every other file of the folder reads the classic UI's list.
afterEach(() => chooseShell('full'))

const c = (shape: string) => `insert.concept.${shape}`
const DATA_PARTS: readonly string[] = CONCEPTS.filter((spec) => spec.id.startsWith('data-parts-')).map((spec) => spec.id)
const nameOf = (shape: string): string => conceptById(shape)!.name.toLowerCase()
const STATES: readonly [Shell, ListState][] = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]
const DOORS: readonly [door: string, toAddAShape: boolean][] = [
  ['for anything', false],
  ['to add a shape', true],
]
/** The command that led for each whole name before the pack came, in AI factory and in Basic. */
const A_COMMAND_LED: Readonly<Record<string, Partial<Record<ListState, string>>>> = {
  record: { B0: 'factory.lens.record', BASIC: 'view.record' },
  key: { B0: 'help.singleKeys', BASIC: 'help.singleKeys' },
  pointer: { B0: 'tool.select', BASIC: 'tool.select' },
  column: { B0: 'arrange.shapes.right', BASIC: 'arrange.shapes.right' },
  schema: { B0: 'theme.schematic', BASIC: 'theme.schematic' },
}
/** The older shape that led for a whole name before the pack came, in every list: the shape of that name leads for it now. */
const AN_OLDER_SHAPE_LED: Readonly<Record<string, string>> = {
  index: c('memory-index'),
  query: c('aws-healthlake'),
}
/** The name of two words, with the command that led for it in the classic UI, where that command can run; in the simple UI an Event stream led. */
const A_COMMAND_LED_IN_THE_CLASSIC_UI: Readonly<Record<string, string>> = {
  'change stream': 'view.shell.lean',
}
/** The names that nothing led for before the pack came: the shape leads. */
const NO_ROW_LED: readonly string[] = ['expiry', 'ledger']
/** The everyday words of the three, and words of their hints, that led to an older row in every list: each leads there still. */
const STILL_LEADS: Readonly<Record<string, string>> = {
  item: c('task-item'),
  ite: c('task-item'),
  row: 'file.examples',
  // The name of a later shape has the word whole, and Azure Front Door only says it of itself.
  entry: c('abstract-guarded-entry-point'),
  ent: c('identity'),
  flag: c('feature-flag'),
  fla: c('feature-flag'),
  marker: 'file.settings',
  mark: 'edit.mark.sources',
  current: 'phase.start',
  curr: 'phase.start',
  family: 'theme.silhouettes',
  fam: 'theme.silhouettes',
  table: c('table'),
  store: 'file.save',
  document: 'file.export.pdf',
  such: c('llm-inference'),
  names: 'view.names',
  counts: c('cloudflare-ai-gateway'),
  version: 'file.saveAs',
  attribute: c('aws-res-dynamodb-attribute'),
  // An everyday word of the Schema: it stands above a service that only has the letters, inside “infrastructure”.
  structure: c('data-parts-schema'),
  definition: c('abstract-definition'),
  scan: c('security-scan'),
  ttl: 'layer.tick',
  ind: c('memory-index'),
  inde: c('memory-index'),
  sch: c('schedule'),
  que: c('queue'),
  quer: c('aws-healthlake'),
  led: c('failed-build'),
  value: c('aws-dynamodb'),
  columns: 'arrange.shapes.right',
  question: c('ask-person'),
  changes: c('dev-environment'),
  written: 'agent.ownShape',
  beside: 'suggest.switch',
  feed: 'flow.liveFeed',
  stream: c('event-stream'),
  stre: c('event-stream'),
  order: 'layer.reorderUp',
  happened: c('memory-consolidation'),
  whoever: c('on-call'),
  follows: c('ci-fixer-agent'),
  them: 'view.dive',
}
/** The typings that found nothing before the pack came, each with the shape that says them. */
const NOTHING_LED: Readonly<Record<string, string>> = {
  'key family': 'data-parts-key',
  'primary key': 'data-parts-key',
  primary: 'data-parts-key',
  expiry: 'data-parts-expiry',
  expir: 'data-parts-expiry',
  nobody: 'data-parts-expiry',
  ledger: 'data-parts-ledger',
  never: 'data-parts-ledger',
  altered: 'data-parts-ledger',
}
/** The everyday words of a file: they found nothing before the pack came. */
const EVERYDAY_WORDS: Readonly<Record<string, string>> = {
  pk: 'data-parts-key',
  partition: 'data-parts-key',
  'partition key': 'data-parts-key',
  lookup: 'data-parts-index',
  expires: 'data-parts-expiry',
  journal: 'data-parts-ledger',
}

describe.each(STATES)('the list of commands of the %s UI in the state %s, with the pack “Data parts”', (shell, state) => {
  const enterList = () => {
    chooseShell(shell)
    enter(state)
    return offered()
  }
  const leads = (typed: string, toAddAShape: boolean) => leadsTo(enterList(), typed, toAddAShape).to?.id
  const rows = (typed: string, toAddAShape: boolean) => listed(enterList(), typed, [], toAddAShape).map((row) => row.command.id)
  /** The classic UI's list in Basic reads everyday words of three letters or more. */
  const readsShortWords = !(shell === 'full' && state === 'BASIC')

  it('holds the ten shapes of the pack', () => {
    expect(DATA_PARTS).toEqual(['record', 'key', 'pointer', 'column', 'index', 'schema', 'query', 'expiry', 'ledger', 'change-stream'].map((part) => `data-parts-${part}`))
    expect(DATA_PARTS.map(nameOf).sort()).toEqual([...Object.keys(A_COMMAND_LED), ...Object.keys(AN_OLDER_SHAPE_LED), ...NO_ROW_LED, ...Object.keys(A_COMMAND_LED_IN_THE_CLASSIC_UI)].sort())
  })

  it('still leads with the command that led for a whole name, “record”, “key”, “pointer”, “column” and “schema”, where the list is opened for anything, and the shape stands right under it', () => {
    for (const name of Object.keys(A_COMMAND_LED)) expect(rows(name, false).slice(0, 2), name).toEqual([A_COMMAND_LED[name][state], c(`data-parts-${name}`)])
  })

  it.each(DOORS)('leads with the shape for a whole name that an older shape led for, an Index for “index” with the Memory index right under it and a Query for “query”, opened %s', (_door, toAddAShape) => {
    for (const name of Object.keys(AN_OLDER_SHAPE_LED)) expect(rows(name, toAddAShape)[0], name).toBe(c(`data-parts-${name}`))
    expect(rows('index', toAddAShape)[1]).toBe(AN_OLDER_SHAPE_LED.index)
    expect(rows('query', toAddAShape).slice(1, 4)).toContain(AN_OLDER_SHAPE_LED.query)
  })

  it.each(DOORS)('leads with the shape for a whole name that nothing led for, “expiry” and “ledger”, opened %s', (_door, toAddAShape) => {
    for (const name of NO_ROW_LED) expect(rows(name, toAddAShape)[0], name).toBe(c(`data-parts-${name}`))
  })

  it('still leads with the command that led for “change stream” in the classic UI where the list is opened for anything, the Change stream right under it; in the simple UI the Change stream leads and the Event stream that led stands right under it', () => {
    const led = A_COMMAND_LED_IN_THE_CLASSIC_UI['change stream']
    expect(rows('change stream', false).slice(0, 2)).toEqual(shell === 'full' ? [led, c('data-parts-change-stream')] : [c('data-parts-change-stream'), c('event-stream')])
  })

  it('leads with the Change stream for “change stream”, opened to add a shape, and on the way to the name with what led: an Event stream for “change str” in the simple UI', () => {
    expect(rows('change stream', true)[0]).toBe(c('data-parts-change-stream'))
    if (shell === 'lean') expect(DOORS.map(([, toAddAShape]) => leads('change str', toAddAShape))).toEqual([c('event-stream'), c('event-stream')])
  })

  it.each(DOORS)('still leads with an Event stream for “stream”, and for “cdc”, and the Change stream stands right under it, opened %s', (_door, toAddAShape) => {
    expect(rows('stream', toAddAShape).slice(0, 2)).toEqual([c('event-stream'), c('data-parts-change-stream')])
    expect(leads('cdc', toAddAShape)).toBe(c('event-stream'))
    const found = rows('cdc', toAddAShape)
    expect(found[found.indexOf(c('event-stream')) + 1]).toBe(c('data-parts-change-stream'))
  })

  it('lists each of the ten before every other shape for its whole name, opened to add a shape', () => {
    for (const shape of DATA_PARTS) expect(rows(nameOf(shape), true).filter((id) => id.startsWith('insert.concept.'))[0], shape).toBe(c(shape))
  })

  it.each(DOORS)('still leads where it led for the everyday words and for words of the hints, “item” to a Task item, “flag” to a Feature flag and “current” to the command that starts a phase among them, opened %s', (_door, toAddAShape) => {
    expect(Object.fromEntries(Object.keys(STILL_LEADS).map((word) => [word, leads(word, toAddAShape)]))).toEqual(STILL_LEADS)
  })

  it.each(DOORS)('finds each of the three by each of its everyday words that a hint says: a Record by “item”, “row” and “entry”, a Pointer by “current”, opened %s', (_door, toAddAShape) => {
    for (const word of ['item', 'row', 'entry']) expect(rows(word, toAddAShape), word).toContain(c('data-parts-record'))
    expect(rows('current', toAddAShape)).toContain(c('data-parts-pointer'))
  })

  it.each(DOORS)('leads to a Key for “key family” and “primary key”, which found nothing, opened %s', (_door, toAddAShape) => {
    expect(Object.fromEntries(Object.keys(NOTHING_LED).map((word) => [word, leads(word, toAddAShape)]))).toEqual(Object.fromEntries(Object.entries(NOTHING_LED).map(([word, shape]) => [word, c(shape)])))
  })

  it.each(DOORS)('leads to a Key for “partition key”, and for “pk” where everyday words of two letters are read, and finds a Pointer by “flag” and “marker”, opened %s', (_door, toAddAShape) => {
    expect(Object.fromEntries(Object.keys(EVERYDAY_WORDS).map((word) => [word, leads(word, toAddAShape)]))).toEqual(Object.fromEntries(Object.entries(EVERYDAY_WORDS).map(([word, shape]) => [word, readsShortWords || word.length > 2 ? c(shape) : undefined])))
    for (const word of ['flag', 'marker']) expect(rows(word, toAddAShape), word).toContain(c('data-parts-pointer'))
  })
})

const ofThePack = (command: Command): boolean => DATA_PARTS.map(c).includes(command.id)
/** Every other shape came before these ten: the list as it was holds them all. */
const nothingCameAfter = (): boolean => false
/** Every beginning of each name, of every word of the hints and of the everyday words, alone and after “key”. */
const ON_THE_WAY = [...new Set([...typingsOf(DATA_PARTS.map(nameOf)), ...hintTypingsOf(DATA_PARTS), ...typingsOf(['partition key', 'pk', 'flag', 'marker', 'key family', 'primary key', 'attribute', 'field', 'lookup', 'structure', 'definition', 'sql', 'scan', 'ttl', 'expires', 'journal', 'cdc', 'feed'])])]

/** The eight lists: each interface in AI factory and in Basic, opened for anything and then by “/”. */
const LISTS: ReadonlyArray<readonly [shell: Shell, state: ListState, afterTheKey: boolean]> = STATES.flatMap(([shell, state]) => DOORS.map(([, afterTheKey]) => [shell, state, afterTheKey] as const))

describe('the list of commands with the pack “Data parts”', () => {
  it.each(LISTS)('leads with one of the ten only where nothing led before and for “index”, “query” and, in the simple UI, “change stream” typed whole (the %s UI, %s, opened by “/”: %s)', (shell, state, afterTheKey) => {
    const anOlderShapeLed = { ...AN_OLDER_SHAPE_LED, ...(shell === 'lean' ? { 'change stream': c('event-stream') } : {}) }
    expect(ledElsewhere(ON_THE_WAY, ofThePack, shell, state, afterTheKey, nothingCameAfter)).toEqual(Object.entries(anOlderShapeLed).map(([name, older]) => `${name}: ${older} -> ${c(`data-parts-${name.replace(' ', '-')}`)}`))
  }, AS_LONG_AS_IT_TAKES)
})

/*
 * THE LIBRARY has no table of who steps aside. A shape of this pack leads there only for a word typed whole: its name or one of its everyday
 * words. A word that is only begun and a word of a hint stay with the shape that led before the pack came. Each whole typing for which an older
 * shape led is named here, with that shape. A Query engine led for “query”: it is of the pack “Data platforms”, which came later than the shapes
 * that this walk holds the Library to, so the walk does not name it; the row of the whole names holds that a Query leads there now.
 */
const MOVED_IN_THE_LIBRARY: Record<string, readonly string[]> = {
  'system-step': ['record'],
  'llm-gateway': ['key'],
  'memory-index': ['pointer', 'index'],
  table: ['column'],
  'domain-owner': ['schema'],
  'event-stream': ['change stream'],
}
/** What the Library led to on the way to the names of the three, for their everyday words and for words of their hints before the pack came: it leads there still. */
const LIBRARY_STILL_LEADS: Readonly<Record<string, string>> = {
  rec: 'system-step',
  recor: 'system-step',
  ke: 'chief-of-staff',
  poin: 'net-access-point',
  pointe: 'memory-index',
  item: 'task-item',
  ite: 'task-item',
  row: 'table',
  // The names of two later shapes have these words whole: Guarded entry point and, further down, Document parsing.
  entry: 'abstract-guarded-entry-point',
  ent: 'table',
  flag: 'feature-flag',
  fla: 'feature-flag',
  mark: 'threat-asset',
  table: 'table',
  store: 'database',
  document: 'abstract-document-parsing',
  such: 'llm-inference',
  names: 'abstract-slot',
  counts: 'cloudflare-ai-gateway',
  version: 'skill-registry',
  data: 'database',
  parts: 'integration-tests',
  col: 'table',
  colum: 'table',
  ind: 'memory-index',
  inde: 'memory-index',
  sch: 'schedule',
  schem: 'domain-owner',
  que: 'queue',
  quer: 'azure-sql-database',
  exp: 'strands-labs',
  definition: 'abstract-definition',
  sql: 'database',
  scan: 'security-scan',
  value: 'programs-environment-variable',
  columns: 'table',
  question: 'ask-person',
  chang: 'file-change',
  stream: 'event-stream',
  cdc: 'event-stream',
  changes: 'reviewer',
  feed: 'abstract-station-learn',
}

describe('the Library with the pack “Data parts”', () => {
  const found = (typed: string) => searchLibrary(libraryEntries(), typed)
  const leads = (typed: string): string | undefined => found(typed).entries[found(typed).best]?.id

  it('leads with one of the ten only where nothing led before and for the typings said, each with the older shape that led', () => {
    expect(ledInTheLibrary(ON_THE_WAY, (shape) => shape.startsWith('data-parts-'), nothingCameAfter)).toEqual(MOVED_IN_THE_LIBRARY)
  })

  it('leads to each of the ten for its whole name, and to a Key for “key family”, “primary key”, “partition key” and “pk”', () => {
    for (const shape of DATA_PARTS) expect(leads(nameOf(shape)), shape).toBe(shape)
    for (const typed of ['key family', 'primary key', 'partition key', 'pk']) expect(leads(typed), typed).toBe('data-parts-key')
  })

  it('leads to a later shape of the pack for an everyday word that nothing led for: a Column for “attribute” and “field”, an Index for “lookup”, a Schema for “structure”, an Expiry for “ttl” and “expires”, a Ledger for “journal”', () => {
    const led = { attribute: 'column', field: 'column', lookup: 'index', structure: 'schema', ttl: 'expiry', expires: 'expiry', journal: 'ledger' }
    for (const [typed, part] of Object.entries(led)) expect(leads(typed), typed).toBe(`data-parts-${part}`)
  })

  it('finds a Schema by “definition” and a Query by “sql” and “scan”, under the shape that led for each', () => {
    expect(found('definition').entries.map((entry) => entry.id)).toContain('data-parts-schema')
    for (const word of ['sql', 'scan']) expect(found(word).entries.map((entry) => entry.id), word).toContain('data-parts-query')
  })

  it('finds a Change stream by “cdc”, “changes” and “feed”, under the shape that led for each', () => {
    for (const word of ['cdc', 'changes', 'feed']) expect(found(word).entries.map((entry) => entry.id), word).toContain('data-parts-change-stream')
  })

  it('finds each of the three by each of its everyday words: a Record by “item”, “row” and “entry”, a Pointer by “flag”, “marker” and “current”', () => {
    for (const word of ['item', 'row', 'entry']) expect(found(word).entries.map((entry) => entry.id), word).toContain('data-parts-record')
    for (const word of ['flag', 'marker', 'current']) expect(found(word).entries.map((entry) => entry.id), word).toContain('data-parts-pointer')
  })

  it('still leads where it led on the way to the names, for the everyday words and for words of the hints', () => {
    expect(Object.fromEntries(Object.keys(LIBRARY_STILL_LEADS).map((word) => [word, leads(word)]))).toEqual(LIBRARY_STILL_LEADS)
  })

  it('shows the pack by pack right before “Data platforms”, with its ten shapes, which stand in Architecture by category', () => {
    const packs = packGroups()
    const at = packs.findIndex((pack) => pack.pack === 'data-parts')
    expect(packs.slice(at, at + 2).map((pack) => pack.group)).toEqual(['Data parts', 'Data platforms'])
    expect(packs[at].concepts.map((shape) => shape.id)).toEqual(DATA_PARTS)
    expect(libraryEntries().filter((entry) => DATA_PARTS.includes(entry.id)).map((entry) => entry.group)).toEqual(DATA_PARTS.map(() => 'Architecture'))
  })
})
