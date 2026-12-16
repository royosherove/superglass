import { fileName } from '../../src/api/chatFiles'
import { seemsSecret } from '../../src/fromFile/secrets'
import type { Seems } from '../../src/fromFile/secrets'
import { seemsSecretStops } from '../../src/fromFile/words'

/**
 * Whether the names of one file of a chat's message read as those of a file of secrets (docs/agent.md, "The
 * folder the agent works in"). The table that the page asks where a file is added (src/fromFile/secrets.ts) is
 * asked here of names alone, with no text: this file takes in nothing that asks the disk or opens a file.
 */

/**
 * What the file at the end of a path may be called. A backslash parts a path on Windows and is a letter of a
 * name on every other system: there the name after the last slash is asked, and the name after either mark,
 * which is the one that a chat keeps and shows.
 */
function namesOf(whole: string, platform: NodeJS.Platform): string[] {
  const afterEither = fileName(whole)
  return platform === 'win32' ? [afterEither] : [...new Set([whole.slice(whole.lastIndexOf('/') + 1), afterEither])]
}

function knownBy(whole: string, platform: NodeJS.Platform): Seems | null {
  for (const name of namesOf(whole, platform)) {
    const seems = seemsSecret(name, '')
    if (seems !== null) return seems
  }
  return null
}

/**
 * The sentence that a message is refused with for one of its files, or null where the names of the file say
 * nothing. `written` is the path as the message has it and `real` the path of the file that it leads to. The
 * name as written is asked first; where the table knows the name of the real file alone, the sentence says
 * that the name leads to such a file, and not to which.
 */
export function fileSecret(written: string, real: string, platform: NodeJS.Platform = process.platform): string | null {
  const byItsName = knownBy(written, platform)
  const seems = byItsName ?? knownBy(real, platform)
  return seems === null ? null : seemsSecretStops(fileName(written), seems, 'send', byItsName === null)
}
