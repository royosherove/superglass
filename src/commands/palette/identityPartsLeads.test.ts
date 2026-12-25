// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { conceptById, CONCEPTS } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { awsForLibrary, searchWithAws } from '../../ui/rail/aws'
import { libraryEntries, searchLibrary } from '../../ui/rail/library'
import { packGroups } from '../../ui/rail/packGroups'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { AS_LONG_AS_IT_TAKES, hintTypingsOf, leadsTo, ledElsewhere, ledInTheLibrary, typingsOf } from './packLeads'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * WHAT LED BEFORE THE PACK “IDENTITY PARTS” CAME STILL LEADS. Every beginning of the names of its four shapes, of every word of their hints
 * and of their everyday words, typed into the list of commands and into the Library. Walked on the real registry, in the classic and the
 * simple UI, in AI factory and in Basic, with the list opened for anything and by “/” to add a shape. A typing leads to its first row, or
 * to the first row that can run where the first is greyed; scattered letters alone lead to nothing.
 *
 * A command led for “token” and for “group”: it leads still where the list is opened for anything, and the shape stands right under it.
 * The part Temporary Security Credential of AWS led on the way to “temporary credentials”: it leads there still, a Token right under it.
 * A row that adds a shape led for “role” (the outline of an actor) and for “permission” (a service of AWS): the shape of that name leads
 * for the name typed whole, in every list, and what begins the name leads where it led.
 * No shape is new for a policy or a user: “policy” leads to an Access policy and “user” to a User, as they did, and the words that name a
 * part of AWS, “iam role”, “iam policy” and “sts token”, lead with what they led with.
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
const IDENTITY_PARTS: readonly string[] = CONCEPTS.filter((spec) => spec.id.startsWith('identity-parts-')).map((spec) => spec.id)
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
/** The command that led for a whole name before the pack came, in every list: it leads still where the list is opened for anything. */
const A_COMMAND_LED: Readonly<Record<string, string>> = {
  token: 'insert.artwork',
  group: 'view.bundles',
}
/** The row that adds a shape and led for a whole name before the pack came, in every list: the shape of that name leads for it now. */
const AN_OLDER_SHAPE_LED: Readonly<Record<string, string>> = {
  role: 'insert.actor',
  permission: c('aws-verified-permissions'),
}
/** What begins a name, the words of the hints and the words that get no new shape, each with the row that led in every list: it leads there still. */
const STILL_LEADS: Readonly<Record<string, string>> = {
  rol: c('rollback'),
  perm: c('aws-verified-permissions'),
  permiss: c('aws-verified-permissions'),
  permissions: c('aws-verified-permissions'),
  roles: c('aws-identity-and-access-management'),
  tokens: c('agent-step'),
  groups: 'insert.zone',
  pol: c('access-policy'),
  policy: c('access-policy'),
  policies: c('aws-organizations'),
  us: c('user'),
  user: c('user'),
  identity: c('identity'),
  access: c('access-policy'),
  parts: 'agent.ownShape',
  'iam role': c('aws-identity-and-access-management'),
  program: c('api-call'),
  programs: c('strands-box'),
  takes: c('cd-pipeline'),
  allowed: c('egress-gateway'),
  something: c('customer-need'),
  pass: 'view.dive',
  short: c('short-term-memory'),
  says: c('abstract-slot'),
  may: c('local-computer'),
  done: c('human-step'),
  such: c('llm-inference'),
  reading: c('gauge'),
  folder: c('folder'),
  they: 'layer.focus',
  session: c('agent-session'),
  credentials: c('strands-box'),
}
/** The typings that found nothing before the pack came, each with the shape that says them. */
const NOTHING_LED: Readonly<Record<string, string>> = {
  holder: 'identity-parts-token',
}
/** The everyday words of a file, which the classic UI's list of Basic does not read: they found nothing before the pack came. */
const EVERYDAY_WORDS: Readonly<Record<string, string>> = {
  assume: 'identity-parts-role',
  'temporary credentials': 'identity-parts-token',
  grant: 'identity-parts-permission',
  members: 'identity-parts-group',
}

describe.each(STATES)('the list of commands of the %s UI in the state %s, with the pack “Identity parts”', (shell, state) => {
  const enterList = () => {
    chooseShell(shell)
    enter(state)
    return offered()
  }
  const leads = (typed: string, toAddAShape: boolean) => leadsTo(enterList(), typed, toAddAShape).to?.id
  const rows = (typed: string, toAddAShape: boolean) => listed(enterList(), typed, [], toAddAShape).map((row) => row.command.id)
  // The classic UI's list of Basic finds a shape by its name and its hint, not by the everyday words of its file.
  const readsEverydayWords = !(shell === 'full' && state === 'BASIC')

  it('holds the four shapes of the pack', () => {
    expect(IDENTITY_PARTS).toEqual(['role', 'token', 'permission', 'group'].map((part) => `identity-parts-${part}`))
    expect(IDENTITY_PARTS.map(nameOf).sort()).toEqual([...Object.keys(A_COMMAND_LED), ...Object.keys(AN_OLDER_SHAPE_LED)].sort())
  })

  it('still leads with the command that led for a whole name, “token” and “group”, where the list is opened for anything, and the shape stands right under it', () => {
    for (const name of Object.keys(A_COMMAND_LED)) expect(rows(name, false).slice(0, 2), name).toEqual([A_COMMAND_LED[name], c(`identity-parts-${name}`)])
  })

  it.each(DOORS)('leads with the shape for a whole name that a row that adds a shape led for, a Role for “role” with the outline of an actor under it and a Permission for “permission” with the service of AWS right under it, opened %s', (_door, toAddAShape) => {
    for (const name of Object.keys(AN_OLDER_SHAPE_LED)) expect(rows(name, toAddAShape)[0], name).toBe(c(`identity-parts-${name}`))
    expect(rows('role', toAddAShape).indexOf(AN_OLDER_SHAPE_LED.role)).toBeGreaterThan(0)
    expect(rows('permission', toAddAShape)[1]).toBe(AN_OLDER_SHAPE_LED.permission)
  })

  it('lists each of the four before every other shape for its whole name, and leads with it, opened to add a shape', () => {
    for (const shape of IDENTITY_PARTS) {
      expect(rows(nameOf(shape), true).filter((id) => id.startsWith('insert.concept.'))[0], shape).toBe(c(shape))
      expect(leads(nameOf(shape), true), shape).toBe(c(shape))
    }
  })

  it.each(DOORS)('still leads where it led for what begins a name and for words of the hints, “rol” to a Rollback, “perm” to a service of AWS and “session” to an Agent session among them, opened %s', (_door, toAddAShape) => {
    expect(Object.fromEntries(Object.keys(STILL_LEADS).map((word) => [word, leads(word, toAddAShape)]))).toEqual(STILL_LEADS)
  })

  it.each(DOORS)('still leads to an Access policy for “policy” and every beginning of it from “pol” on, and to a User for “user”, opened %s', (_door, toAddAShape) => {
    for (const typed of ['pol', 'poli', 'polic', 'policy', 'access policy']) expect(leads(typed, toAddAShape), typed).toBe(c('access-policy'))
    expect(leads('user', toAddAShape)).toBe(c('user'))
  })

  it.each(DOORS)('still leads with what led for the words that name a part of AWS: the service for “iam role”, an Access policy for “iam policy” where the everyday words of a file are read, and nothing for “sts token”, opened %s', (_door, toAddAShape) => {
    expect([leads('iam role', toAddAShape), leads('iam policy', toAddAShape), leads('sts token', toAddAShape)]).toEqual([c('aws-identity-and-access-management'), readsEverydayWords ? c('access-policy') : undefined, undefined])
  })

  it.each(DOORS)('leads to a service of AWS where the vendor’s word stands before a name of the four: Identity and Access Management for “aws role”, Organizations for “aws group” and Cognito for “aws token”, opened %s', (_door, toAddAShape) => {
    expect(['aws role', 'AWS group', 'aws token'].map((typed) => leads(typed, toAddAShape))).toEqual([c('aws-identity-and-access-management'), c('aws-organizations'), c('aws-cognito')])
  })

  it.each(DOORS)('finds a Token by “pass” and “session” and a Permission by “allowed”, under the row that led for each, opened %s', (_door, toAddAShape) => {
    expect(rows('pass', toAddAShape)).toContain(c('identity-parts-token'))
    expect(rows('allowed', toAddAShape)).toContain(c('identity-parts-permission'))
    expect(rows('session', toAddAShape).includes(c('identity-parts-token'))).toBe(readsEverydayWords)
  })

  it.each(DOORS)('leads to a Token for “holder”, which found nothing, opened %s', (_door, toAddAShape) => {
    expect(Object.fromEntries(Object.keys(NOTHING_LED).map((word) => [word, leads(word, toAddAShape)]))).toEqual(Object.fromEntries(Object.entries(NOTHING_LED).map(([word, shape]) => [word, c(shape)])))
  })

  it.each(DOORS)('leads to a Role for “assume”, a Token for “temporary credentials”, a Permission for “grant” and a Group for “members”, where the everyday words of a file are read, opened %s', (_door, toAddAShape) => {
    expect(Object.fromEntries(Object.keys(EVERYDAY_WORDS).map((word) => [word, leads(word, toAddAShape)]))).toEqual(Object.fromEntries(Object.entries(EVERYDAY_WORDS).map(([word, shape]) => [word, readsEverydayWords ? c(shape) : undefined])))
  })
})

const ofThePack = (command: Command): boolean => IDENTITY_PARTS.map(c).includes(command.id)
/** Every other shape came before these four: the list as it was holds them all. */
const nothingCameAfter = (): boolean => false
/** Every beginning of each name, of every word of the hints and of the everyday words, and of the words that get no new shape. */
const ON_THE_WAY = [...new Set([...typingsOf(IDENTITY_PARTS.map(nameOf)), ...hintTypingsOf(IDENTITY_PARTS), ...typingsOf(['assume', 'temporary credentials', 'session', 'grant', 'members', 'policy', 'user', 'roles', 'tokens', 'permissions', 'groups', 'policies', 'iam role', 'iam policy', 'sts token'])])]

/** The eight lists: each interface in AI factory and in Basic, opened for anything and then by “/”. */
const LISTS: ReadonlyArray<readonly [shell: Shell, state: ListState, afterTheKey: boolean]> = STATES.flatMap(([shell, state]) => DOORS.map(([, afterTheKey]) => [shell, state, afterTheKey] as const))

describe('the list of commands with the pack “Identity parts”', () => {
  it.each(LISTS)('leads with one of the four only where nothing led before and for “role” and “permission” typed whole (the %s UI, %s, opened by “/”: %s)', (shell, state, afterTheKey) => {
    // After “/” in AI factory of the classic UI the first row for “role” was a command: a shape whose name is typed takes the row from a command there, as every shape does, and the walk counts no move.
    const aCommandStoodFirst = (name: string) => name === 'role' && shell === 'full' && state === 'B0' && afterTheKey
    const moved = Object.entries(AN_OLDER_SHAPE_LED).filter(([name]) => !aCommandStoodFirst(name))
    expect(ledElsewhere(ON_THE_WAY, ofThePack, shell, state, afterTheKey, nothingCameAfter).sort()).toEqual(moved.map(([name, older]) => `${name}: ${older} -> ${c(`identity-parts-${name}`)}`).sort())
  }, AS_LONG_AS_IT_TAKES)
})

/*
 * THE LIBRARY has no table of who steps aside. A shape of this pack leads there only for a word typed whole: its name or one of its everyday
 * words. A word that is only begun and a word of a hint stay with the shape that led before the pack came. Each whole typing for which an older
 * shape led is named here, with that shape.
 */
const MOVED_IN_THE_LIBRARY: Record<string, readonly string[]> = {
  user: ['role'],
  'llm-inference': ['token'],
  'access-policy': ['permission'],
  'cloud-security-group': ['group'],
}
/** What the Library led to on the way to the names, for words of the hints and for the words that get no new shape before the pack came: it leads there still. */
const LIBRARY_STILL_LEADS: Readonly<Record<string, string>> = {
  rol: 'rollback',
  tok: 'llm-inference',
  toke: 'llm-inference',
  tokens: 'llm-inference',
  perm: 'access-policy',
  permissio: 'access-policy',
  permissions: 'access-policy',
  gro: 'cloud-security-group',
  grou: 'cloud-security-group',
  pol: 'access-policy',
  policy: 'access-policy',
  'iam policy': 'access-policy',
  user: 'user',
  identity: 'identity',
  access: 'access-policy',
  parts: 'integration-tests',
  person: 'person',
  program: 'developer',
  programs: 'strands-box',
  allowed: 'egress-gateway',
  pass: 'handoff',
  short: 'short-term-memory',
  time: 'programs-timer',
  reading: 'gauge',
  folder: 'folder',
  people: 'person',
  share: 'shared-filesystem',
  session: 'agent-session',
  credentials: 'secret',
  temporary: 'ephemeral-agent',
}

describe('the Library with the pack “Identity parts”', () => {
  const found = (typed: string) => searchLibrary(libraryEntries(), typed)
  const leads = (typed: string): string | undefined => found(typed).entries[found(typed).best]?.id
  const withAws = (typed: string): string | undefined => {
    const all = searchWithAws(libraryEntries(), awsForLibrary(), typed)
    return all.entries[all.best]?.id
  }

  it('leads with one of the four only where nothing led before and for the typings said, each with the older shape that led', () => {
    expect(ledInTheLibrary(ON_THE_WAY, (shape) => shape.startsWith('identity-parts-'), nothingCameAfter)).toEqual(MOVED_IN_THE_LIBRARY)
  })

  it('leads to each of the four for its whole name, and for an everyday word that nothing led for: a Role for “assume”, a Token for “temporary credentials”, a Permission for “grant”, a Group for “members”', () => {
    for (const shape of IDENTITY_PARTS) expect(leads(nameOf(shape)), shape).toBe(shape)
    expect(['assume', 'temporary credentials', 'grant', 'members'].map(leads)).toEqual(['role', 'token', 'permission', 'group'].map((part) => `identity-parts-${part}`))
  })

  it('finds a Token by “pass” and “session” and a Permission by “allowed”, under the shape that led for each', () => {
    for (const word of ['pass', 'session']) expect(found(word).entries.map((entry) => entry.id), word).toContain('identity-parts-token')
    expect(found('allowed').entries.map((entry) => entry.id)).toContain('identity-parts-permission')
  })

  it('still leads where it led on the way to the names, for words of the hints, and to an Access policy for “policy” and a User for “user”', () => {
    expect(Object.fromEntries(Object.keys(LIBRARY_STILL_LEADS).map((word) => [word, leads(word)]))).toEqual(LIBRARY_STILL_LEADS)
  })

  it('with the shapes of AWS shown, still leads with what led for “iam role”, “iam policy” and “sts token”, and to an Access policy for “policy”; a name of the four typed whole leads to that shape, as it does without them', () => {
    expect(['iam role', 'iam policy', 'sts token', 'policy', 'user'].map(withAws)).toEqual(['aws-identity-and-access-management', 'access-policy', undefined, 'access-policy', 'user'])
    for (const shape of IDENTITY_PARTS) expect(withAws(nameOf(shape)), shape).toBe(shape)
  })

  it('shows the pack by pack between “Harnesses” and “Incident response”, with its four shapes, which stand in Architecture by category', () => {
    const packs = packGroups()
    const at = packs.findIndex((pack) => pack.pack === 'identity-parts')
    expect(packs.slice(at - 1, at + 2).map((pack) => pack.group)).toEqual(['Harnesses', 'Identity parts', 'Incident response'])
    expect(packs[at].concepts.map((shape) => shape.id)).toEqual(IDENTITY_PARTS)
    expect(libraryEntries().filter((entry) => IDENTITY_PARTS.includes(entry.id)).map((entry) => entry.group)).toEqual(IDENTITY_PARTS.map(() => 'Architecture'))
  })
})
