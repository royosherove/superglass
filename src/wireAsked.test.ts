import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { placesOf } from '../scripts/name-guard.mjs'
import { headerNames, pageMarkNames } from './api/wire.mjs'

/**
 * A header that follows the technical word, a mark of the page that the server hands out and the name that the
 * server's health answers are written by the one module (src/api/wire.mjs): a header and a mark under every
 * word that is read. Held by the sources: a file that typed one would write one word alone, and a copy of the
 * other half that knows another word would not find it.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const MODULE = 'src/api/wire.mjs'
const SOURCE = /^(?:src|server|cli|mcp)\/.*\.[cm]?[jt]sx?$/
const TEST = /\.test\.[cm]?[jt]sx?$/

/** How often each of these files hands the one maker who asks: once for each place that sends a request. */
const WHO_ASKS = {
  'cli/client.ts': 1,
  'src/extend/remote.ts': 1,
  'src/extend/workspace.ts': 1,
  'src/remote/files.ts': 2,
  'src/remote/sync.ts': 4,
  'src/ui/insideCopy/followCopyHere.ts': 1,
  'src/ui/agent/workspace.ts': 1,
  'src/ui/voice/server.ts': 1,
}

/**
 * The places of a file where code that runs types a header that follows the technical word, or a mark of the
 * page, by the guard's own reading: a word that stands right behind `x-` and before a dash and a letter, or
 * right before the name of a mark where that name ends. A comment and a test's own file keep their letters.
 */
const typedSpellings = (file: string, text: string) =>
  placesOf(file, text).filter(({ kind, word, index }) => {
    const [before, after] = [text.slice(0, index), text.slice(index + word.length)]
    return kind === 'code that runs' && ((/(?<![\w-])x-$/i.test(before) && /^-[a-z]/i.test(after)) || /^-(?:server|extensions|packs)(?![\w-])/.test(after))
  })

/**
 * The sources of the app, the server, the command line and the MCP process, each with its text: by git's own
 * list, with the files that git does not hold yet and does not leave out.
 */
function sources(): [file: string, text: string][] {
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'src', 'server', 'cli', 'mcp'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const files = listed.split('\0').filter((file) => SOURCE.test(file) && existsSync(join(ROOT, file)))
  return files.sort().map((file) => [file, readFileSync(join(ROOT, file), 'utf8')])
}

describe('who writes what the server and its callers say to each other', () => {
  const SOURCES = sources().filter(([file]) => !TEST.test(file))

  it('no running code of the app, the server, the command line and the MCP process types a header that follows the technical word, or a mark of the page that the server hands out: each asks the one module', () => {
    // Reading nothing is no pass: the guard's reading finds each spelling that code types, and none in a comment.
    const spellings = [...headerNames('client'), ...pageMarkNames('server')]
    expect(spellings.map((spelling) => typedSpellings('cli/made-up.ts', `const said = '${spelling}'`).length)).toEqual(spellings.map(() => 1))
    expect(typedSpellings('cli/made-up.ts', `// ${spellings.join(', ')}`)).toEqual([])
    expect(SOURCES.map(([file]) => file)).toEqual(expect.arrayContaining([MODULE, 'server/app.ts', 'cli/client.ts', 'mcp/backend.ts']))
    expect(SOURCES.filter(([file, text]) => typedSpellings(file, text).length > 0).map(([file]) => file)).toEqual([])
  })

  it('twelve places of the app that send a request say who asks, each through the one maker', () => {
    const asks = (text: string): number => text.split('headersSaying({ client:').length - 1
    expect(Object.fromEntries(SOURCES.filter(([, text]) => asks(text) > 0).map(([file, text]) => [file, asks(text)]))).toEqual(WHO_ASKS)
  })

  it('no file but the one module asks the declaration for the head of a header, the head of a mark or the health’s name, the unit tests apart', () => {
    expect(SOURCES.filter(([, text]) => /\bTECH\.(?:header|pageMark|healthName)\b/.test(text)).map(([file]) => file)).toEqual([MODULE])
  })
})
