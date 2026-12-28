import { titleRowOf } from '../geometry/zoneTitle'
import { AWS_CONCEPTS, CONCEPTS, runsLike } from './defaults'
import { lettersOf, widestOf } from './letters'
import { cutTo, oneLine, withoutLoneHalves } from './line'
import { SAYS_NOTHING } from './shapeState'
import type { NodeItem } from './types'

/**
 * The account id of an account zone (`NodeItem.accountId`): the id that a cloud gives the account that the zone
 * stands for, as a person or an agent writes it. It is text, never a number: an id of AWS is 12 digits and may
 * begin with 0. Nothing holds it to a form.
 */

/** How long an account id may be, in characters as the `length` of a text counts them. */
export const ACCOUNT_ID_MAX_LENGTH = 40

/** The concept that an account zone runs as. */
const ACCOUNT_ZONE = 'cloud-account'

/** The AWS account. A copy of the app without the pack of AWS keeps this id on a shape and cannot say what it runs as. */
const AWS_ACCOUNT_ZONE = 'aws-account'

/** True for a shape that is an account zone: one whose concept is the account zone, or runs as it, or is the AWS account. */
export function isAccountZone(shape: Pick<NodeItem, 'concept'>): boolean {
  return shape.concept !== undefined && (shape.concept === AWS_ACCOUNT_ZONE || runsLike(shape.concept) === ACCOUNT_ZONE)
}

/** The ids of the shipped concepts that make an account zone of a shape, the plain one first. */
export function accountZoneConcepts(): string[] {
  return [...CONCEPTS, ...AWS_CONCEPTS].map((concept) => concept.id).filter((id) => runsLike(id) === ACCOUNT_ZONE)
}

/**
 * A text as a drawing keeps it as an account id: one line (`oneLine`). A text that says nothing is no id. It is
 * not cut: how long an id may be is held by whoever takes it.
 */
export function accountIdOf(written: string): string | undefined {
  const id = oneLine(written)
  return SAYS_NOTHING.test(id) ? undefined : id
}

/** Text a drawing keeps as an account id: 1 to 40 characters as `accountIdOf` keeps them. */
export function isAccountId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= ACCOUNT_ID_MAX_LENGTH && accountIdOf(value) === value
}

/**
 * The id of an account zone as it is shown: read anew as a drawing keeps one (`accountIdOf`), so it is one line
 * with no control character and no mark of direction, of 40 characters at the most and with no half of a pair.
 * Undefined for a shape that is no account zone, and for a zone whose id shows nothing.
 */
export function accountIdShown(shape: Pick<NodeItem, 'concept' | 'accountId'>): string | undefined {
  return shape.accountId === undefined || !isAccountZone(shape) ? undefined : accountIdSaid(shape.accountId)
}

/** A kept id as a drawing shows it and a sentence says it (see `accountIdShown`); undefined where it shows nothing. */
export function accountIdSaid(kept: string): string | undefined {
  const whole = accountIdOf(withoutLoneHalves(kept))
  return whole === undefined || whole.length <= ACCOUNT_ID_MAX_LENGTH ? whole : accountIdOf(cutTo(whole, ACCOUNT_ID_MAX_LENGTH))
}

/** What stands for the letters that a cut takes off the end of a line. */
export const CUT = '…'

/** The fewest letters that a cut line keeps before its "…". */
export const CUT_KEEPS = 3

/**
 * How many of its first letters a line keeps in a row: all where the row holds them, `widths` saying how wide
 * each is; else those that the row holds beside a "…" that is `cut` wide, three at the least.
 */
export function keptInRow(widths: readonly number[], row: number, cut: number): number {
  if (widths.reduce((sum, width) => sum + width, 0) <= row) return widths.length
  const beside = row - cut
  let kept = 0
  for (let used = 0; kept < widths.length && (kept < CUT_KEEPS || used + widths[kept] <= beside); kept++) used += widths[kept]
  return kept
}

/** The first `kept` of these letters as a line: whole where it keeps them all, else with a "…" at its end and no blank before it. */
export function cutAfter(letters: readonly string[], kept: number): string {
  return kept >= letters.length ? letters.join('') : `${letters.slice(0, kept).join('').trimEnd()}${CUT}`
}

/**
 * The line that an account zone says under its name: its id as it is shown, whole where the row of the zone's
 * title holds it (`titleRowOf`), each letter counted as wide as it is drawn at the most (`widestOf`). A longer
 * id keeps the first letters that the row holds beside a "…", three at the least; an id that would lose one
 * letter alone stays whole. A letter is whole: a base is not parted from the marks that join it.
 */
export function accountIdLine(zone: NodeItem): string | undefined {
  const id = accountIdShown(zone)
  if (id === undefined) return undefined
  const letters = [...lettersOf(id)]
  const kept = keptInRow(letters.map(widestOf), titleRowOf(zone), widestOf(CUT))
  return kept >= letters.length - 1 ? id : cutAfter(letters, kept)
}
