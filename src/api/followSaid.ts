import type { ArchDocument, ID } from '../model/types'
import { ringWalked } from './copyOrder'
import { idToCopy, isRecord } from './fields'
import { holdsCopyOf } from './originals'
import type { Originals } from './originals'

/**
 * A copy that follows its original by itself ("live" of insertDiagram and updateFromOriginal): what the operations
 * answer of it, and why one cannot. Who brings such a copy up to date is server/copiesFollow.ts.
 */

/** What an operation asked of a copy: to follow its original from now on, or no more. */
export interface Follows {
  diagram: ID
  from: string
  live: boolean
}

/** What following means, and how it ends. */
export const FOLLOWS_WHILE = 'what changes there comes here by itself, as long as nothing in the copy is changed here. updateFromOriginal with "live": false turns that off.'

/** Why a copy of this original cannot follow it; undefined where it can. */
export function whyNoFollowing(of: string, original: ArchDocument, originals: Originals | undefined): string | undefined {
  if (originals === undefined) return undefined
  if (holdsCopyOf(original, originals.itself)) return `${idToCopy(of)} holds a copy of this diagram, so each would grow at every change of the other.`
  const ring = originals.ring?.(of)
  return ring && `this diagram would follow itself: ${ringWalked(ring)}. Each would grow at every change.`
}

/** What the operations of a batch asked of copies: read from an answer of any version. */
export const followsOf = (results: ReadonlyArray<{ follows?: unknown }>): Follows[] =>
  results.flatMap(({ follows }) => (Array.isArray(follows) ? (follows as unknown[]) : [])).flatMap((one) => (isRecord(one) && typeof one.diagram === 'string' && typeof one.from === 'string' && typeof one.live === 'boolean' ? [{ diagram: one.diagram, from: one.from, live: one.live }] : []))
