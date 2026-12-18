import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { startServer, Workspace } from '../server'
import type { RunningServer } from '../server'
import { contractOf } from '../src/api/extensions'
import { kinds } from '../src/extend/kinds'
import type { Shelf } from '../src/extend/shelf'
import costs from '../src/extend/view/examples/costs.superglass-ext.json'
import { BESIDE_THE_BUILT_IN } from '../src/extend/view/kind'
import { NAME, TECH } from '../src/name.mjs'
import { loadSample } from '../src/samples'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * `superglass extension`, run in-process: against a server of the test's own and its shelf of extensions
 * (`running.extensions`), and on a workspace folder with no server. Every line printed is the sentence the MCP
 * server's tool answers.
 */

const DIAGRAM = 'ticket-to-pull-request'

let root: string
let running: RunningServer
let shelf: Shelf
let file: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-extend-'))
  const dir = path.join(root, 'diagrams')
  await mkdir(dir, { recursive: true })
  running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app') })
  shelf = running.extensions
  const document = loadSample(DIAGRAM)
  if (!document) throw new Error(`The example "${DIAGRAM}" did not load`)
  await running.workspace.create({ id: DIAGRAM, document })
  file = path.join(root, 'costs.superglass-ext.json')
  await writeFile(file, JSON.stringify(costs))
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

beforeEach(() => {
  for (const entry of shelf.list()) shelf.remove(entry.id, 'person')
})

interface Ran {
  code: number
  out: string
  err: string
}

/** One command line. Nothing listens on port 1, so a command finds only the server it is pointed at. */
async function arch3d(args: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const onServer = (...args: string[]): Promise<Ran> => arch3d(['extension', ...args, '--server', running.url])

describe('superglass extension, on a server', () => {
  it('add OFFERS, and says where the button is and how to add at once', async () => {
    const added = await onServer('add', file)
    expect(added).toMatchObject({ code: EXIT.ok, out: 'Kept as offered: Costs. Add it with the button on its card in the app, or again with --accept.' })
    expect(shelf.read('x-costs')).toMatchObject({ accepted: false, by: 'person' })
  })

  it('add --accept adds at once, as the person\'s', async () => {
    const added = await onServer('add', file, '--accept')
    expect(added.out).toBe('Added Costs. It shows in the app now; File, Extensions switches it off or takes it out.')
    expect(shelf.read('x-costs')).toMatchObject({ accepted: true, by: 'person' })
  })

  it('lists what there is, and shows one as it is kept', async () => {
    await onServer('add', file, '--accept')
    const listed = await onServer('list')
    expect(listed.out).toContain('- Views: Build (build), Story (story), Simulate (simulate), Observe (observe), Bottleneck (bottleneck)')
    expect(listed.out).toContain('- "Costs" (x-costs): a view added by a person, on.')
    // At a terminal the list names the command that prints a contract, never an agent's tool.
    expect(listed.out).toContain('Its contract (number 1) in full: superglass extension contract view.')
    expect(listed.out).not.toContain('get_extensions')
    expect(JSON.parse((await onServer('show', 'x-costs')).out)).toMatchObject({ id: 'x-costs', accepted: true })
    expect(JSON.parse((await onServer('list', '--json')).out).extensions).toMatchObject([{ id: 'x-costs', kind: 'view', accepted: true }])
  })

  it('off, on, remove and undo each say the tool\'s sentence', async () => {
    await onServer('add', file, '--accept')
    expect((await onServer('off', 'x-costs')).out).toBe('Switched off Costs.')
    expect((await onServer('on', 'x-costs')).out).toBe('Switched on Costs.')
    expect((await onServer('remove', 'x-costs')).out).toBe('Took out Costs. The person can put it back in File, Extensions.')
    expect(shelf.read('x-costs')).toBeUndefined()
    expect((await onServer('undo', 'x-costs')).out).toBe('Put back Costs as it was before the last change.')
    expect(shelf.read('x-costs')).toMatchObject({ accepted: true, on: true })
  })

  it('try says what it would show on a diagram, and keeps nothing', async () => {
    const tried = await onServer('try', file, '--diagram', DIAGRAM)
    expect(tried.out.split('\n')[0]).toBe('It passes.')
    expect(tried.out).toContain('Card: ')
    expect(shelf.list()).toEqual([])
  })

  it('an id that is not there exits with 3, in the shelf\'s sentence', async () => {
    expect(await onServer('remove', 'x-cost')).toMatchObject({ code: EXIT.notFound, err: 'superglass: There is no extension "x-cost". Extensions: none.' })
  })

  it('what is built in is refused in a sentence', async () => {
    expect(await onServer('remove', 'build')).toMatchObject({ code: EXIT.refused, err: 'superglass: Build is built in and cannot be taken out.' })
    expect(await onServer('off', 'build')).toMatchObject({ code: EXIT.refused, err: 'superglass: Build is built in and cannot be switched off or changed.' })
  })

  it('a file that does not pass is refused with every fault, and one that is not JSON is not sent', async () => {
    const faulty = path.join(root, 'faulty.superglass-ext.json')
    await writeFile(faulty, JSON.stringify({ ...costs, name: '' }))
    const refused = await onServer('add', faulty)
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err.split('\n')[0]).toBe('superglass: This extension was not taken: it has 1 fault.')
    expect(refused.err).toContain('- "name" must be its name')
    await writeFile(faulty, 'not json')
    expect(await onServer('add', faulty)).toMatchObject({ code: EXIT.refused, err: `superglass: ${faulty} is not JSON, so it is not an extension.` })
    expect(shelf.list()).toEqual([])
  })

  it('a diagram given as a file is refused: an extension is kept in a workspace', async () => {
    const tried = await onServer('try', file, '--diagram', './flow.superglass.json')
    expect(tried).toMatchObject({ code: EXIT.usage })
    expect(tried.err).toContain('An extension is kept in a workspace: name its folder with --dir, or a server.')
  })
})

describe('superglass extension, on a workspace folder with no server', () => {
  let dir: string
  const onFolder = (...args: string[]): Promise<Ran> => arch3d(['extension', ...args, '--dir', dir])
  const kept = async (): Promise<Record<string, unknown> | null> => {
    const text = await readFile(path.join(dir, 'extensions', 'x-costs.superglass-ext.json'), 'utf8').catch(() => null)
    return text === null ? null : (JSON.parse(text) as Record<string, unknown>)
  }

  beforeEach(async () => {
    dir = await mkdtemp(path.join(root, 'folder-'))
    const document = loadSample(DIAGRAM)
    if (!document) throw new Error(`The example "${DIAGRAM}" did not load`)
    await new Workspace(dir).create({ id: DIAGRAM, document })
  })

  it('contract prints the kind\'s contract with no folder asked, and refuses a kind that is not one with the list', async () => {
    expect((await arch3d(['extension', 'contract', 'view'])).out).toBe(await contractOf('view'))
    const refused = await arch3d(['extension', 'contract', 'plugin'])
    expect(refused.code).toBe(EXIT.usage)
    expect(refused.err).toContain(`There is no kind "plugin". Kinds: ${kinds().map((kind) => kind.id).join(', ')}.`)
  })

  it('try says what the file would show on the folder\'s diagram, and keeps nothing', async () => {
    const tried = await onFolder('try', file, '--diagram', DIAGRAM)
    expect(tried.out.split('\n')[0]).toBe('It passes.')
    expect(tried.out).toContain('Card: ')
    expect(await kept()).toBeNull()
  })

  it('add offers: the file is kept in the folder, not accepted, by a person', async () => {
    expect((await onFolder('add', file)).out).toBe('Kept as offered: Costs. Add it with the button on its card in the app, or again with --accept.')
    expect(await kept()).toMatchObject({ id: 'x-costs', accepted: false, by: 'person', on: true })
  })

  it('add --accept adds at once, and list names it', async () => {
    expect((await onFolder('add', file, '--accept')).out).toBe('Added Costs. It shows in the app now; File, Extensions switches it off or takes it out.')
    expect(await kept()).toMatchObject({ accepted: true })
    expect((await onFolder('list')).out).toContain('- "Costs" (x-costs): a view added by a person, on.')
  })

  it('off and on switch it in the folder\'s file', async () => {
    await onFolder('add', file, '--accept')
    expect((await onFolder('off', 'x-costs')).out).toBe('Switched off Costs.')
    expect(await kept()).toMatchObject({ on: false })
    expect((await onFolder('on', 'x-costs')).out).toBe('Switched on Costs.')
    expect(await kept()).toMatchObject({ on: true })
  })

  it('remove takes the file out and undo puts it back', async () => {
    await onFolder('add', file, '--accept')
    expect((await onFolder('remove', 'x-costs')).out).toBe('Took out Costs. The person can put it back in File, Extensions.')
    expect(await kept()).toBeNull()
    expect((await onFolder('undo', 'x-costs')).out).toBe('Put back Costs as it was before the last change.')
    expect(await kept()).toMatchObject({ accepted: true, on: true })
  })

  it('an id that is not there exits with 3, in the shelf\'s sentence', async () => {
    expect(await onFolder('show', 'x-cost')).toMatchObject({ code: EXIT.notFound, err: 'superglass: There is no extension "x-cost". Extensions: none.' })
  })

  it('list says an id that has two files in one line that names both, and off answers that there is no such extension', async () => {
    await onFolder('add', file, '--accept')
    const names = TECH.extension.read.map((end) => `x-costs${end}`)
    const text = await readFile(path.join(dir, 'extensions', `x-costs${TECH.extension.written}`), 'utf8')
    for (const name of names) await writeFile(path.join(dir, 'extensions', name), text)
    const line = `- x-costs: its file is not read. It has 2 files in the workspace's folder "extensions", ${names.join(' and ')}: the app reads none of them until only one is left (move the others out or rename them).`
    expect((await onFolder('list')).out.split('\n')).toContain(line)
    expect(await onFolder('off', 'x-costs')).toMatchObject({ code: EXIT.notFound, err: 'superglass: There is no extension "x-costs". Extensions: none.' })
  })

  it('list says a file that is not read by its name, on one line with its marks written out', async () => {
    const marks = (...units: number[]): string => String.fromCharCode(...units)
    const name = `x-a${marks(0x202e)}${marks(27)}[31m${marks(10)}Added: b${marks(0x85)}`
    await mkdir(path.join(dir, 'extensions'), { recursive: true })
    await writeFile(path.join(dir, 'extensions', `${name}${TECH.extension.written}`), 'no description')
    const listed = (await onFolder('list')).out.split('\n')
    expect(listed.slice(listed.indexOf('Added:') + 1)).toEqual(['- x-a\\u202e\\u001b[31m\\nAdded: b\\u0085: its file is not read. This is not an extension: the text is not JSON.'])
  })
})

describe('one list, whether a server or the folder is asked', () => {
  let dir: string
  const onFolder = (...args: string[]): Promise<Ran> => arch3d(['extension', ...args, '--dir', dir])

  beforeEach(async () => {
    dir = await mkdtemp(path.join(root, 'both-'))
  })

  it('names what was taken out, with the command that puts it back', async () => {
    const gone = 'Taken out ("superglass extension undo <id>" puts one back, and so does File, Extensions in the app):\n- "Costs" (x-costs): a view that was added.'
    await onServer('add', file, '--accept')
    await onServer('remove', 'x-costs')
    expect((await onServer('list')).out).toContain(gone)
    await onFolder('add', file, '--accept')
    await onFolder('remove', 'x-costs')
    expect((await onFolder('list')).out).toContain(gone)
  })

  it('answers the same fields as JSON from both', async () => {
    const fields = async (listed: Promise<Ran>): Promise<string[]> => Object.keys(JSON.parse((await listed).out) as object)
    expect(await fields(onFolder('list', '--json'))).toEqual(await fields(onServer('list', '--json')))
  })
})

describe('the help', () => {
  it('says what can be added from the registered kinds, each with its sentence', async () => {
    const help = (await arch3d(['extension', '--help'])).out
    for (const kind of kinds()) expect(help).toContain(`  ${kind.id.padEnd(22)} ${kind.about}`)
    expect(help).toContain(`(kind: ${kinds().map((kind) => kind.id).join(', ')})`)
  })

  it('shows try with the id of a diagram, and docs/extensions.md shows the same line', async () => {
    const example = `${NAME.command} extension try costs${TECH.extension.written} --diagram ticket-line\n`
    expect((await arch3d(['extension', '--help'])).out).toContain(`  ${example}`)
    expect(await readFile(new URL('../docs/extensions.md', import.meta.url), 'utf8')).toContain(`    ${example}`)
  })
})

describe('mistakes on the command line', () => {
  it('an unknown verb and a missing argument are usage errors that say what is allowed', async () => {
    const verb = await arch3d(['extension', 'install', 'x'])
    expect(verb.code).toBe(EXIT.usage)
    expect(verb.err).toContain('"extension" needs one of list, show, contract, try, add, on, off, remove, undo, not "install".')
    expect((await onServer('off')).err).toContain('"extension off" needs the id of an extension (x-costs)')
    expect((await onServer('add')).err).toContain(`Give the file of the extension (costs${TECH.extension.written}), or - for standard input.`)
  })
})

describe('what the skill tells an agent that has a terminal', () => {
  const page = (name: string): Promise<string> => readFile(new URL(`../skills/superglass/${name}`, import.meta.url), 'utf8')

  it('says to offer and never to accept, and where the button is', async () => {
    const text = await page('extensions.md')
    expect(text).toContain('## Offer; never accept')
    expect(text).toContain('The button is the person\'s.')
    expect(text).toContain('its button\n   "Add to my app" adds it')
    expect(text).toContain('Try it before you offer it')
  })

  it('shows no --accept anywhere, and every command it shows is one the command line has', async () => {
    const text = await page('extensions.md')
    expect(text).not.toContain('--accept')
    const shown = [...text.matchAll(new RegExp(`${NAME.pattern.command} extension ([a-z]+)`, 'g'))].map((match) => match[1])
    expect(shown.length).toBeGreaterThan(4)
    for (const verb of shown) expect(['list', 'show', 'contract', 'try', 'add', 'on', 'off', 'remove', 'undo']).toContain(verb)
  })

  it('names every built-in tab that a view stands beside', async () => {
    expect(await page('extensions.md')).toContain(`a tab of the AI factory beside ${BESIDE_THE_BUILT_IN}`)
  })

  it('is named by the skill\'s first page', async () => {
    expect(await page('SKILL.md')).toContain('`extensions.md`')
  })
})

describe('superglass view … --view with a view that was added', () => {
  const view = (id: string): Promise<Ran> => arch3d(['view', DIAGRAM, 'scenario', 's_ticket', '--view', id, '--server', running.url])

  it('passes the id on, and the server refuses a view that is only offered in its sentence', async () => {
    shelf.put(costs, 'agent')
    const refused = await view('x-costs')
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain('The view "Costs" is offered and not added yet: the person adds it with the button on its card.')
  })

  it('a view that is added and on is taken as one of the five is: with no tab open, both end the same way', async () => {
    shelf.put(costs, 'person', { accept: true })
    const added = await view('x-costs')
    expect(added.code).toBe((await view('simulate')).code)
    expect(added.err).not.toContain('There is no view')
  })

  it('a view that is not there is refused by the server with the five and the added views that are on', async () => {
    shelf.put(costs, 'person', { accept: true })
    expect((await view('x-nothing')).err).toContain('There is no view "x-nothing" in this app. Views: build, story, simulate, observe, bottleneck, movie, phases; added: x-costs ("Costs").')
  })

  it('the help says that --view takes the id of a view that was added', async () => {
    expect((await arch3d(['view', '--help'])).out).toMatch(/--view <view>\s+with scenario: build, story, simulate, observe, bottleneck, movie or phases, or the\s+id of a view that was added \(x-\.\.\.\)/)
  })

  it('a text that is neither is a usage error in the sentence the command has', async () => {
    const refused = await view('costs')
    expect(refused.code).toBe(EXIT.usage)
    expect(refused.err).toContain('--view must be one of build, story, simulate, observe, bottleneck, movie, phases, not "costs".')
  })
})
