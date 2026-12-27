import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'

/*
 * For rows about the picture that an AWS account zone wears before its title: a drawing of one such zone, and
 * what a text holds of the picture.
 */

const [FILE] = Object.values(import.meta.glob('../../../builtin/aws/official/resources/aws-res-organizations-account.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)
/** The outline of the shipped picture, as its file says it. */
const OUTLINE = / d="([^"]+)"/.exec(FILE)?.[1] ?? ''
/** What stands where a picture has not come: a square of the picture's side in its colour. */
const SQUARE = /<rect x="0" y="0" width="60" height="60" fill="#e7157b"\/>/g

/** A drawing of one zone of a concept, named Payments. */
export function zoneDrawing(concept: string): ArchDocument {
  const doc = createDocument('Accounts')
  const zone = createNode({ id: 'zone', concept, layerId: doc.layers[0].id, label: 'Payments' })
  doc.nodes.zone = { ...zone, size: { ...zone.size, width: 420, depth: 240 } }
  return doc
}

/** How often a text holds the outline of the picture, a square in its place, and a use of either. */
export function signIn(text: string): { outlines: number; squares: number; uses: number } {
  if (OUTLINE === '') throw new Error('the picture of an account has no outline')
  return { outlines: text.split(OUTLINE).length - 1, squares: text.match(SQUARE)?.length ?? 0, uses: text.match(/<use [^>]*picture-aws-res-organizations-account/g)?.length ?? 0 }
}
