import type { ArchDocument } from '../../model/types'
import type { FactoryGraph } from '../engine/types'
import { LEVELS, RULES, TITLES } from './rules'
import type { Sighting } from './rules'
import type { Finding, FindingCode } from './types'

/**
 * The rulebook: the rules of a drawing that are in force, as one list. The six rules the app ships are its first
 * rows, put in by the call that a rule added later comes in by: whoever reads a row reads the row, and nothing
 * asks where it came from. The list of what to fix (advice.ts) runs every row of it.
 *
 * The closed tables of rules.ts (`RULES`, `LEVELS`, `TITLES`, `CODE_ORDER`) stay what the app ships: the six rows
 * are made from them, and a rule that is added lives here, beside them, never in them.
 *
 * Pure: no React, no store. Module state, one copy in each process.
 */

/** One rule of a drawing. */
export interface RuleRow {
  /** What its findings are named by: the code of a rule the app ships, or the id of the extension that added the rule. */
  code: string
  /** Where its findings are listed: 'warning' under "Worth fixing", 'hint' under "Ideas". Never 'error': only the engine knows that a drawing will not run. */
  level: Exclude<Finding['level'], 'error'>
  /** Its short name, for the plate on the stage: "No review on the way". */
  title: string
  /** What it sees in the whole document, one sighting for each shape, every diagram once. The list says each under this row's code, level and short name. */
  find(doc: ArchDocument, graph: FactoryGraph): Sighting[]
}

/** Where each rule the app ships stands: its place in `RULES`. */
const SHIPPED_PLACES: ReadonlyMap<string, number> = new Map(RULES.map((rule, place) => [rule.code, place]))

/**
 * The order of the rulebook: the rules the app ships in the order of `RULES`, then every other rule by its code.
 * Never by when a rule came in: a tab, the server and a command line take rules in at moments of their own, and
 * the numbers of the list one of them made are repeated to a person who reads another's.
 */
function byPlace(a: RuleRow, b: RuleRow): number {
  const place = (row: RuleRow): number => SHIPPED_PLACES.get(row.code) ?? RULES.length
  return place(a) - place(b) || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)
}

/** One registration of a row: what its take-back takes out, and nothing else that was registered under the code. */
interface Registration {
  row: RuleRow
}

/**
 * Under each code, every registration that was not taken back, in the order they came. The last one's row is in
 * force; the ones before it wait, and the last of them has its place back when the one in force is taken back.
 * No code is kept with nothing under it.
 */
const registered = new Map<string, Registration[]>()
let inForce: readonly RuleRow[] = []
const listeners = new Set<() => void>()

/** The row in force among the registrations under one code: the one that came last. */
function inForceOf(under: readonly Registration[]): RuleRow {
  return under[under.length - 1].row
}

function changed(): void {
  inForce = [...registered.values()].map(inForceOf).sort(byPlace)
  for (const listener of [...listeners]) {
    try {
      listener()
    } catch {
      // The rulebook has changed whether or not this listener could follow: its fall costs neither the
      // listeners after it their word nor the caller what takes its rule back.
    }
  }
}

/** The short name the closed tables hold for a code: one of the six rules' or of the engine's. Undefined for any other code. */
function tableTitle(code: string): string | undefined {
  return Object.hasOwn(TITLES, code) ? TITLES[code as FindingCode] : undefined
}

/**
 * Whether a code of the closed tables is spoken for: an engine's code always, since it is no rule's; one of the
 * six's once its rule is in force, which is from the moment this module has loaded.
 */
function isSpokenFor(code: string): boolean {
  return SHIPPED_PLACES.has(code) ? registered.has(code) : tableTitle(code) !== undefined
}

/**
 * Puts a rule in force. Answers the function that takes it back. A rule registered under a code that has a rule
 * stands in place of it, and gives the place back when it is taken back: a look at a rule that is in force does
 * not cost a person their rule when the look ends.
 *
 * Refuses a code of the closed tables that is spoken for: the six stay in force as the tables have them, and an
 * engine's code keeps the table's short name. A rule that is added lives beside the tables, under a code of its own.
 */
export function registerRule(row: RuleRow): () => void {
  if (isSpokenFor(row.code)) throw new Error(`"${row.code}" is a code of the app's own list: a rule that is added needs a code of its own.`)
  const registration: Registration = { row }
  registered.set(row.code, [...(registered.get(row.code) ?? []), registration])
  changed()
  return () => {
    const under = registered.get(row.code) ?? []
    if (!under.includes(registration)) return
    const left = under.filter((other) => other !== registration)
    if (left.length > 0) registered.set(row.code, left)
    else registered.delete(row.code)
    // A row that waited for its place goes without a word: the rule in force is the one it was.
    if (under.at(-1) === registration) changed()
  }
}

/** Every rule in force, in the order of the rulebook. The same list until a rule comes or goes. */
export function rulesInForce(): readonly RuleRow[] {
  return inForce
}

/** Tells when a rule comes into force or goes out of it. Answers what stops it. */
export function onRulesChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The short name of a code: a rule's from its row, any other code's from the table. Undefined for a code that neither knows. */
export function titleOfCode(code: string): string | undefined {
  const under = registered.get(code)
  return under ? inForceOf(under).title : tableTitle(code)
}

// The table types every code's level alike. That none of the six stands under "Will not run" is held by
// rulebook.test.ts, as rules.test.ts holds each of them to an idea.
for (const { code, find } of RULES) registerRule({ code, level: LEVELS[code] as RuleRow['level'], title: TITLES[code], find })
