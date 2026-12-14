import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { variableWritten } from '../../src/api/variables.mjs'

/** What a stand-in does with the address it is handed: it adds it to a file beside itself. */
const KEEPS = '#!/bin/sh\nprintf \'%s\\n\' "$1" >> "${0%/*}/handed.txt"\n'

/** Windows opens through `cmd`, which no folder of a test can stand in for: a row that needs the stand-in is skipped there. */
export const NO_OPENER_STAND_IN = process.platform === 'win32'

/**
 * For the rows of a command that run with the opener on: a folder under `root` that holds stand-ins named as
 * the openers of macOS and Linux are. Each keeps the address it is handed and starts nothing. `env` leaves
 * the variable that turns the opener off out and names that folder as the whole PATH, so the opener of the
 * system is found on no computer. `handed` answers the addresses that were kept so far.
 */
export async function openerStandIn(root: string): Promise<{ env: NodeJS.ProcessEnv; handed: () => Promise<string[]> }> {
  const folder = path.join(root, 'opener')
  await mkdir(folder, { recursive: true })
  for (const name of ['xdg-open', 'open']) {
    // Written once: a stand-in that the command has just started reads its own file as it begins, and a second
    // writing at that moment would hand it an empty one, so that it keeps nothing.
    const made = await writeFile(path.join(folder, name), KEEPS, { flag: 'wx', mode: 0o755 }).then(
      () => true,
      (error: NodeJS.ErrnoException) => (error.code === 'EEXIST' ? false : Promise.reject(error)),
    )
    if (made) await chmod(path.join(folder, name), 0o755)
  }
  const handed = async (): Promise<string[]> => {
    try {
      return (await readFile(path.join(folder, 'handed.txt'), 'utf8')).split('\n').filter((line) => line !== '')
    } catch {
      // Nothing was handed yet: the file is made at the first address.
      return []
    }
  }
  return { env: { [variableWritten('NO_BROWSER')]: undefined, PATH: folder }, handed }
}
