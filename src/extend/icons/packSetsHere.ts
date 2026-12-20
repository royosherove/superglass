import { isShapeTheme, registerShapeTheme } from '../../art/registry'
import { known, onKnownChanged } from '../known'
import type { PackSetFiles } from '../packs/manifest'
import { packIconSet, packSetId } from '../packs/packIconSet'
import { makerOf } from './handOver'
import { iconsKind } from './kind'

/**
 * The icon sets of the packs of a workspace in a process that has no page (the server's, the command line's on a
 * folder), beside the sets of the shelf (./here.ts). While a pack stands its set is a shape theme of the process
 * under the id that `packSetId` makes, so the catalogue lists it, an operation puts a drawing in it, and a shape
 * added to a drawing of the set is the set's in size and colour.
 *
 * A pack's folder changes with no notice, so nothing is kept for good: whoever answers of sets asks for a look
 * first (`lookAtPackSets`), and a set is given back when the look no longer hands it, or hands other files. A
 * set that was given back is at rest in the registry, as every set from outside (src/art/registry.ts): a drawing
 * that names it keeps its look.
 *
 * Two sets never share an id. A set is never laid over one that stands, and a held set goes the moment this
 * process's list of extensions comes to hold an icon set under its id, before that set is taken in.
 *
 * Pure: it reads no folder. The reader of the packs hands what it read and checked, and the files go through
 * the one function that makes the content of a pack's set of them (`packIconSet`).
 */

/** The icon set of a pack that stands, as the reading of the pack hands it. */
export interface PackSetHanded {
  /** The name of the pack's folder: the id of its set is made of it. */
  folder: string
  name: string
  about: string
  /** The files of the set as the app writes them out: the same object for as long as no file of the set moved. */
  files: PackSetFiles
}

/** Hands the sets of the packs that stand now; null where the folder was looked at already in this turn of the process. */
export type PackSetsLook = () => readonly PackSetHanded[] | null

let look: PackSetsLook | null = null
const held = new Map<string, { handed: PackSetHanded; giveBack: () => void }>()

function giveBack(id: string): void {
  held.get(id)?.giveBack()
  held.delete(id)
}

function leaveToTheShelf(): void {
  for (const { id, extension } of known()) if (extension?.kind === iconsKind.id) giveBack(id)
}

/** From now on this process holds the sets that `looks` hands: those of one workspace, the one that was named last. */
export function takePackSetsHere(looks: PackSetsLook): void {
  if (look === null) onKnownChanged(leaveToTheShelf)
  look = looks
}

const same = (a: PackSetHanded, b: PackSetHanded): boolean => a.files === b.files && a.name === b.name && a.about === b.about

/** Brings the sets that this process holds in line with the packs that stand. Nothing in a process that was handed none, and in a turn that looked already. */
export function lookAtPackSets(): void {
  const handed = look?.()
  if (!handed) return
  const stand = new Map<string, PackSetHanded>()
  for (const set of handed) {
    const id = packSetId(set.folder)
    if (id !== null) stand.set(id, set)
  }
  for (const [id, { handed: was }] of [...held]) {
    const now = stand.get(id)
    if (!now || !same(now, was)) giveBack(id)
  }
  for (const [id, set] of stand) {
    if (isShapeTheme(id)) continue
    const { content } = packIconSet(set.files)
    if (content === null) continue
    held.set(id, { handed: set, giveBack: registerShapeTheme({ id, name: set.name, description: set.about }, content.pictures, makerOf(content)) })
  }
}
