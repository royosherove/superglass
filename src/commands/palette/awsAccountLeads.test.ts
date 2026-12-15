// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { awsForLibrary, awsSearched, searchAws, searchWithAws } from '../../ui/rail/aws'
import { libraryEntries } from '../../ui/rail/library'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { listOpened } from './openedFor'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * WHAT “AWS ACCOUNT” LEADS TO, AND WHAT LED BEFORE THE ZONE CAME STILL LEADS. Walked on the real registry: every beginning of the name of the zone, of
 * “account”, “aws”, “cloud account”, “subscription” and “amazon account”, typed into the list of commands, into AWS services and into the Library. Each
 * search is made a second time without the zone, which is the search as it was before the zone came: a typing moved where the two differ, and every
 * typing that moved is named below with what led.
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

const ZONE = 'aws-account'
const c = (shape: string) => `insert.concept.${shape}`
const WHOLE = 'aws account'

/** Every beginning of what is said, from its first letter to the whole, as a person types it: in small letters, with no blank at the end. */
const beginningsOf = (said: string): string[] => [...new Set(Array.from({ length: said.length }, (_, at) => said.slice(0, at + 1).trimEnd()))]
const TYPED = [...new Set([WHOLE, 'account', 'aws', 'cloud account', 'subscription', 'amazon account'].flatMap(beginningsOf))]

/** What a typing leads to: the first row, or the first row that can run where the first is greyed; nothing where only scattered letters found it. */
function leadsTo(commands: readonly Command[], typed: string, toAddAShape: boolean): string | undefined {
  const rows = listed(commands, typed, [], toAddAShape)
  const led = rows[0]?.enabled ? rows[0] : rows.find((row) => row.enabled)
  return led?.scattered ? undefined : led?.command.id
}

/** The typings that lead elsewhere with the zone than without it, each with what led and what leads. */
function moved(leader: (withTheZone: boolean, typed: string) => string | undefined): string[] {
  return TYPED.flatMap((typed) => {
    const was = leader(false, typed)
    const is = leader(true, typed)
    return was === is ? [] : [`${typed}: ${was} -> ${is}`]
  })
}

const STATES: [Shell, ListState][] = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]

describe('“aws account” in the list of commands', () => {
  describe.each([
    ['any door but “/”', false],
    ['“/”', true],
  ])('opened by %s', (_, toAddAShape) => {
    it.each(STATES)('leads with the zone for its whole name, and every other typing leads to what it led to (the %s UI, %s)', (shell, state) => {
      chooseShell(shell)
      enter(state)
      const now = offered()
      const before = now.filter((command) => command.id !== c(ZONE))
      expect(before).toHaveLength(now.length - 1)
      expect(leadsTo(now, WHOLE, toAddAShape)).toBe(c(ZONE))
      expect(moved((withTheZone, typed) => leadsTo(withTheZone ? now : before, typed, toAddAShape))).toEqual([`${WHOLE}: ${c('aws-context')} -> ${c(ZONE)}`])
    }, AS_LONG_AS_IT_TAKES)
  })
})

describe('“aws account” in AWS services and in the Library', () => {
  const lit = <T extends { id: string }>(found: { entries: readonly T[]; best: number }): string | undefined => found.entries[found.best]?.id
  const without = <T extends { id: string }>(entries: readonly T[]): T[] => entries.filter((entry) => entry.id !== ZONE)

  it('lights the zone in AWS services from “acc” on, where a service with those letters in its name and then AWS context were lit', () => {
    const door = awsSearched()
    const from = (letters: string[], was: string) => ['', 'aws ', 'amazon '].flatMap((vendor) => letters.map((typed) => `${vendor}${typed}: ${was} -> ${ZONE}`))
    expect(moved((withTheZone, typed) => lit(searchAws(withTheZone ? door : without(door), typed))).sort()).toEqual(
      [...from(['acc'], 'aws-global-accelerator'), ...from(['acco', 'accou', 'accoun', 'account'], 'aws-context')].sort(),
    )
  })

  it('lights the zone in the Library for its whole name, with either word of the vendor, where AWS context was lit; “account” alone stays with Cloud account', () => {
    const catalogue = libraryEntries()
    const library = awsForLibrary()
    const leader = (withTheZone: boolean, typed: string) => lit(searchWithAws(catalogue, withTheZone ? library : without(library), typed))
    expect(moved(leader)).toEqual([`${WHOLE}: aws-context -> ${ZONE}`, `amazon account: aws-context -> ${ZONE}`])
    expect(['account', 'cloud account'].map((typed) => leader(true, typed))).toEqual(['cloud-account', 'cloud-account'])
  })
})
