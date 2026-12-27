// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { AWS_CONCEPTS } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { cameAfterEveryPack } from '../../testing/cameAfterAPack'
import { awsForLibrary, awsSearched, searchAws, searchWithAws } from '../../ui/rail/aws'
import type { AwsEntry } from '../../ui/rail/aws'
import { libraryEntries } from '../../ui/rail/library'
import { registerEveryCommand } from '../defs/everyCommand'
import { fold } from '../fuzzy'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { listOpened } from './openedFor'
import { whatRowIs } from './order'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * WHAT “SECURITY AGENT” LEADS TO. Walked on the real registry: every beginning of the two words, and the name whole with its vendor's word, typed into the
 * list of commands, into AWS services and into the Library. A typing leads to its first row, or to the first row that can run where the first is greyed;
 * scattered letters alone lead to nothing.
 *
 * AND WHAT LED BEFORE THE PARTS OF AWS CONTINUUM CAME STILL LEADS. Every beginning of each of the six names, and of each later word of a name alone, typed into
 * the same searches. Where one of the six leads, the search is made a second time without the six, which is the search as it was before the name came. A
 * part leads where nothing led before, and where the tables below say so, each typing with what led.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface and how the list was last opened outlive a test: every other file of the folder reads the classic UI's list, opened for anything.
afterEach(() => {
  chooseShell('full')
  listOpened({ toAddAShape: false })
})

/** A list on the whole registry for each typing: the time of a test is not the measure here. */
const AS_LONG_AS_IT_TAKES = 900_000

const c = (shape: string) => `insert.concept.${shape}`

/** Every beginning of what is said, from its first letter to the whole, as a person types it: in small letters, with no blank at the end. */
const beginningsOf = (said: string): string[] => [...new Set(Array.from({ length: said.length }, (_, at) => said.slice(0, at + 1).trimEnd()))]

/** What a typing leads to: the first row, or the first row that can run where the first is greyed; nothing where only scattered letters found it. */
function leadsTo(commands: readonly Command[], typed: string, toAddAShape: boolean): { first?: Command; to?: Command } {
  const rows = listed(commands, typed, [], toAddAShape)
  const led = rows[0]?.enabled ? rows[0] : rows.find((row) => row.enabled)
  return { first: rows[0]?.command, to: led?.scattered ? undefined : led?.command }
}

/** The typings by what each leads to: “nothing” where a typing leads to no row. */
function byLeader(typings: readonly string[], leaderOf: (typed: string) => string | undefined): Record<string, string[]> {
  const led: Record<string, string[]> = {}
  for (const typed of typings) (led[leaderOf(typed) ?? 'nothing'] ??= []).push(typed)
  return led
}

const SECURITY = beginningsOf('security')
/** From the second word's first letter on. */
const SECURITY_A = beginningsOf('security agent').slice(SECURITY.length)
/** The name whole, with its vendor's word. */
const WHOLE = 'aws security agent'
const TYPED = [...SECURITY, ...SECURITY_A, WHOLE]
const THE_SHAPE = 'aws-security-agent'

/** The list of commands: the first letter leads to a row of the state the list is opened in; from “security ag” on the catalogue's Reviewer agent leads. */
const inTheList = (forTheFirstLetter: string): Record<string, readonly string[]> => ({
  [forTheFirstLetter]: ['s'],
  [c('agent-session')]: ['se'],
  [c('secret')]: ['sec'],
  [c('security-scan')]: [...SECURITY.slice(3), 'security a'],
  [c('reviewer-agent')]: SECURITY_A.slice(1),
  [c(THE_SHAPE)]: [WHOLE],
})
const IN_THE_LIST: Record<string, Record<string, readonly string[]>> = {
  'full B0': inTheList('factory.panel'),
  'full BASIC': inTheList('layer.sheetSolid'),
  'lean B0': inTheList('factory.panel'),
  'lean BASIC': inTheList('layer.sheetSolid'),
}
const AFTER_THE_KEY: Record<string, Record<string, readonly string[]>> = {
  'full B0': inTheList(c('spec')),
  'lean BASIC': inTheList(c('spec')),
}

describe('“security agent” in the list of commands', () => {
  it.each<[Shell, ListState]>([
    ['full', 'B0'],
    ['full', 'BASIC'],
    ['lean', 'B0'],
    ['lean', 'BASIC'],
  ])('opened by any door but “/”, leads at each beginning to the row said (the %s UI, %s)', (shell, state) => {
    chooseShell(shell)
    enter(state)
    const now = offered()
    expect(byLeader(TYPED, (typed) => leadsTo(now, typed, false).to?.id)).toEqual(IN_THE_LIST[`${shell} ${state}`])
  }, AS_LONG_AS_IT_TAKES)

  it.each<[Shell, ListState]>([
    ['full', 'B0'],
    ['lean', 'BASIC'],
  ])('opened by “/”, leads at each beginning to the row said (the %s UI, %s)', (shell, state) => {
    chooseShell(shell)
    enter(state)
    const now = offered()
    expect(byLeader(TYPED, (typed) => leadsTo(now, typed, true).to?.id)).toEqual(AFTER_THE_KEY[`${shell} ${state}`])
  }, AS_LONG_AS_IT_TAKES)
})

describe('“security agent” in AWS services and in the Library', () => {
  it('lights aws-security-agent in AWS services from “secu” on, and before it the tile said', () => {
    const lit = (typed: string): string | undefined => {
      const found = searchAws(awsSearched(), typed)
      return found.entries[found.best]?.id
    }
    expect(byLeader(TYPED, lit)).toEqual({
      'aws-bedrock-stability-ai': ['s'],
      'aws-simple-email-service': ['se'],
      'aws-secrets-manager': ['sec'],
      [THE_SHAPE]: [...SECURITY.slice(3), ...SECURITY_A, WHOLE],
    })
  })

  it('lights aws-security-agent in the Library for the two words whole, and before them the row said', () => {
    const lit = (typed: string): string | undefined => {
      const found = searchWithAws(libraryEntries(), awsForLibrary(), typed)
      return found.entries[found.best]?.id
    }
    expect(byLeader(TYPED, lit)).toEqual({
      'swarm': ['s'],
      'self-learning-loop': ['se'],
      'security-scan': [...SECURITY.slice(2), 'security a'],
      'reviewer-agent': SECURITY_A.slice(1, -1),
      [THE_SHAPE]: ['security agent', WHOLE],
    })
  })
})

/** The six parts: five came new, and the service that had another name is one of them. */
const PARTS: ReadonlySet<string> = new Set(['aws-continuum-code-vulnerabilities', THE_SHAPE, 'aws-continuum-software-supply-chain', 'aws-continuum-agents', 'aws-continuum-threats', 'aws-continuum-web-app'])
const shapeOf = (command: Command): string => command.id.replace('insert.concept.', '')
const isPart = (command: Command): boolean => PARTS.has(shapeOf(command))
/** A name whole, and each of its later words alone: “continuum web app”, “web app” and “app”. */
const fromEachWord = (said: string): string[] => fold(said).split(' ').map((_, at, words) => words.slice(at).join(' '))
const NAMES = AWS_CONCEPTS.filter((concept) => PARTS.has(concept.id)).map((concept) => concept.name)
const TYPED_NAMES = [...new Set(NAMES.flatMap(fromEachWord).flatMap(beginningsOf))]

/** The typings that lead to a part where another row led before the six names came, each with what led. */
function ledElsewhere(shell: Shell, state: ListState, toAddAShape: boolean): string[] {
  chooseShell(shell)
  enter(state)
  // A shape that came to a pack after the first set of that pack came after the six names: without them it would be found alone and read as what led.
  const now = offered().filter((command) => !cameAfterEveryPack(shapeOf(command)))
  const before = now.filter((command) => !isPart(command))
  return TYPED_NAMES.flatMap((typed) => {
    const leads = leadsTo(now, typed, toAddAShape).to
    if (leads === undefined || !isPart(leads)) return []
    const was = leadsTo(before, typed, toAddAShape)
    // After “/” a shape whose name was begun takes the row from a command, as every shape does (`aShapeBegunLeads` of ./order.ts).
    const begunAfterTheKey = toAddAShape && was.first !== undefined && whatRowIs(was.first.id).kind === 'command' && fold(leads.title).startsWith(typed)
    return was.to === undefined || begunAfterTheKey ? [] : [`${typed}: ${was.to.id} -> ${leads.id}`]
  })
}

/** The typings for which an older entry led and no longer does, by that entry. */
function ledBefore<T extends { id: string }>(entries: readonly T[], best: (entries: readonly T[], typed: string) => string | undefined): Record<string, string[]> {
  const before = entries.filter((entry) => !PARTS.has(entry.id))
  const led: Record<string, string[]> = {}
  for (const typed of TYPED_NAMES) {
    const was = best(before, typed)
    if (was !== undefined && was !== best(entries, typed)) (led[was] ??= []).push(typed)
  }
  return led
}

/*
 * AWS SERVICES AND THE LIBRARY have no table of who steps aside: a tile whose name holds the typed word leads before one that only a sentence finds
 * (`searchLibrary`). So a part leads for a word of its name where an older service led by its sentence, or by a name further down the list. Each such typing
 * is named here, with the service that led.
 */
const IN_AWS_SERVICES: Record<string, readonly string[]> = {
  'aws-app-runner': ['web ap', 'web app'],
  'aws-audit-manager': ['aws conti', 'aws contin', 'aws continu', 'conti', 'contin', 'continu'],
  'aws-bedrock-agentcore-browser': ['web'],
  'aws-bedrock-agentcore-runtime': ['for ag', 'for age', 'for agen', 'for agent'],
  'aws-bedrock-anthropic-claude': ['thr'],
  'aws-bedrock-cohere': ['for co', 'for thr'],
  'aws-codeartifact': ['for cod', 'for code'],
  'aws-connect': ['for agents'],
  'aws-ec2-image-builder': ['tes', 'test'],
  'aws-guardduty': ['thre', 'threa', 'threat', 'threats'],
  'aws-inspector': ['vu', 'vul', 'vuln', 'vulne', 'vulner', 'vulnera', 'vulnerab', 'vulnerabi', 'vulnerabil', 'vulnerabili', 'vulnerabilit', 'vulnerabiliti', 'vulnerabilitie', 'vulnerabilities'],
  'aws-launch-wizard': ['software su'],
  'aws-managed-service-for-prometheus': ['for s'],
  'aws-nova-sonic': ['for so'],
  'aws-q': ['for sof', 'for soft', 'for softw', 'for softwa', 'for softwar', 'for software'],
  'aws-thinkbox-frost': ['for th'],
  'aws-verified-permissions': ['for pe'],
}
const IN_THE_LIBRARY: Record<string, readonly string[]> = {
  'aws-audit-manager': ['aws conti', 'aws contin', 'aws continu', 'conti', 'contin', 'continu'],
  // “threat” and “for thr” light a shape of the pack “Threat modelling” since it came: the Library lights a shape of the catalogue before a service of AWS.
  'aws-guardduty': ['threats'],
  'aws-inspector': ['vu', 'vul', 'vuln', 'vulne', 'vulner', 'vulnera', 'vulnerab', 'vulnerabi', 'vulnerabil', 'vulnerabili', 'vulnerabilit', 'vulnerabiliti', 'vulnerabilitie', 'vulnerabilities'],
  'aws-launch-wizard': ['software su'],
  'aws-q': ['for sof', 'for soft', 'for softw', 'for softwa', 'for softwar', 'for software'],
  'aws-res-sagemaker-ai-shadow-testing': ['testi', 'testin', 'testing'],
}

/** ON THE WAY TO THE NAME “AWS Continuum”: a service found by a word of its sentence led, and from the next letter on nothing else is found. */
const ON_THE_WAY = ['aws conti', 'aws contin', 'aws continu'].map((typed) => `${typed}: ${c('aws-audit-manager')} -> ${c('aws-continuum-web-app')}`)

describe('the list of commands with the parts of AWS Continuum', () => {
  it('walks the six names', () => {
    expect(NAMES).toHaveLength(PARTS.size)
  })

  it.each<[Shell, ListState]>([
    ['full', 'B0'],
    ['full', 'BASIC'],
    ['lean', 'B0'],
    ['lean', 'BASIC'],
  ])('opened by any door but “/”, leads with a part only where nothing led before and for the three typings said (the %s UI, %s)', (shell, state) => {
    expect(ledElsewhere(shell, state, false)).toEqual(ON_THE_WAY)
  }, AS_LONG_AS_IT_TAKES)

  it.each<[Shell, ListState]>([
    ['full', 'B0'],
    ['lean', 'BASIC'],
  ])('opened by “/”, leads with a part only where nothing led before, where its name was begun and a command led, and for the three typings said (the %s UI, %s)', (shell, state) => {
    expect(ledElsewhere(shell, state, true)).toEqual(ON_THE_WAY)
  }, AS_LONG_AS_IT_TAKES)
})

describe('AWS services and the Library with the parts of AWS Continuum', () => {
  it('lights a part in AWS services only where nothing was lit before and for the typings said, each with the service that was lit', () => {
    const lit = (entries: readonly AwsEntry[], typed: string): string | undefined => {
      const found = searchAws(entries, typed)
      return found.entries[found.best]?.id
    }
    expect(ledBefore(awsSearched(), lit)).toEqual(IN_AWS_SERVICES)
  })

  it('lights a part in the Library only where nothing was lit before and for the typings said, each with the shape that was lit', () => {
    // As in the list of commands: the Library of before such a shape came.
    const catalogue = libraryEntries().filter((entry) => !cameAfterEveryPack(entry.id))
    const lit = (entries: readonly AwsEntry[], typed: string): string | undefined => {
      const found = searchWithAws(catalogue, entries, typed)
      return found.entries[found.best]?.id
    }
    expect(ledBefore(awsForLibrary(), lit)).toEqual(IN_THE_LIBRARY)
  })
})
