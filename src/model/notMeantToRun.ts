import type { ArchDocument, FactoryDoc } from './types'

/**
 * THE MARK of a drawing that is not meant to run as a factory (an architecture drawing): `factory.picture`,
 * absent in every other document and written only when true. This file has its one reader and its one writer;
 * what rests while it stands is src/factory/picture.ts.
 */

/** True while the drawing is marked as not meant to run as a factory. */
export function notMeantToRun(doc: Pick<ArchDocument, 'factory'>): boolean {
  return doc.factory?.picture === true
}

/** Sets the mark or takes it off, in place: nothing is written for a drawing that is meant to run. */
export function markNotMeantToRun(factory: FactoryDoc, marked: boolean): void {
  if (marked) factory.picture = true
  else delete factory.picture
}
