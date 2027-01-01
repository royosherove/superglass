import { describe, expect, it } from 'vitest'
import { conceptById } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { insideDealt, namedWhole, packsWithAWord, shapesOfPack, walksPastFirstSets } from '../../testing/pastFirstSetsWalk'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { MAX_RESULTS } from './model'
import { AS_LONG_AS_IT_TAKES, givesWayTo, isNamedOverLess, leadsTo } from './packLeads'
import { STANDS_BEHIND } from './stepsAside'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * A SHAPE THAT CAME TO A PACK AFTER THE FIRST SET OF THAT PACK TAKES NO FIRST ROW. Every typing of the walk of each such shape
 * (../../testing/pastFirstSetsWalk.ts), typed into the list of commands on the real registry, in the classic and the simple UI, in AI factory
 * and in Basic, with the list opened for anything and by "/" to add a shape. A typing leads to its first row, or to the first row that can run
 * where the first is greyed; scattered letters alone lead to nothing, and in the classic UI's Basic an everyday word alone leads to a row that gives way. Where the list without these shapes leads to a row, the list with them
 * leads to none of them, but for a typing that a name of theirs has whole where that row only says it of its shape (`aNameBeforeADescription`)
 * or has it as the end of a joined word (`aWholeWordBeforeLetters`).
 *
 * Letters from inside a word of a name ("rag" of "storage") are much of the walk, and the least that a person types on purpose. They are
 * dealt out among the four lists, each asked in one of them, so that every order of the rows meets some; every other typing is asked in all four.
 *
 * A test file is the smallest thing that the runner hands to a worker, so each of the four lists of commands is walked in a test file of its own
 * (./pastFirstSetsBehind.fullB0.test.ts, .fullBasic, .leanB0 and .leanBasic); the cases of no single list are in the last of them.
 */

const c = (shape: string): string => `insert.concept.${shape}`
const WALKS = walksPastFirstSets()
const PAST = new Set(WALKS.map((walked) => c(walked.shape)))
/** The shapes of the pack "Everyday things", which came after them and stand behind until one is named too: ./everydayLeads.test.ts holds them. */
const cameAfterThem = (id: string): boolean => id.startsWith(c('everyday-'))
const isPast = (command: Command | undefined): boolean => command !== undefined && PAST.has(command.id)
const DOORS: readonly [door: string, toAddAShape: boolean][] = [
  ['for anything', false],
  ['to add a shape', true],
]
/** What such a shape is called that was the initials of an older row: Code host, Ads account and Employee sign-in (“sso”). A word stands above them. */
const NO_LONGER_BY_INITIALS: ReadonlySet<string> = new Set(['host', 'ads', 'sso'])
/** The four lists of commands, each walked in a test file of its own. */
const LISTS: readonly [shell: Shell, state: ListState][] = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]
const TYPINGS = [...new Set(WALKS.flatMap((walked) => walked.typings))]
const INSIDE = new Set(WALKS.flatMap((walked) => walked.inside))
const SHARES = insideDealt(WALKS, LISTS.length)

/** What is typed into one list: everything but the letters from inside a word, and its own share of those. */
function askedIn(shell: Shell, state: ListState): string[] {
  const share = SHARES[LISTS.findIndex(([ofShell, inState]) => ofShell === shell && inState === state)]
  if (share === undefined) throw new Error(`the list of the ${shell} UI in the state ${state} has no share of the walk`)
  return [...TYPINGS.filter((typed) => !INSIDE.has(typed)), ...share]
}

const SUBJECT = 'a shape that came to a pack after the first set of that pack, in the list of commands'

/** The cases of one list of commands, which an interface and a state make. */
export function pastFirstSetsStandBehind(shell: Shell, state: ListState): void {
  describe(SUBJECT, () => {
    describe(`in the ${shell} UI, in the state ${state}`, () => {
      it.each(DOORS)('opened %s, leads to no such shape where the list without them leads to a row', (_door, toAddAShape) => {
        chooseShell(shell)
        enter(state)
        const now = offered()
        const before = now.filter((command) => !isPast(command) && !cameAfterThem(command.id))
        expect(WALKS.filter((walked) => walked.typings.length <= 10).map((walked) => walked.shape)).toEqual([])
        const taken = askedIn(shell, state).flatMap((typed) => {
          const leads = leadsTo(now, typed, toAddAShape)
          if (!isPast(leads.to)) return []
          const was = leadsTo(before, typed, toAddAShape)
          return was.to === undefined || givesWayTo(was, leads) || isNamedOverLess(was, leads) || NO_LONGER_BY_INITIALS.has(typed) ? [] : [`${typed}: ${was.to.id} -> ${leads.to?.id}`]
        })
        expect(taken).toEqual([])
      }, AS_LONG_AS_IT_TAKES)

      it.each(DOORS)('opened %s, leads to the shape for its whole name and its whole label, in small letters and in capitals', (_door, toAddAShape) => {
        chooseShell(shell)
        enter(state)
        const now = offered()
        const elsewhere = WALKS.flatMap((walked) => namedWhole(walked).flatMap((typed) => (leadsTo(now, typed, toAddAShape).to?.id === c(walked.shape) ? [] : [`${typed}: ${leadsTo(now, typed, toAddAShape).to?.id}`])))
        expect(elsewhere).toEqual([])
      }, AS_LONG_AS_IT_TAKES)

      it.each(DOORS)('opened %s, lists the shapes of the pack at the head of the list where the word of the pack is typed, as many of them as the list holds', (_door, toAddAShape) => {
        chooseShell(shell)
        enter(state)
        const now = offered()
        for (const pack of packsWithAWord(WALKS)) {
          const shapes = shapesOfPack(pack).map(c)
          const rows = listed(now, pack, [], toAddAShape).map((row) => row.command.id)
          const head = rows.slice(0, Math.min(shapes.length, MAX_RESULTS))
          expect(new Set(head.filter((id) => shapes.includes(id))).size, pack).toBe(Math.min(shapes.length, MAX_RESULTS))
        }
      }, AS_LONG_AS_IT_TAKES)

      it.each(DOORS)('opened %s, lists each shape of the pack where its whole name is typed', (_door, toAddAShape) => {
        chooseShell(shell)
        enter(state)
        const now = offered()
        const shapes = [...new Set(WALKS.map((walked) => walked.pack))].flatMap(shapesOfPack)
        const unlisted = shapes.filter((shape) => !listed(now, conceptById(shape)?.name ?? '', [], toAddAShape).some((row) => row.command.id === c(shape)))
        expect(unlisted).toEqual([])
      }, AS_LONG_AS_IT_TAKES)
    })
  })
}

/** The cases of no single list: how the walk is dealt out, how the shapes are kept apart, and one word that they share with an older shape. */
export function pastFirstSetsInEveryList(): void {
  describe(SUBJECT, () => {
    it('is asked for by letters from inside a word in one of the four lists, each of which has some, and by every other typing in all four', () => {
      const asked = LISTS.map(([shell, state]) => askedIn(shell, state))
      expect(asked.filter((typings) => !typings.some((typed) => INSIDE.has(typed)))).toEqual([])
      const times = new Map<string, number>()
      for (const typed of asked.flat()) times.set(typed, (times.get(typed) ?? 0) + 1)
      expect(TYPINGS.filter((typed) => times.get(typed) !== (INSIDE.has(typed) ? 1 : LISTS.length))).toEqual([])
      expect(times.size).toBe(TYPINGS.length)
    })

    it('counts no typing as letters from inside a word that begins a name, a label or a word of a name, or is a word of a hint, of an id or of the search words', () => {
      const wordsOf = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/)
      const shapes = WALKS.flatMap((walked) => conceptById(walked.shape) ?? [])
      const begun = shapes.flatMap((shape) => [shape.name.toLowerCase(), shape.label.toLowerCase(), ...wordsOf(shape.name)])
      const said = new Set(shapes.flatMap((shape) => wordsOf(`${shape.hint} ${shape.words ?? ''} ${shape.id}`)))
      expect([...INSIDE].filter((typed) => said.has(typed) || begun.some((text) => text.startsWith(typed)))).toEqual([])
    })

    it('has a family of its own that stands behind until the word of its pack is typed, made from the shapes of the pack', () => {
      expect(WALKS.length).toBeGreaterThan(0)
      const families = STANDS_BEHIND.filter((family) => family.onlyNamed && !family.commands.some(cameAfterThem))
      expect(families.map((family) => [family.commands, family.words])).toEqual(WALKS.map((walked) => [[c(walked.shape)], [walked.pack]]))
    })

    it.each(['B0', 'B1'] as const)('lists the Intake station, then the Triage agent, and lower the shapes past the first set that say intake, after the slash in the state %s', (state) => {
      chooseShell('full')
      enter(state)
      const rows = listed(offered(), 'intake', [], true).map((row) => row.command.id)
      expect(rows.slice(0, 2)).toEqual([c('abstract-station-intake'), c('triage-agent')])
      const forms = WALKS.filter((walked) => walked.name.toLowerCase().split(' ').includes('intake')).map((walked) => c(walked.shape))
      expect(forms.length).toBeGreaterThan(0)
      expect(forms.filter((form) => rows.indexOf(form) < 2)).toEqual([])
    })
  })
}
