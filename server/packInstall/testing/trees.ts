import fs from 'node:fs'
import path from 'node:path'
import type { Held } from '../../../src/solid/model/testing/repositoryZip'

/** FOR TESTS ALONE: a folder of this computer read as the tree that a row lays or packs, and a folder said name by name. */

/** The page in the folder of the example pack: what `pack check --page` prints of it. It is no file of the pack, so an install writes none. */
export const PACK_PAGE = 'README.md'

/** The names of a pack's folder without its page: what an install of the pack writes. */
export const withoutPage = (names: string[]): string[] => names.filter((name) => name.split(' ')[0] !== PACK_PAGE)

/** What a folder holds, as a row lays one or packs one into a zip: every file by its text. */
export function treeOf(folder: string): Held {
  return Object.fromEntries(fs.readdirSync(folder, { withFileTypes: true }).map((entry) => [entry.name, entry.isDirectory() ? treeOf(path.join(folder, entry.name)) : fs.readFileSync(path.join(folder, entry.name), 'utf8')]))
}

/** Every name under a folder: a file with its bytes, a link with where it points. */
export function lies(folder: string): string[] {
  return (fs.readdirSync(folder, { recursive: true }) as string[]).sort().map((name) => {
    const info = fs.lstatSync(path.join(folder, name))
    return info.isSymbolicLink() ? `${name} -> ${fs.readlinkSync(path.join(folder, name))}` : info.isDirectory() ? `${name}/` : `${name} ${info.size}`
  })
}
