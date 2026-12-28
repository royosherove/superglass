import { describe, expect, it } from 'vitest'
import { conceptById } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { namedWhole, shapesOfPack, walksPastFirstSets } from '../../testing/pastFirstSetsWalk'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { MAX_RESULTS } from './model'
import { AS_LONG_AS_IT_TAKES, leadsTo } from './packLeads'
import { STANDS_BEHIND } from './stepsAside'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * A SHAPE THAT CAME TO A PACK AFTER THE FIRST SET OF THAT PACK TAKES NO FIRST ROW. Every typing of the walk of each such shape
 * (../../testing/pastFirstSetsWalk.ts), typed into the list of commands on the real registry, in the classic and the simple UI, in AI factory
 * and in Basic, with the list opened for anything and by "/" to add a shape. A typing leads to its first row, or to the first row that can run
 * where the first is greyed; scattered letters alone lead to nothing. Where the list without these shapes leads to a row, the list with them
 * leads to none of them.
 *
 * A test file is the smallest thing that the runner hands to a worker, so each of the four lists of commands is walked in a test file of its own
 * (./pastFirstSetsBehind.fullB0.test.ts, .fullBasic, .leanB0 and .leanBasic); the cases of no single list are in the last of them.
 */

const c = (shape: string): string => `insert.concept.${shape}`
const WALKS = walksPastFirstSets()
const PAST = new Set(WALKS.map((walked) => c(walked.shape)))
const isPast = (command: Command | undefined): boolean => command !== undefined && PAST.has(command.id)
const DOORS: readonly [door: string, toAddAShape: boolean][] = [
  ['for anything', false],
  ['to add a shape', true],
]
const SUBJECT = 'a shape that came to a pack after the first set of that pack, in the list of commands'

/** The cases of one list of commands, which an interface and a state make. */
export function pastFirstSetsStandBehind(shell: Shell, state: ListState): void {
  describe(SUBJECT, () => {
    describe(`in the ${shell} UI, in the state ${state}`, () => {
      it.each(DOORS)('opened %s, leads to no such shape where the list without them leads to a row', (_door, toAddAShape) => {
        chooseShell(shell)
        enter(state)
        const now = offered()
        const before = now.filter((command) => !isPast(command))
        expect(WALKS.filter((walked) => walked.typings.length <= 10).map((walked) => walked.shape)).toEqual([])
        const taken = [...new Set(WALKS.flatMap((walked) => walked.typings))].flatMap((typed) => {
          const leads = leadsTo(now, typed, toAddAShape).to
          if (!isPast(leads)) return []
          const was = leadsTo(before, typed, toAddAShape).to
          return was === undefined ? [] : [`${typed}: ${was.id} -> ${leads?.id}`]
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
        for (const pack of new Set(WALKS.map((walked) => walked.pack))) {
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

/** The cases of no single list: how the shapes are kept apart, and one word that they share with an older shape. */
export function pastFirstSetsInEveryList(): void {
  describe(SUBJECT, () => {
    it('has a family of its own that stands behind until the word of its pack is typed, made from the shapes of the pack', () => {
      expect(WALKS.length).toBeGreaterThan(0)
      const families = STANDS_BEHIND.filter((family) => family.onlyNamed)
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
