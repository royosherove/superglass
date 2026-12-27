import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { KEPT_IDS } from './shapeDrafts'

/**
 * The ids that the kept list holds, for a test that runs in a page: `keptIds` of ./shapeDrafts names the list
 * by an address beside its own, which a file that is made ready for a page takes for a picture of the app and
 * does not find. Here the path is joined from the folder of this file.
 */
export function keptIdsInAPage(): ReadonlySet<string> {
  return new Set(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../..', KEPT_IDS), 'utf8').split('\n'))
}
