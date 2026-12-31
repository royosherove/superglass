// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { conceptById, CONCEPTS } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { libraryEntries, searchLibrary } from '../../ui/rail/library'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { AS_LONG_AS_IT_TAKES, hintTypingsOf, leadsTo, ledElsewhere, ledInTheLibrary, typingsOf } from './packLeads'
import { enter, offered } from './tableStates'

/*
 * WHAT LED BEFORE THE PACK “THREAT MODELLING” CAME STILL LEADS, BUT FOR THE WORDS THAT NAME ONE OF ITS SHAPES. Every beginning of the names and the labels
 * of its fourteen shapes, their everyday words and every beginning of every word of their hints, typed into the list of commands and into the Library.
 * Walked on the real registry, in the classic and the simple UI, in AI factory and in Basic, with the list opened for anything and by “/” to add a
 * shape. A typing leads to its first row, or to the first row that can run where the first is greyed; scattered letters alone lead to nothing.
 *
 * A whole name leads to its shape, and so do the word that names it (“asset”, “attack”, “stride”), the pack's own word “threat”, “trust” for the Trust boundary and an everyday word of its own
 * (“dfd”, “attacker”, “safeguard”, “subprocess”). “actor” and “entity” are words of two names, and lead to the Threat actor and the
 * External entity. “process” and “data store” typed whole lead where they led, and so do “step”, “external”, “control”, “security”, “mark” and “model”, and “and”, “or”, “node”, “store” and “gate”; “legend” leads to the command that led for it in AI factory.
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
const THREAT: readonly string[] = CONCEPTS.filter((spec) => spec.id.startsWith('threat-')).map((spec) => spec.id)
const nameOf = (shape: string): string => conceptById(shape)!.name.toLowerCase()
const labelOf = (shape: string): string => conceptById(shape)!.label.toLowerCase()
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
/** The word that names a shape of the pack, or a word of its hint: it leads to the shape in every list. “threat” is the pack's own word. */
const NAMED_BY: readonly [typed: string, shape: string][] = [
  ['asset', 'threat-asset'],
  ['attack', 'threat-step'],
  ['threat', 'threat-actor'],
  ['attacker', 'threat-actor'],
  // The end of the name of the Trust boundary line: nothing led for the two words together.
  ['boundary line', 'threat-trust-line'],
  // The word of the STRIDE mark, which begins its name: nothing led for it.
  ['stride', 'threat-stride'],
]
/** The everyday words of a shape of the pack: each leads to its shape. */
const EVERYDAY_WORDS: readonly [typed: string, shape: string][] = [
  ['dfd', 'threat-process'],
  ['interactor', 'threat-external-entity'],
  ['modelling', 'threat-external-entity'],
  ['adversary', 'threat-actor'],
  ['countermeasure', 'threat-control'],
  ['safeguard', 'threat-control'],
  ['subprocess', 'threat-multi-process'],
  ['dmz', 'threat-trust-boundary'],
  ['perimeter', 'threat-trust-boundary'],
  ['privilege', 'threat-trust-boundary'],
  ['pfd', 'threat-trust-line'],
  ['divider', 'threat-trust-line'],
]
/** An everyday word of one shape that the hint of another says too: in the classic UI's list in Basic the shape with the hint leads for it. */
const SAID_BY_A_HINT: Readonly<Record<string, string | undefined>> = { privilege: c('threat-stride') }
/** The words near the names of the fourteen that led to an older row in every list: each leads there still. */
const STILL_LEADS: Readonly<Record<string, string>> = {
  'data store': 'insert.cylinder',
  step: c('step'),
  external: c('external'),
  control: c('source-control'),
  security: c('security-scan'),
  mark: 'edit.mark.sources',
  model: c('model'),
  and: c('traces'),
  or: c('mcp-server'),
  node: 'insert.roundedBox',
  store: 'file.save',
  gate: c('approval-gate'),
  // Two words of the name of the Trust boundary line, each typed alone (“trust” has a row of its own).
  boundary: c('boundary'),
  line: 'tool.connect',
}

describe.each(STATES)('the list of commands of the %s UI in the state %s, with the pack “Threat modelling”', (shell, state) => {
  const enterList = () => {
    chooseShell(shell)
    enter(state)
    return offered()
  }
  const leads = (typed: string, toAddAShape: boolean) => leadsTo(enterList(), typed, toAddAShape).to?.id
  // The classic UI's list in Basic has a shape that only an everyday word finds under the rows that hold the word themselves.
  const everydayWordsLead = !(shell === 'full' && state === 'BASIC')

  it('holds the fourteen shapes of the pack', () => {
    expect(THREAT).toHaveLength(14)
  })

  it.each(DOORS)('leads to each of the fourteen for its whole name, opened %s', (_door, toAddAShape) => {
    for (const shape of THREAT) expect(leads(nameOf(shape), toAddAShape), shape).toBe(c(shape))
  })

  it.each(DOORS)('still leads where it led for the words near the names of the fourteen, “process”, “data store”, “step”, “external”, “and”, “or”, “node” and “store” among them, opened %s', (_door, toAddAShape) => {
    expect(Object.fromEntries(Object.keys(STILL_LEADS).map((word) => [word, leads(word, toAddAShape)]))).toEqual(STILL_LEADS)
  })

  it.each(DOORS)('leads to the Trust boundary for “trust”, its word, for its whole name and on the way to both (“tru”, “trus”, “trust b”), and still to AWS Trusted Advisor for “trusted”, opened %s', (_door, toAddAShape) => {
    for (const typed of ['tru', 'trus', 'trust', 'trust b', 'trust boundary']) expect(leads(typed, toAddAShape), typed).toBe(c('threat-trust-boundary'))
    expect(leads('trusted', toAddAShape)).toBe(c('aws-trusted-advisor'))
  })

  it.each(DOORS)('still leads to Process of the pack Files and programs for “process” where a shape led for it, and to the command that led for it in Basic, opened %s', (_door, toAddAShape) => {
    expect(leads('process', toAddAShape)).toBe(state === 'BASIC' && !toAddAShape ? 'flow.counters' : c('programs-process'))
  })

  it.each(DOORS)('still leads to the command that led for “legend” in AI factory, and to the legend of the pack in Basic, where nothing led, opened %s', (_door, toAddAShape) => {
    expect(leads('legend', toAddAShape)).toBe(state === 'BASIC' ? c('threat-legend') : 'factory.lens.none')
  })

  it.each(DOORS)('leads to a shape of the pack for the word that names it or an everyday word of its own: “asset”, “attack”, “threat”, “dfd”, “attacker”, “safeguard”, opened %s', (_door, toAddAShape) => {
    for (const [typed, shape] of NAMED_BY) expect(leads(typed, toAddAShape), typed).toBe(c(shape))
    for (const [typed, shape] of EVERYDAY_WORDS) expect(leads(typed, toAddAShape), typed).toBe((everydayWordsLead ? undefined : SAID_BY_A_HINT[typed]) ?? c(shape))
  })
})

const ofThePack = (command: Command): boolean => THREAT.map(c).includes(command.id)
/** Every other shape came before these fourteen: the list as it was holds them all. */
const nothingCameAfter = (): boolean => false
/** The commands that write a drawing in another notation came after these fourteen. */
const aNotation = (command: Command): boolean => command.id.startsWith('notation.')
const EVERYDAY = THREAT.flatMap((shape) => (conceptById(shape)?.words ?? '').split(' ').filter((word) => word !== ''))
/** Every beginning of each name and each label, and of each of their later words alone (“actor mark”, “mark”), the everyday words whole, and every beginning of every word of the hints. */
const ON_THE_WAY = [...new Set([...typingsOf(THREAT.flatMap((shape) => [nameOf(shape), labelOf(shape)])), ...EVERYDAY, ...hintTypingsOf(THREAT)])]

/** The eight lists: each interface in AI factory and in Basic, opened for anything and then by “/”. */
const LISTS: ReadonlyArray<readonly [shell: Shell, state: ListState, afterTheKey: boolean]> = STATES.flatMap(([shell, state]) => DOORS.map(([, afterTheKey]) => [shell, state, afterTheKey] as const))
const moved = (typed: string, was: string, shape: string): string => `${typed}: ${c(was)} -> ${c(`threat-${shape}`)}`
// “asset” names the Asset mark and “attack” the Attack step: a resource type and a service of AWS, found by a word of theirs, led for them.
const NAMED = [moved('asset', 'aws-res-iot-sitewise-asset', 'asset'), moved('asset m', 'aws-res-iot-sitewise-asset-model', 'asset'), moved('attack', 'aws-shield', 'step'), moved('attack s', 'aws-shield', 'step')]
// “threat” is the pack's own word: services of AWS that are found by it led for it and for what is typed after it.
const THE_PACKS_WORD = [moved('threat', 'aws-guardduty', 'actor'), ...['threat a', 'threat ac', 'threat act'].map((typed) => moved(typed, 'aws-continuum-threats', 'actor')), moved('threat m', 'aws-continuum-threats', 'legend')]
// On the way to “actor mark”, the end of the name of the Threat actor mark: a shape that is found by letters of “Factory benchmark” led for it. Typed whole, its words
// stand above those letters.
const ACTOR_MARK = [moved('actor mar', 'open-factory-benchmark', 'actor')]
// “entity” and “actor” are words of the names External entity and Threat actor. A service of AWS has the first in its name; the second is said of the User.
const ENTITY = moved('entity', 'aws-entity-resolution', 'external-entity')
const ACTOR = moved('actor', 'user', 'actor')
/** What the two add to each of the eight lists: an everyday word finds no row of the classic UI's list in Basic. */
const OF_THE_WORDS: readonly (readonly string[])[] = [[ENTITY, ACTOR], [ENTITY, ACTOR], [ENTITY], [ENTITY], [ENTITY, ACTOR], [ENTITY, ACTOR], [ENTITY, ACTOR], [ENTITY, ACTOR]]
/** What every list says, in AI factory as in Basic. */
const IN_EVERY_LIST = [...NAMED, ...THE_PACKS_WORD, ...ACTOR_MARK]
// “and node” and “or node” are the whole names of the two nodes of an attack tree: the Rounded box, found by “node”, led for them.
const AND_NODE = 'and node: insert.roundedBox -> insert.concept.threat-and'
const OR_NODE = 'or node: insert.roundedBox -> insert.concept.threat-or'
// After “/” a shape whose name is begun takes the row: “an” begins “AND node”, and a service of AWS that is found by letters inside its name led for it.
const AN = moved('an', 'aws-bedrock-anthropic-claude', 'and')
/** What the two nodes add to each of the eight lists: where a row is not said, the node led there by the list's own rule for a name that is begun. */
const OF_THE_NODES: readonly (readonly string[])[] = [[AND_NODE, OR_NODE], [OR_NODE, AN], [AND_NODE, OR_NODE], [OR_NODE, AN], [AND_NODE, OR_NODE], [AND_NODE, OR_NODE, AN], [AND_NODE, OR_NODE], [AND_NODE, OR_NODE, AN]]
// “trust” is the word of the Trust boundary and the Trust boundary line, whose names begin with it: typed whole it leads with the Trust boundary. On
// the way to it both stand behind, and the command that selects the flows across a boundary, found by “trust” too, stands first, greyed until a
// boundary is selected: a shape that stands behind stands right under what leads, so the Trust boundary is the first row that can run.
const TRUST = [moved('tru', 'c4-infrastructure-node', 'trust-boundary'), ...['trus', 'trust', 'trust b'].map((typed) => moved(typed, 'aws-trusted-advisor', 'trust-boundary'))]
/** What the two boundaries add to each of the eight lists: nothing in the classic UI's list opened by “/”, where the walk names no older row for these typings. */
const OF_THE_BOUNDARIES: readonly (readonly string[])[] = [TRUST, [], TRUST, [], TRUST, TRUST, TRUST, TRUST]
/** What is said of each of the eight lists, in the order of `LISTS`. */
/** In Basic the legend of the pack is the first row that Enter runs for “legend”: the command that adds a legend of the lines came after it and steps aside for it. */
const LEGEND_OF_THE_LINES = 'legend: insert.legend -> insert.concept.threat-legend'
const OF_THE_LEGEND: readonly (readonly string[])[] = [[], [], [LEGEND_OF_THE_LINES], [LEGEND_OF_THE_LINES], [], [], [LEGEND_OF_THE_LINES], [LEGEND_OF_THE_LINES]]
const SAID_OF: readonly (readonly string[])[] = OF_THE_NODES.map((nodes, at) => [...IN_EVERY_LIST, ...OF_THE_WORDS[at], ...nodes, ...OF_THE_BOUNDARIES[at], ...OF_THE_LEGEND[at]])

describe('the list of commands with the pack “Threat modelling”', () => {
  it.each(LISTS.map((list, at) => [...list, at] as const))('leads with one of the fourteen only where nothing led before and for the typings said (the %s UI, %s, opened by “/”: %s)', (shell, state, afterTheKey, at) => {
    expect(ledElsewhere(ON_THE_WAY, ofThePack, shell, state, afterTheKey, aNotation).sort()).toEqual([...SAID_OF[at]].sort())
  }, AS_LONG_AS_IT_TAKES)
})

/*
 * THE LIBRARY has no table of who steps aside. A shape of this pack leads there only for a word typed whole: its name, a word of its name or of its
 * label, or one of its everyday words (`searchLibrary`). A word that is only begun and a word of a hint stay with the shape that led before the pack
 * came, and so does a word of a longer name that an older shape has among its everyday words (“actor” is User, “entity” is Table). Each whole typing
 * for which an older shape led is named here, with that shape.
 */
const MOVED_IN_THE_LIBRARY: Record<string, readonly string[]> = {
  'file-context': ['mark'],
  'cloudflare-magic-transit': ['attack'],
  'agent-session': ['model process'],
  // Said of the Library without the pack “Files and programs”, as every walk reads it: in the Library as it is, Process of that pack leads for “process” (the last row).
  'step': ['process'],
}
/**
 * The whole typings that the shapes with a drawing of their own take in the Library by the rule above: “and” is the whole label of the AND node,
 * “or node” the whole name of the OR node. “store” stays with the Database, which has it among its everyday words.
 */
const MOVED_BY_THE_DRAWN: Record<string, readonly string[]> = {
  steering: ['and'],
  'c4-deployment-node': ['or node'],
}
/** What the Library led to for the plain words near the names of the fourteen before the pack came: it leads there still. */
const LIBRARY_STILL_LEADS: Readonly<Record<string, string>> = {
  process: 'programs-process',
  'data store': 'database',
  step: 'step',
  external: 'external',
  control: 'source-control',
  security: 'security-scan',
  model: 'embedding-model',
  actor: 'user',
  entity: 'table',
  data: 'database',
  store: 'database',
  or: 'orchestrator',
  node: 'c4-infrastructure-node',
  gate: 'llm-gateway',
  // “line” is a word of the name of the Trust boundary line and an everyday word of Terminal agent (“command line”).
  line: 'terminal-agent',
}

describe('the Library with the pack “Threat modelling”', () => {
  const leads = (typed: string): string | undefined => {
    const found = searchLibrary(libraryEntries(), typed)
    return found.entries[found.best]?.id
  }

  it('leads with one of the fourteen only where nothing led before and for the typings said, each with the older shape that led', () => {
    expect(ledInTheLibrary(ON_THE_WAY, (shape) => shape.startsWith('threat-'), nothingCameAfter)).toEqual({ ...MOVED_IN_THE_LIBRARY, ...MOVED_BY_THE_DRAWN })
  })

  it('leads to each of the fourteen for its whole name', () => {
    for (const shape of THREAT) expect(leads(nameOf(shape)), shape).toBe(shape)
  })

  it('leads to the STRIDE mark for “stride”, the word that begins its name, and still to the Trust boundary for “privilege”, a word of the hint of the mark', () => {
    expect([leads('stride'), leads('privilege')]).toEqual(['threat-stride', 'threat-trust-boundary'])
  })

  it('still leads where it led for “process” and “data store” typed whole, and for “step”, “external”, “control”, “security”, “model”, “actor”, “entity”, “data”, “store”, “or”, “node”, “gate” and “line”', () => {
    expect(Object.fromEntries(Object.keys(LIBRARY_STILL_LEADS).map((word) => [word, leads(word)]))).toEqual(LIBRARY_STILL_LEADS)
  })
})
