import { SHIPPED_SETS } from '../../art/shippedSets'
import { NAME } from '../../name.mjs'
import type { KindRow, KindWork } from '../kinds'
import type { IconsContent } from './work'

/**
 * The kind "icons": a set of pictures for the shapes, which the app calls an icon set.
 * `src/extend/builtInKinds.ts` registers the kind from two names of this file and nothing else of it:
 *
 *   `iconsKind`: the row. Small, and in the first download: this file imports nothing that reads a set's
 *                pictures, and loads its examples (./examples) only when one is asked for.
 *   `iconsWork`: what loads the work (./work.ts: the check over `checkIconSet` of src/art/check.ts, the
 *                sentence for the card, the papers a set had). The grammar, the table of signs and the check
 *                come with it, never with the app's start.
 *
 * The contract of an icon set, number 1 (every word of it is held by src/art/check.ts):
 *
 *     "content": {
 *       "pictures": { "ephemeral-agent": "<svg viewBox=\"0 0 96 96\" ...>...</svg>", ... },
 *       "grammar":  { "paper": "#0b3d91", "ink": "#ffffff", "pen": 2, "dash": true, "corner": 4,
 *                     "frames": { "Agents": "hexagon", "People": "person", "else": "square" }, "sign": "glyph" } }
 *
 * A set gives pictures, a grammar, or both; a picture wins for its concept. From a grammar the app makes a
 * picture for EVERY concept, so a set is whole in one look from one sentence: begin with a grammar, and add
 * pictures only for the concepts a person names.
 */

/**
 * The sets the app ships, as its choosers name them: each as its pack's small file names it
 * (src/art/shippedSets.ts, which holds no picture), then Classic shapes (it is listed as built in and is no set
 * of pictures). Pure: the row is in the first download and reads no registry. A test holds it to
 * `shapeThemes()`.
 */
export const BUILT_IN_SETS: readonly { id: string; name: string }[] = [...SHIPPED_SETS.map(({ id, name }) => ({ id, name })), { id: 'classic', name: 'Classic shapes' }]

/** What a card says of an icon set that it is about to add or to install: the set waits to be chosen. */
export const SET_WAITS = 'It changes no drawing until you choose it.'

export const iconsKind: KindRow = {
  id: 'icons',
  name: 'Icon set',
  plural: 'Icon sets',
  contract: 1,
  about: `A new look for the shapes that ${NAME.display} already has. It adds no shape.`,
  ask: 'make me a set of icons like ...',
  keeps: 3,
  inPack: true,
  builtIn: () => BUILT_IN_SETS,
  examples: () => import('./examples').then((module) => module.iconExamples()),
  contractText: () => import('./contract').then((module) => module.iconsContractText()),
}

export type { IconsContent } from './work'

/** Loads the work of the kind: its check and its sentence. */
export function iconsWork(): Promise<KindWork<IconsContent>> {
  return import('./work').then((module) => module.iconsWork)
}
