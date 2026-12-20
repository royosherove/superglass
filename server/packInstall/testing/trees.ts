import fs from 'node:fs'
import path from 'node:path'
import { PACK_LIMITS } from '../../../src/extend/packs/manifest'
import { pictureToWrite } from '../../../src/extend/packs/writtenByInstall'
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

/** The bytes that an install writes of a file of a pack that it takes, by the file's name: a picture as the app keeps it, any other file as it is. */
export function asWritten(name: string, bytes: Buffer): Buffer {
  if (!name.toLowerCase().endsWith('.svg')) return bytes
  const form = pictureToWrite(bytes.toString('utf8'), PACK_LIMITS.svgBytes)
  if ('left' in form) throw new Error(`an install writes nothing of ${name}: ${form.left}`)
  return Buffer.from(form.writes)
}

/** Every name under a folder: a link with where it points, a file with what `ofFile` says of it. */
function named(folder: string, ofFile: (name: string, at: string) => string | number): string[] {
  return (fs.readdirSync(folder, { recursive: true }) as string[]).sort().map((name) => {
    const at = path.join(folder, name)
    const info = fs.lstatSync(at)
    if (info.isSymbolicLink()) return `${name} -> ${fs.readlinkSync(at)}`
    return info.isDirectory() ? `${name}/` : `${name} ${ofFile(name, at)}`
  })
}

/** Every name under a folder: a file with its bytes, a link with where it points. */
export const lies = (folder: string): string[] => named(folder, (_, at) => fs.lstatSync(at).size)

/** Every name under the folder of a pack, each file with as many bytes as an install writes of it. */
export const liesWritten = (folder: string): string[] => named(folder, (name, at) => asWritten(name, fs.readFileSync(at)).length)

/** Every name under the folder of a pack, each file with the bytes that an install writes of it. */
export const holdsWritten = (folder: string): string[] => named(folder, (name, at) => asWritten(name, fs.readFileSync(at)).toString('base64'))
