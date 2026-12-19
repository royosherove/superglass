import type { ID, Scenario, ScenarioChange, WhatIf } from '../../model/types'
import type { FactoryGraph } from '../engine'
import { whatIfName } from '../simulate'
import { groundOf } from '../waits'
import type { TriedRun } from '../waits'
import { PLAYS } from './plays'
import { isTrial, sayBefore } from './sentences'
import type { Kept, Tried } from './types'

/*
 * The rows of the dock "Tried" (ai-factory-toc.md, T3.5, T5.5 and T9.2): the product's one table of runs, as
 * data. The rows are what the file keeps (the scenario's what-ifs), with the numbers the runtime's trail has for
 * them; the trials of "Prove it" that are in no file; and the rows of the rounds before "Keep this change and look for the next bottleneck".
 * Pure: the scenario and the trail in, the rows out.
 */

/** What the row of the run with no what-if is called: the words the card and Simulate's list have for it. */
export const NO_WHAT_IF = 'No what-if'

/** A value as text in which the order of an object's keys does not count: two that say the same read the same. */
export function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, one]) => one !== undefined)
    return `{${entries
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, one]) => `${JSON.stringify(key)}:${stable(one)}`)
      .join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/**
 * The changes a ground of the trail stands on (`TriedRun.ground`, `Kept.ground`: nothing
 * for a scenario with no change of its own, else the JSON of its own changes). It is read, never written here:
 * `groundOf` of `src/factory/waits` is its one writer. Reading it by its changes, a ground written with its keys
 * in another order, or as the JSON of no changes, is still the same round. Null: a ground that is no list of
 * changes.
 */
function changesOf(ground: string): unknown[] | null {
  if (ground === '') return []
  try {
    const parsed: unknown = JSON.parse(ground)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** The place of a what-if among the things to try: the place of its entry in the playbook; after them all when it is no entry's. */
function placeOf(whatIf: WhatIf): number {
  const at = whatIf.play === undefined ? -1 : PLAYS.findIndex((play) => play.id === whatIf.play)
  return at < 0 ? Number.POSITIVE_INFINITY : at
}

/** At most this many changes of a ground are said in words over its rows; the rest are counted: "… and 2 more". */
const MOST_IN_WORDS = 3

/**
 * The line over the rows of a round before (T3.5): "Before, as drawn:". With the drawing in hand
 * a ground is named by its changes in words, each as a what-if of that one change is
 * named by itself, in the scenario's order: "Before, on top of Reviewers: works all hours · Reviewers: 6 at
 * once:"; the first three, then how many more. Without the drawing: for a ground that was kept, the names of what
 * was kept to make it, looked up in `kept` by the fingerprint: the thing to try of each keep whose ground this one
 * stands on, in the order they were kept, when the last of them left exactly this ground; else `sayBefore`'s own
 * words for a ground no keep made.
 */
function beforeWords(ground: string, kept: readonly Kept[], graph: FactoryGraph | undefined): string {
  const changes = changesOf(ground)
  if (changes === null) return sayBefore([], null)
  if (changes.length === 0) return sayBefore([], 0)
  if (graph) {
    const words = changes.slice(0, MOST_IN_WORDS).map((change) => whatIfName([change as ScenarioChange], graph))
    const more = changes.length - words.length
    if (more > 0) words[words.length - 1] = `${words[words.length - 1]} and ${more} more`
    return sayBefore(words, changes.length)
  }
  const said = changes.map(stable)
  const names: string[] = []
  let whole = false
  for (const keep of kept) {
    const left = changesOf(keep.ground)
    // A keep this ground stands on: what it left is the beginning of this ground.
    if (left === null || left.length === 0 || left.length > said.length || !left.every((change, index) => stable(change) === said[index])) continue
    const name = keep.play === null ? undefined : PLAYS.find((play) => play.id === keep.play)?.name
    if (name === undefined) return sayBefore([], changes.length)
    if (!names.includes(name)) names.push(name)
    if (left.length === said.length) whole = true
  }
  return whole ? sayBefore(names, changes.length) : sayBefore([], changes.length)
}

/**
 * What a change of a ground sets for the whole run, as "Keep this change and look for the next bottleneck" reads it when a later keep sets
 * the same number of the same shape (`keepInScenario` puts the new change in the place of the old one): where it
 * is set and each field it sets. None for a change that is for a while, and for one that cannot be read.
 */
function setsOf(change: unknown): string[] {
  if (change === null || typeof change !== 'object') return []
  const { target, set, from, until } = change as { target?: unknown; set?: unknown; from?: unknown; until?: unknown }
  if (from !== undefined || until !== undefined || set === null || typeof set !== 'object') return []
  const where = stable(target)
  return Object.keys(set).map((field) => `${where}|${field}`)
}

/**
 * The rows of the dock (T3.5), in its order:
 *
 * 1. "No what-if".
 * 2. Every what-if of the scenario: those of the playbook first, in its order, then the others as the file has
 *    them. Each with the numbers of the newest whole record the trail has for it on this round's ground; one
 *    with none has no numbers ("not run yet in this session").
 * 3. The trials of "Prove it" that are in no file (their name begins "Trial: "), the newest of each name, in the
 *    order they were last run (the order `proofAsks` lists them, which `shownBy` reads them in): `trial`, with
 *    no what-if.
 * 4. The rows of the rounds before, the round just before first: each row the trail has of that ground, the
 *    newest of each, "No what-if" first, with the line that names the ground in `before`.
 *
 * The round in hand is the one whose ground is the scenario's as it is now (`groundOf`: its own changes without
 * their words). Another ground of the trail is a round before only while the scenario's own changes still stand
 * on it: each of its changes is one of the scenario's own, or is one for the whole run
 * whose every number the scenario still sets at that shape for the whole run, whatever the value: a later keep
 * of the same number at the same shape takes the place of the earlier change (6 at once, then 7 kept in its
 * place), and the round that was kept from is still a round before. And the trail heard of it before it first
 * heard of the round in hand. A round that was undone is left out (its ground has a change the scenario no
 * longer makes, or it was begun after the round in hand); its rows stay in the trail, and come back with a redo.
 *
 * `kept`: what "Keep this change and look for the next bottleneck" kept, from the view's store, so that a round before is named by what
 * was kept; without it such a round is said by how many changes it stood on. `graph`:
 * the drawing; with it a round before is named by its changes in words, as T3.5 has it ("Before, on top of
 * Reviewers: works all hours:"), whether a keep made its ground or a hand.
 *
 * A row of the trail whose what-if the scenario no longer has, and that is no trial, is left out of the round in
 * hand: a what-if a person deleted is not in the table. In a round before it stays, under the name the trail
 * has for it: "Keep this change and look for the next bottleneck" takes the what-if it kept out of the scenario, and the row of what was
 * kept is the one that round is remembered by (T3.5: "the rows of the ground before stay").
 */
export function triedRows(scenario: Scenario, trail: readonly TriedRun[], kept: readonly Kept[] = [], graph?: FactoryGraph): Tried[] {
  const whatIfs = scenario.whatIfs ?? []
  const byId = new Map<ID, WhatIf>(whatIfs.map((whatIf) => [whatIf.id, whatIf]))
  // A round is the changes its ground stands on, however the ground is written; one that cannot be read is itself.
  const roundOf = new Map<string, string>()
  const round = (ground: string): string => {
    let known = roundOf.get(ground)
    if (known === undefined) {
      const changes = changesOf(ground)
      known = changes === null ? `?${ground}` : stable(changes)
      roundOf.set(ground, known)
    }
    return known
  }
  // The round in hand: the ground of the scenario as it is now, by its one writer.
  const now = round(groundOf(scenario))

  // The newest row of the trail for each thing that was run, round by round: a what-if by its id, "No what-if"
  // as itself, a trial by its name; and a what-if the scenario no longer has, which is no trial, as gone.
  // A trial is a row that says so (`TriedRun.trial`, written by the runtime), or one whose name does.
  const keyOf = (row: TriedRun): string => (row.whatIf === null ? 'none' : byId.has(row.whatIf) ? `id:${row.whatIf}` : row.trial === true || isTrial(row.name) ? `trial:${row.name}` : `gone:${row.whatIf}`)
  const rounds = new Map<string, { ground: string; rows: Map<string, TriedRun>; first: number; last: number }>()
  trail.forEach((row, index) => {
    const key = keyOf(row)
    const of = round(row.ground)
    let held = rounds.get(of)
    if (!held) rounds.set(of, (held = { ground: row.ground, rows: new Map(), first: index, last: index }))
    // Run again, a row takes the place of the newest: the order is that of the last time each was run.
    held.rows.delete(key)
    held.rows.set(key, row)
    held.last = index
  })
  // What a row of the trail says of its run: its numbers, what it outgrew, where its bottleneck was, and the one shape it changed.
  const numbers = (row: TriedRun | undefined): Pick<Tried, 'totals' | 'outgrew' | 'constraint' | 'at'> => ({
    totals: row ? row.summary.totals : null,
    ...(row?.summary.outgrew === undefined ? {} : { outgrew: row.summary.outgrew }),
    constraint: row ? row.constraint : null,
    ...(row?.at === undefined ? {} : { at: row.at }),
  })

  const here = rounds.get(now)?.rows
  const rows: Tried[] = [{ whatIf: null, name: NO_WHAT_IF, play: null, by: null, ...numbers(here?.get('none')), before: null, trial: false }]

  const ordered = whatIfs.map((whatIf, index) => ({ whatIf, index, place: placeOf(whatIf) })).sort((a, b) => (a.place === b.place ? a.index - b.index : a.place < b.place ? -1 : 1))
  for (const { whatIf } of ordered) {
    rows.push({ whatIf: whatIf.id, name: whatIf.name, play: whatIf.play ?? null, by: whatIf.by ?? null, ...numbers(here?.get(`id:${whatIf.id}`)), before: null, trial: false })
  }

  if (here) {
    for (const [key, row] of here) {
      if (key.startsWith('trial:')) rows.push({ whatIf: null, name: row.name, play: null, by: null, ...numbers(row), before: null, trial: true })
    }
  }

  // A round before stands under the round in hand: each of its ground's changes is one of the scenario's own, or
  // sets for the whole run only numbers the scenario still sets there for the whole run (a later keep put its
  // change in that one's place). A ground that cannot be read as changes is not known to.
  const ownChanges = changesOf(groundOf(scenario)) ?? []
  const own = new Set(ownChanges.map(stable))
  const ownSets = new Set(ownChanges.flatMap(setsOf))
  const under = (ground: string): boolean => {
    const changes = changesOf(ground)
    if (changes === null) return false
    return changes.every((change) => {
      if (own.has(stable(change))) return true
      const sets = setsOf(change)
      return sets.length > 0 && sets.every((one) => ownSets.has(one))
    })
  }
  // And it was begun before the round in hand: a keep that was undone left a round the trail heard of later.
  const begun = rounds.get(now)?.first ?? Number.POSITIVE_INFINITY
  // The rounds before, the one just before first: the order in which the trail last heard of each ground, backwards.
  const earlier = [...rounds.entries()].filter(([of, held]) => of !== now && held.first < begun && under(held.ground)).sort((a, b) => b[1].last - a[1].last)
  for (const [, held] of earlier) {
    const before = beforeWords(held.ground, kept, graph)
    // "No what-if" leads its round, as it leads the table; the others in the order they were last run.
    const inOrder = [...held.rows].sort((a, b) => Number(b[0] === 'none') - Number(a[0] === 'none'))
    for (const [key, row] of inOrder) {
      const whatIf = row.whatIf === null ? undefined : byId.get(row.whatIf)
      const trial = key.startsWith('trial:')
      rows.push({
        // What was kept is no what-if of the scenario any more: its row stays with the round it was run on, under
        // the id and the name it had, so that it is taken neither for "No what-if" nor for a trial.
        whatIf: whatIf ? whatIf.id : trial ? null : row.whatIf,
        name: whatIf ? whatIf.name : row.whatIf === null ? NO_WHAT_IF : row.name,
        play: whatIf?.play ?? null,
        by: whatIf?.by ?? null,
        ...numbers(row),
        before,
        trial,
      })
    }
  }
  return rows
}
