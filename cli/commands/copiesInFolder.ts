import { originalsFirst, ringOf, ringSteps } from '../../src/api/copyOrder'
import { MOST_THINGS_OF_ORIGINALS, originalsNamed, readOriginals, thingsOf } from '../../src/api/originals'
import type { Originals } from '../../src/api/originals'
import type { Workspace } from '../../server'
import { showBare } from '../../src/api/fields'
import type { ArchDocument } from '../../src/model/types'
import { CliError, EXIT } from '../errors'

/**
 * The copies that the files of a folder of operations take of each other's diagrams (./newFromFolder.ts). An
 * original of the folder is tried and made before the diagram that holds its copy, and it is held as it was drawn
 * for that one; an original that the folder does not make is read from the workspace.
 */
export interface CopiesInFolder {
  /** The ids that the folder makes, each after the originals of its copies. */
  order: readonly string[]
  /** The originals of the folder that this diagram holds copies of. */
  of: (id: string) => readonly string[]
  /** Why no order of making serves this diagram: it holds a copy of one that holds a copy of it. Undefined where one does. */
  ring: (id: string) => string | undefined
  /** Keeps what was drawn, where another diagram of the folder holds a copy of it, or the caller asks for it again. */
  hold: (id: string, doc: ArchDocument, again: boolean) => void
  /** Forgets it, before it is drawn anew or where it is refused. */
  drop: (id: string) => void
  /**
   * The originals that the operations of a diagram name. `standing`: the folder's own diagram is not to be made, and the
   * one of that id in the workspace is the original.
   * @throws CliError for an original of the folder that was refused
   */
  read: (id: string, ops: readonly unknown[], workspace: Workspace, standing: (original: string) => boolean) => Promise<Originals | undefined>
}

/** How many shapes and connectors the drawings that are held for others hold together. */
const MOST_HELD = MOST_THINGS_OF_ORIGINALS

export const wasRefused = (original: string, how = 'refused'): CliError => new CliError(`It holds a copy of ${showBare(original)}, which was ${how}.`, EXIT.refused)

/** `files`: the diagrams that the folder makes. `most`: see `MOST_HELD`. */
export function copiesInFolder(files: ReadonlyArray<{ id: string; ops: readonly unknown[] }>, most = MOST_HELD): CopiesInFolder {
  const made = new Set(files.map(({ id }) => id))
  const originals = new Map(files.map(({ id, ops }) => [id, named(ops).filter((one) => one !== id && made.has(one))]))
  const wanted = new Set([...originals.values()].flat())
  const drawn = new Map<string, ArchDocument>()
  let held = 0
  return {
    order: originalsFirst([...made], originals),
    of: (id) => originals.get(id) ?? [],
    ring: (id) => {
      const ring = ringOf(id, originals, () => true)
      return ring && `It holds a copy of ${ringSteps(ring)}: none of them can be made first. Take one of these copies out.`
    },
    hold: (id, doc, again) => {
      if (!wanted.has(id) && !again) return
      const more = thingsOf(doc)
      if (held + more > most) throw new CliError(`The diagrams of this folder that hold copies of each other have more than ${most.toLocaleString('en-US')} shapes and connectors together. Make the originals first, from a folder of their own: the others then read them from the workspace.`, EXIT.refused)
      held += more
      drawn.set(id, doc)
    },
    drop: (id) => {
      const doc = drawn.get(id)
      if (doc !== undefined) held -= thingsOf(doc)
      drawn.delete(id)
    },
    read: (id, ops, workspace, standing) =>
      readOriginals(ops, id, {
        read: async (one) => {
          if (!made.has(one) || standing(one)) return workspace.readOne(one)
          const doc = drawn.get(one)
          if (doc === undefined) throw wasRefused(one)
          return { doc }
        },
        list: async () => {
          const there = await workspace.list()
          return [...there, ...[...made].filter((one) => !there.some((other) => other.id === one)).map((one) => ({ id: one, name: one }))]
        },
      }),
  }
}

/** The diagrams that the operations take copies of. Where they name more than one batch may, that is said when they are tried. */
function named(ops: readonly unknown[]): string[] {
  try {
    return [...originalsNamed(ops, undefined).keys()]
  } catch {
    return []
  }
}
