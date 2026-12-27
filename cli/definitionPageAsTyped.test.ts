import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { diagramFile, startServer } from '../server'
import type { RunningServer } from '../server'
import { definitionFileOf } from '../src/api/definitionFile'
import { loadMap } from '../src/definition/map'
import { ENDING } from '../src/import/definition/definitionBounds'
import { parseDocument } from '../src/model/validate'
import { NAME } from '../src/name.mjs'
import { read } from '../src/testing/pages'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * docs/definition.md, run as it is printed: every line of its fenced blocks that begins with the command is cut
 * out of the page and typed in a folder of these rows, in the order of the page, and its curl line is asked of a
 * server of these rows. The bytes, the refusals and the help of the command are held by the rows of the command.
 */

const PAGE = read('docs/definition.md')

/** The words of a line as a shell reads them: a part in single quotes is one word. */
const wordsOf = (line: string): string[] => [...line.matchAll(/'([^']*)'|(\S+)/g)].map(([, quoted, bare]) => quoted ?? bare)

/** The lines of the fenced blocks of the page, word by word: a line that ends in a backslash goes on in the next. */
const LINES = [...PAGE.matchAll(/^```sh\n([\s\S]*?)^```$/gm)].flatMap(([, block]) => block.replaceAll('\\\n', '').trimEnd().split('\n')).map(wordsOf)
const COMMANDS = LINES.filter(([first]) => first === NAME.command).map(([, ...args]) => args)
const CURL = LINES.find(([first]) => first === 'curl') ?? []

/** The word of a line after one of its flags. */
const after = (words: readonly string[], flag: string): string => words[words.indexOf(flag) + 1] ?? ''

/** What the sentences of the page name: the id that the copy of the example gets, the head over what is left out, the header of the answer. */
const ID = /the id of the copy, here\s+`([^`]+)`/.exec(PAGE)?.[1] ?? ''
const HEAD = /under `([^`]+)`/.exec(PAGE)?.[1] ?? ''
const HEADER = /The header `([^`]+)`/.exec(PAGE)?.[1] ?? ''

interface Ran {
  args: string[]
  code: number
  out: string[]
}

let root: string
let dir: string
let cwd: string
let server: RunningServer
/** The lines of the page in their order, each with how it ended and what it printed. */
const ran: Ran[] = []

/** The command, typed in the folder where a person of these rows stands, on the workspace of these rows. */
async function typed(args: string[]): Promise<Ran> {
  const out: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => out.push(text),
    outBytes: () => undefined,
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd,
    home: path.join(root, 'home'),
  }
  const code = await run([...args, '--dir', dir], io)
  return { args, code, out: out.join('\n').split('\n') }
}

/** The one line of the page that begins with this word of the command. */
const lineOf = (verb: string): Ran => ran.find(({ args }) => args[0] === verb) ?? { args: [], code: -1, out: [] }
/** What the export line of the page printed under its first line. */
const underWrote = (): string[] => lineOf('export').out.slice(1)
/** The file that the export line of the page names, as it lies where the person stands. */
const fileOfPage = (): Promise<string> => readFile(path.join(cwd, after(lineOf('export').args, '--out')), 'utf8')

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'definition-page-as-typed-'))
  dir = path.join(root, 'ws')
  cwd = path.join(root, 'stand')
  const appDir = path.join(root, 'no-app')
  for (const folder of [dir, cwd, appDir]) await mkdir(folder)
  for (const args of COMMANDS) ran.push(await typed(args))
  server = await startServer({ dir, port: 0, appDir, agents: false })
})

afterAll(async () => {
  await server.close()
  await rm(root, { recursive: true, force: true })
})

describe('docs/definition.md, typed as it is printed', () => {
  it('has three lines of the command, and each ends well in the order of the page', () => {
    expect(COMMANDS.map(([verb]) => verb)).toEqual(['example', 'export', 'new'])
    expect(ran.map(({ args, code }) => [args[0], code])).toEqual(COMMANDS.map(([verb]) => [verb, EXIT.ok]))
  })

  it('writes the file of the app under the name that the page says, and the file opened by the next line is written again the same', async () => {
    const name = after(lineOf('export').args, '--out')
    expect(name.endsWith(ENDING)).toBe(true)
    expect(after(lineOf('new').args, '--from')).toBe(name)
    const kept = parseDocument(JSON.parse(await readFile(diagramFile(dir, ID), 'utf8'))).doc
    const app = definitionFileOf(kept, await loadMap())
    if ('refused' in app) throw new Error(app.refused)
    expect(await fileOfPage()).toBe(app.text)
    const opened = /^Created "([^"]+)"/m.exec(lineOf('new').out.join('\n'))?.[1] ?? ''
    expect(opened).not.toBe(ID)
    const again = await typed(['export', opened, '--what', 'definition', '--out', `again${ENDING}`])
    expect(again.code).toBe(EXIT.ok)
    expect(await readFile(path.join(cwd, `again${ENDING}`), 'utf8')).toBe(app.text)
  })

  it('prints what the page says is printed: the id of the copy, and the head over what the file leaves out', () => {
    expect(ID).not.toBe('')
    expect(lineOf('example').out[0]).toContain(`"${ID}"`)
    expect(lineOf('export').args[1]).toBe(ID)
    expect(HEAD).not.toBe('')
    expect(underWrote()[1]).toBe(HEAD)
    expect(underWrote().length).toBeGreaterThan(2)
  })

  it('the route answers as the page types it: the same file under the name of the app, and the same lines in the header that the page names', async () => {
    const address = new URL(CURL.find((word) => word.startsWith('http://')) ?? '')
    expect(address.hostname).toBe('127.0.0.1')
    expect(address.pathname).toContain(`/${ID}/`)
    const [field, value] = after(CURL, '-H').split(': ')
    const answer = await fetch(`${server.url}${address.pathname}`, { method: after(CURL, '-X'), headers: { [field]: value }, body: after(CURL, '-d') })
    const body = await answer.text()
    expect(answer.status).toBe(200)
    expect(answer.headers.get('content-type')).toBe('application/yaml')
    expect(/filename="([^"]+)"/.exec(answer.headers.get('content-disposition') ?? '')?.[1]).toBe(`${ID}${ENDING}`)
    expect(body).toBe(await fileOfPage())
    expect(after(CURL, '-o')).toBe(after(lineOf('export').args, '--out'))
    expect(HEADER).not.toBe('')
    expect(answer.headers.get(HEADER)).toBe(encodeURIComponent(underWrote().join('\n')))
  })
})
