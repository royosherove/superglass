import { realpathSync } from 'node:fs'
import path from 'node:path'
import { EARLIER, NAME, type NameWords } from '../../src/name.mjs'

type Commanded = Pick<NameWords, 'command'>

/**
 * What the command says where it was started by a name that it had before, or nothing. `startedBy` is the path
 * that Node was given for the program. `npm link` and a global install lay a link for each key of `bin` in
 * package.json, and that file keeps the command of an earlier name as a key: started by such a link, the path
 * ends with the word that was typed. `npx` with the old word, in the folder, starts the program by such a link
 * of its own, and the sentence is said there too. The shim that npm writes on Windows starts the program by its
 * file's own path: there the old word works too, and nothing is said.
 */
export function nowNamed(startedBy: string | undefined, name: Commanded = NAME, earlier: readonly Commanded[] = EARLIER): string | undefined {
  const typed = path.basename(startedBy ?? '')
  if (typed === name.command || !earlier.some(({ command }) => command === typed)) return undefined
  return `${typed} is now ${name.command}: the old name keeps working for now.`
}

/**
 * Says the new command, once, where the program was started by an old one: on the stream that `say` writes to.
 * With `--json` it says nothing: a failure is then one JSON object on that stream, and nothing may stand before it.
 * It then gives `argv[1]` the path of the file itself: `start` starts its server by that path, and a child that
 * was started by the old link would say the sentence a second time. A path that names no file stays as it was
 * given: Node finds a program by its ending too (`node olden` for a file `olden.js`).
 */
export function sayTheNewCommand(argv: string[], say: (line: string) => void, name: Commanded = NAME, earlier: readonly Commanded[] = EARLIER): void {
  const said = nowNamed(argv[1], name, earlier)
  if (said === undefined) return
  if (!argv.slice(2).includes('--json')) say(`${said}\n`)
  try {
    argv[1] = realpathSync(argv[1])
  } catch {
    // No file has this path: Node found the program by its ending.
  }
}
