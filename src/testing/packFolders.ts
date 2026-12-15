import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const BUILTIN = path.resolve(import.meta.dirname, '../../builtin')

/** A name as the alphabet reads it: its letters and its digits, small. */
const letters = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '')

/**
 * The packs that ship shapes, as the folders of builtin/ say them: each pack's name with how many files of shapes
 * its folder holds, from A to Z by the names' letters and digits. `ofMakers`: in their place the packs of cloud
 * makers' services, which the others leave out: those whose small file says both that they stay off the left bar
 * (`"bar": false`) and a `notice`, as src/model/cloudMakers.ts says it for the app. It reads the disk and loads
 * nothing of the catalogue, so a browser test can read it too.
 */
export function shippedPacks(ofMakers = false): Array<[string, number]> {
  return readdirSync(BUILTIN)
    .flatMap((folder): Array<[string, number]> => {
      const shapes = path.join(BUILTIN, folder, 'shapes')
      if (!existsSync(shapes)) return []
      const about = readdirSync(path.join(BUILTIN, folder)).find((file) => file.endsWith('-pack.json'))!
      const { name, bar, notice } = JSON.parse(readFileSync(path.join(BUILTIN, folder, about), 'utf8')) as { name: string; bar?: boolean; notice?: string }
      return (bar === false && notice !== undefined) === ofMakers ? [[name, readdirSync(shapes).filter((file) => file.endsWith('.json')).length]] : []
    })
    .sort(([a], [b]) => (letters(a) < letters(b) ? -1 : 1))
}
