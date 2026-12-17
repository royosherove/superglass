import type { ImportSample } from '../../format'

/** A small D2 file of our own make. It begins with the word that a text STL begins with, so that a teller must go by its name. */
export const sample: ImportSample = {
  name: 'solid.d2',
  bytes: new TextEncoder().encode('solid state -> cache: reads\ncache -> Quokka store\n'),
  shapes: 3,
  connectors: 2,
  word: 'Quokka',
}
