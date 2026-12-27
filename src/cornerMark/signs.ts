import type { NodeItem } from '../model/types'

/**
 * The picture that a zone wears before its title: the row that says which zone wears which picture, by the
 * concept of the zone. A picture is named by the id of a picture of its maker that the app ships
 * (builtin/aws/official, handed out by src/art/official), and is drawn exactly as that file draws it. Nothing
 * here reads the list of concepts: the pictures of the app ask this row while that list is still being laid.
 */

/** The sign of a zone: the id of its picture, and what it says to whoever rests the pointer on it (the name of its concept). */
export interface Sign {
  artwork: string
  says: string
}

/** Concept of a zone to the sign it wears. */
const SIGNS: ReadonlyMap<string, Sign> = new Map([['aws-account', { artwork: 'aws-res-organizations-account', says: 'AWS account' }]])

/** The concepts whose zones wear a sign. */
export function signedConcepts(): string[] {
  return [...SIGNS.keys()]
}

/** The sign that this shape wears: that of its concept, where the shape is a zone. Undefined for every other shape. */
export function signOf({ kind, concept }: Partial<Pick<NodeItem, 'kind' | 'concept'>>): Sign | undefined {
  return kind === 'zone' && concept !== undefined ? SIGNS.get(concept) : undefined
}
