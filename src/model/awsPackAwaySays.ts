/**
 * What the app says of a drawing whose shapes come from the pack of AWS while this copy of the app does not hold
 * that pack (`awsPackAway.ts`): how many of its shapes they are, counted over every diagram of the drawing, and
 * the one sentence. The sentence holds the count alone: no word of the drawing's file stands in it.
 */
import { NAME } from '../name.mjs'
import { isAwsIdAway } from './defaults'
import { everyContent } from './factory'
import type { ArchDocument } from './types'

/** The name of the pack of AWS: what its command is called, and what the sentence calls it where the command is not there. */
export const AWS_PACK_NAME = 'AWS services'

/** How many shapes of a drawing, in every diagram of it, name an id of the pack of AWS that this copy does not hold. */
export function awsShapesAway(doc: ArchDocument): number {
  let shapes = 0
  for (const content of everyContent(doc)) {
    for (const node of Object.values(content.nodes)) if (isAwsIdAway(node.concept)) shapes++
  }
  return shapes
}

/** The one sentence of a drawing that holds so many such shapes; null while it holds none. */
export function awsPackAwaySays(shapes: number): string | null {
  if (shapes === 0) return null
  const from = `the pack ${AWS_PACK_NAME}, which is not in this copy of ${NAME.display}`
  return shapes === 1
    ? `1 shape of this drawing comes from ${from}: it keeps its name and runs as a plain shape.`
    : `${shapes.toLocaleString('en-US')} shapes of this drawing come from ${from}: they keep their names and run as plain shapes.`
}
