import { AWS_CONCEPTS, CONCEPTS, runsLike } from './defaults'
import { oneLine } from './line'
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

/** True for a shape that is an account zone: one whose concept is the account zone, or runs as it (the AWS account). */
export function isAccountZone(shape: Pick<NodeItem, 'concept'>): boolean {
  return shape.concept !== undefined && runsLike(shape.concept) === ACCOUNT_ZONE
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
