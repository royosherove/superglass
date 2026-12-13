import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Who makes a server look for a newer release, held by the text of the sources: a server asks only where it is
 * handed its asker, and the listed files alone hand one.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** The files that hand a server the option, each with why. A second one is red until it is listed here. */
const HAND_IT: Array<{ file: string; why: string }> = [
  { file: 'cli/commands/running.ts', why: 'superglass serve in the foreground: start and serve --background reach it through the process that they start' },
]

/** The own code of the server, the command line and the MCP process: not their cases, and not what only they start. */
const isOwnCode = (file: string): boolean => /\.(?:ts|mts|mjs|js)$/.test(file) && !file.endsWith('.test.ts') && !file.split('/').includes('testing')

const OWN: Array<[file: string, text: string]> = ['server', 'cli', 'mcp'].flatMap((folder) =>
  (readdirSync(path.join(ROOT, folder), { recursive: true }) as string[])
    .map((name) => path.posix.join(folder, name.split(path.sep).join('/')))
    .filter(isOwnCode)
    .sort()
    .map((file): [string, string] => [file, readFileSync(path.join(ROOT, file), 'utf8')]),
)

/** The files that write the option as a key of what they hand on. The server's own file declares it and reads it. */
function handing(sources: Array<[file: string, text: string]>): string[] {
  return sources.filter(([file, text]) => file !== 'server/app.ts' && /\bupdateCheck\s*[:,}]/.test(text)).map(([file]) => file)
}

describe('who hands a server the check for a newer release', () => {
  it('reads the sources: reading nothing is no pass', () => {
    expect(OWN.length).toBeGreaterThan(100)
    expect(OWN.find(([file]) => file === 'server/app.ts')?.[1]).toMatch(/\bupdateCheck\?: UpdateCheck\b/)
  })

  it('are the listed files and no other: a new one is red until it is listed with why', () => {
    expect(handing(OWN)).toEqual(HAND_IT.map(({ file }) => file))
    expect(handing([...OWN, ['mcp/road.ts', 'startServer({ dir, updateCheck: { ask, registry, installed } })'], ['cli/road.ts', 'startServer({ dir, updateCheck })']])).toEqual([...HAND_IT.map(({ file }) => file), 'mcp/road.ts', 'cli/road.ts'])
  })

  it('no file of the server names the module of the asker or the host of a registry: a server has the asker that it is handed, or none', () => {
    const naming = OWN.filter(([file, text]) => file.startsWith('server/') && /update\/(ask|check|registryStandIn)\b|npmjs|registry\.[a-z]+\.[a-z]+/.test(text)).map(([file]) => file)
    expect(naming).toEqual([])
  })
})
