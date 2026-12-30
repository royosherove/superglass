import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Who can ask the registry of npm, held by the text of the sources: the program's own start alone makes the
 * asker that reaches it, and the command `update` alone asks.
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const ASKER = 'cli/update/ask'
const CHECK = 'cli/update/check'

/** Every source file of the product and its scripts that is no test, by its path from the root, with its text. */
const SOURCES: Array<[file: string, text: string]> = ['cli', 'server', 'mcp', 'scripts', 'src'].flatMap((folder) =>
  (readdirSync(path.join(ROOT, folder), { recursive: true }) as string[])
    .map((name) => path.posix.join(folder, name.split(path.sep).join('/')))
    .filter((file) => /\.(ts|tsx|mts|mjs|js)$/.test(file) && !/\.test\.|\/node_modules\//.test(file))
    .sort()
    .map((file): [string, string] => [file, readFileSync(path.join(ROOT, file), 'utf8')]),
)

/** The names that a file takes from a module, by its plain imports: `types` where the import is of types alone. */
function taken(file: string, text: string, module: string): Array<{ names: string[]; types: boolean }> {
  return [...text.matchAll(/import (type )?\{([^}]*)\} from '([^']+)'/g)]
    .filter(([, , , from]) => from.startsWith('.') && path.posix.join(path.posix.dirname(file), from) === module)
    .map(([, types, names]) => ({ names: names.split(',').map((name) => name.trim()), types: types !== undefined }))
}

/** The files that take a name from a module as a value. */
function takers(module: string, name: string): string[] {
  return SOURCES.filter(([file, text]) => taken(file, text, module).some(({ names, types }) => !types && names.includes(name))).map(([file]) => file)
}

/** The files of the asker's own folder that name its module, in any form of an import or an export. */
function namingInFolder(sources: Array<[file: string, text: string]>): string[] {
  return sources.filter(([file, text]) => file.startsWith('cli/update/') && file !== `${ASKER}.ts` && /['"`]\.\/ask(\.ts)?['"`]/.test(text)).map(([file]) => file)
}

/** The files that name the stand-in registry of the tests, the stand-in itself apart. */
function namingStandIn(sources: Array<[file: string, text: string]>): string[] {
  return sources.filter(([file, text]) => file !== 'cli/update/registryStandIn.ts' && /registryStandIn/.test(text)).map(([file]) => file)
}

describe('who asks the registry of npm', () => {
  it('reads the sources: reading nothing is no pass', () => {
    expect(SOURCES.length).toBeGreaterThan(1000)
    expect(takers('cli/io', 'processIo')).toContain('cli/main.ts')
  })

  it('only the program’s own start takes the dial that reaches a network; the stand-in of the tests wraps it for a port of this computer', () => {
    expect(takers(ASKER, 'dial')).toEqual(['cli/main.ts', 'cli/update/registryStandIn.ts'])
  })

  it('only the check asks, and only the command update runs the check', () => {
    expect(takers(ASKER, 'askLatest')).toEqual(['cli/update/check.ts'])
    expect(takers(CHECK, 'checkForNewer')).toEqual(['cli/commands/update.ts'])
  })

  it('only serve takes the asker of the check for a server: the one place that hands a server whom to ask', () => {
    expect(takers(CHECK, 'askerOf')).toEqual(['cli/commands/running.ts'])
  })

  it('inside its own folder the asker is named by the check and by the stand-in of the tests alone, in any form: a re-export, a whole module and an import when asked hand the dial on unseen', () => {
    expect(namingInFolder(SOURCES)).toEqual(['cli/update/check.ts', 'cli/update/registryStandIn.ts'])
    for (const road of ["export { dial } from './ask'", "import * as ask from './ask'", 'const { dial } = await import("./ask")']) {
      expect(namingInFolder([...SOURCES, ['cli/update/road.ts', road]])).toContain('cli/update/road.ts')
    }
  })

  it('only the program’s own start hands a command what starts npm; the stand-in of the tests starts with it the made-up command line that it laid', () => {
    expect(takers('cli/update/programRun', 'runProgram')).toEqual(['cli/main.ts', 'cli/update/npmStandIn.ts'])
    expect(takers('cli/update/install', 'installUpdate')).toEqual(['cli/update/byPress.ts', 'cli/update/updateByCommand.ts'])
  })

  it('only serve hands a server what installs: a server that another program starts installs nothing', () => {
    expect(takers('cli/update/byPress', 'byPress')).toEqual(['cli/commands/running.ts'])
  })

  it('no file that is no test names the stand-in registry: the dial that it hands out is the system’s own', () => {
    expect(namingStandIn(SOURCES)).toEqual([])
    expect(namingStandIn([...SOURCES, ['cli/commands/road.ts', "import { startRegistry } from '../update/registryStandIn'"]])).toEqual(['cli/commands/road.ts'])
  })

  it('no file names the asker or the check in another way than a plain import, and none of the server names them at all', () => {
    const naming = SOURCES.filter(([file, text]) => !file.startsWith('cli/update/') && /update\/(ask|check)\b/.test(text)).map(([file]) => file)
    expect(naming).toEqual(['cli/commands/running.ts', 'cli/commands/update.ts', 'cli/io.ts', 'cli/main.ts'])
    for (const file of naming) {
      const text = SOURCES.find(([one]) => one === file)![1]
      expect(text.match(/update\/(ask|check)\b/g)).toHaveLength(taken(file, text, ASKER).length + taken(file, text, CHECK).length)
    }
  })
})
