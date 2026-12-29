import { NOT_TRIED } from './lookAddress'
import { startInstall, writePack } from './write'
import type { CameFrom, ShownPack } from './write'

/**
 * The packs of one install, written one after another: the one loop of `superglass pack install` and of the
 * install window. What each of them says of an install is made from the lists that this answers.
 */

/** A pack that an install writes: `replaces` is the folder in `packs/` that the plan showed as replaced, or null, and `cameFrom` where a pack of an address came from, or null. */
export interface PackToWrite {
  pack: ShownPack
  replaces: string | null
  cameFrom: CameFrom | null
}

/** What an install wrote, in the four lists of `superglass pack install --json`, each in the order of the packs, and the writer's sentence where it stopped: the pack it stopped at is then the first of `notInstalled`. */
export interface Installed {
  lists: { installed: string[]; replaced: { id: string; to: string }[]; notInstalled: { id: string; why: string }[]; originNotKept: string[] }
  stopped: string | null
}

/** Writes the packs, each of an address with the note of where it came from. The first that the writer refuses ends the install: the packs after it are not tried. */
export async function writePacks(workspace: string, packs: readonly PackToWrite[]): Promise<Installed> {
  const installing = startInstall(workspace)
  const lists: Installed['lists'] = { installed: [], replaced: [], notInstalled: [], originNotKept: [] }
  for (const [at, { pack, replaces, cameFrom }] of packs.entries()) {
    const { id } = pack.row
    const written = await writePack(installing, pack, replaces, new Date(), cameFrom)
    if (!written.ok) {
      lists.notInstalled.push({ id, why: written.said }, ...packs.slice(at + 1).map((left) => ({ id: left.pack.row.id, why: NOT_TRIED })))
      return { lists, stopped: written.said }
    }
    lists.installed.push(id)
    if (written.moved !== null) lists.replaced.push({ id, to: written.moved })
    if (written.originNotKept) lists.originNotKept.push(id)
  }
  return { lists, stopped: null }
}
