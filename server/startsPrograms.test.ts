import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Every place where the server's own code starts a program, each with what that program is handed. A key that
 * stands in the server's environment is meant for one agent's program (agent/childEnv.ts) and for no other
 * program: so a place that is not on this list turns the case red, and whoever adds one says here what its
 * program is handed, which is the environment without the keys (`withoutKeys`) unless it is an agent's own.
 * A program that is started for an agent (a turn's, and the two checks of the list) is handed no mark of an
 * agent session either (agent/sessionMarks.ts).
 */

const SERVER = path.dirname(fileURLToPath(import.meta.url))

interface Place {
  file: string
  /** How the line that starts the program begins, without its indent. */
  call: string
  /** What the call says of the environment, within its own lines. Empty where the line starts nothing itself. */
  handed: string
  rule: string
}

const PLACES: Place[] = [
  { file: 'agent/process.ts', call: 'const child = spawn(program, [...args], {', handed: 'env: standingIn(options.cwd, options.env),', rule: "an agent's program: the environment made for its recipe (agent/childEnv.ts), with its own keys, no other recipe's and no mark of an agent session; PWD names the folder it is started in" },
  { file: 'agent/startInFolder.ts', call: 'process.execve?.(file, argv, environment)', handed: 'environment', rule: "the launcher becomes that agent's program, with the environment it was started with" },
  { file: 'agent/process.ts', call: "else spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {", handed: 'env: withoutKeys(process.env)', rule: "the system's program that ends a tree of processes on Windows: no key" },
  { file: 'agent/harnesses.ts', call: 'execFile(file, args, {', handed: 'windowsHide: true, env }', rule: "the two checks of the list of agents, a program's version and who is signed in: no key and no mark of an agent session; who is signed in is not asked where the recipe's own key is set" },
  { file: 'agent/folderDialog.ts', call: 'const child = spawn(program, [...args], {', handed: 'env: withoutKeys(process.env)', rule: "the computer's own folder dialog: no key" },
  { file: 'render.ts', call: 'return await chromium.launch({', handed: 'env: withoutKeys(process.env)', rule: 'the headless browser of an export: no key' },
  { file: 'handOver.ts', call: 'const child = spawn(as.program, [...as.options, ...as.words], {', handed: 'env: { ...as.env, [START_WORD]: word }', rule: 'the app itself, which takes the place of this server: the whole environment that this server was started with, and the word that it takes out as it reads it' },
  { file: 'render.ts', call: 'const browser = await this.launch()', handed: '', rule: "the exporter's own method, which holds the place above" },
]

/** A module by which a program can be started. */
const STARTERS = /['"](?:node:)?(?:child_process|worker_threads|cluster)['"]|['"]playwright(?:-core)?['"]/
/** A call that starts one: of node:child_process by its name or as a method, a process that becomes another, a worker, a browser. */
const STARTS = /(?<![\w.])(?:spawn|spawnSync|exec|execSync|execFile|execFileSync|fork)\(|\.(?:spawn|spawnSync|execSync|execFile|execFileSync|fork)\(|\bexecve\b\??\.?\(|new Worker\(|\.launch(?:PersistentContext|Server)?\(/
/** How many lines of a call are read for what it hands on. */
const CALL_LINES = 6

/** The server's own code: not its cases, not what only they start, and not the stand-in agent, which is a program of its own. */
const isOwnCode = (file: string): boolean => /\.(?:ts|mts|mjs|js)$/.test(file) && !file.endsWith('.test.ts') && !file.split('/').includes('testing') && file !== 'agent/fake-harness.mjs'
const isRemark = (line: string): boolean => /^\s*(?:\/\/|\*|\/\*)/.test(line)

async function ownFiles(): Promise<Array<{ file: string; lines: string[] }>> {
  const entries = await readdir(SERVER, { recursive: true, withFileTypes: true })
  const files = entries.filter((entry) => entry.isFile()).map((entry) => path.relative(SERVER, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
  return Promise.all(files.filter(isOwnCode).map(async (file) => ({ file, lines: (await readFile(path.join(SERVER, file), 'utf8')).split('\n') })))
}

describe('the places where the server starts a program', () => {
  it('are the listed ones and no other: a new one is red until it is listed with what its program is handed', async () => {
    const found = (await ownFiles()).flatMap(({ file, lines }) => lines.filter((line) => !isRemark(line) && STARTS.test(line)).map((line) => `${file}: ${line.trim()}`))
    const listed = (line: string): Place[] => PLACES.filter((place) => line.startsWith(`${place.file}: ${place.call}`))
    expect(found.filter((line) => listed(line).length !== 1)).toEqual([])
    expect(PLACES.filter((place) => found.filter((line) => line.startsWith(`${place.file}: ${place.call}`)).length !== 1)).toEqual([])
  })

  it('are in the listed files alone: no other file of the server takes a module that starts programs', async () => {
    const takers = (await ownFiles()).filter(({ lines }) => lines.some((line) => !isRemark(line) && /\b(?:import|require)\b/.test(line) && STARTERS.test(line))).map(({ file }) => file)
    expect(takers.sort()).toEqual([...new Set(PLACES.map((place) => place.file))].filter((file) => file !== 'agent/startInFolder.ts').sort())
  })

  it.each(PLACES.filter((place) => place.handed !== ''))('$file: $rule', async ({ file, call, handed }) => {
    const lines = (await readFile(path.join(SERVER, file), 'utf8')).split('\n')
    const at = lines.findIndex((line) => line.trim().startsWith(call))
    expect(lines.slice(at, at + CALL_LINES).join('\n')).toContain(handed)
  })
})
