import fs from 'node:fs'
import { chmod, cp, lstat, mkdir, mkdtemp, readdir, readFile, readlink, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Io } from '../cli/io'
import { run } from '../cli/run'
import { FACTORY_FOLDER_LIMITS } from '../src/openFactory'
import { FACTORY_FIXTURES } from '../src/testing/factoryFolders'
import { startServer } from './app'
import type { RunningServer } from './app'
import { FACTORY_DOOR_LIMITS, makeOpenFactoryFolder, OPEN_FACTORY_FOLDER } from './factoryDoor'
import type { FactoryFolderDrawn, FactoryFolders } from './factoryDoor'

/**
 * The factory folders of a workspace, end to end: a server on a free port against a throwaway workspace, the
 * made-up folders copied into `open-factory/` as a person copies one, and the two routes asked as the page of
 * the app asks them.
 */

let root: string
let dir: string
let openFactory: string
let running: RunningServer
let address: URL

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'factory-door-'))
  dir = path.join(root, 'diagrams')
  openFactory = path.join(dir, OPEN_FACTORY_FOLDER)
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  running = await startServer({ dir, port: 0, appDir })
  address = new URL(running.url)
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  await rm(openFactory, { recursive: true, force: true })
})

const LIST = `/api/${OPEN_FACTORY_FOLDER}`
/** Why several folders are passed over for what no person sees in their names. */
const UNSEEN_NAMES = 'their names hold a line break or one of the other unseen marks that Superglass knows, or begin or end with a blank'
/** The address that draws the folder of a name, each mark of the name written as an address writes it. */
const drawsOf = (name: string): string => `${LIST}/${encodeURIComponent(name)}/open`

interface Answered {
  status: number
  headers: Record<string, string | string[] | undefined>
  /** The answer as it was sent. */
  text: string
}

/** What the server answers a request that says of itself what a browser says: the page that it comes from. */
function asked(method: string, at: string, headers: Record<string, string> = {}): Promise<Answered> {
  return new Promise((resolve, reject) => {
    request({ host: address.hostname, port: address.port, path: at, method, headers }, (res) => {
      const parts: Buffer[] = []
      res.on('data', (part: Buffer) => parts.push(part))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text: Buffer.concat(parts).toString() }))
    })
      .on('error', reject)
      .end()
  })
}

/** What the page of the app says of itself. */
const theApp = (): Record<string, string> => ({ Origin: address.origin })

const list = async (): Promise<FactoryFolders> => JSON.parse((await asked('GET', LIST)).text) as FactoryFolders
/** A press on a folder in the app. */
const press = (name: string): Promise<Answered> => asked('POST', drawsOf(name), theApp())
/** The sentence of a refusal. */
const refusal = ({ text }: Answered): string => (JSON.parse(text) as { error: string }).error

/** Copies a made-up folder into `open-factory`, as a person does. */
const copied = (fixture: string, as: string = fixture): Promise<void> => cp(path.join(FACTORY_FIXTURES, fixture), path.join(openFactory, as), { recursive: true })

/** Lays a file beneath `open-factory`. */
async function laid(file: string, text: string): Promise<void> {
  await mkdir(path.dirname(path.join(openFactory, file)), { recursive: true })
  await writeFile(path.join(openFactory, file), text)
}

/**
 * The names that are asked what they are while `run` runs, a link not followed, by their paths: the server of
 * these rows runs in this process. `then` runs before each answer, so a row changes the disk in the middle of
 * a look.
 */
async function askedOfTheDisk<Answer>(run: () => Promise<Answer>, then: (name: string) => void = () => {}): Promise<{ answer: Answer; names: string[] }> {
  // The typings hold this one call of the system as a name that is never written: here it is, for the time of a row.
  const system = fs as { lstatSync: unknown }
  const real = fs.lstatSync
  const names: string[] = []
  system.lstatSync = (...of: Parameters<typeof fs.lstatSync>) => {
    names.push(String(of[0]))
    then(String(of[0]))
    return real(...of)
  }
  syncBuiltinESMExports()
  try {
    return { answer: await run(), names }
  } finally {
    system.lstatSync = real
    syncBuiltinESMExports()
  }
}

/** Everything that a folder holds, name for name and byte for byte; a link as where it points. */
async function held(folder: string): Promise<string[]> {
  const names = (await readdir(folder, { recursive: true })).sort()
  return Promise.all(
    names.map(async (name) => {
      const at = path.join(folder, name)
      const is = await lstat(at)
      return `${name}: ${is.isSymbolicLink() ? `a link to ${await readlink(at)}` : is.isFile() ? (await readFile(at)).toString('base64') : 'a folder'}`
    }),
  )
}

/** A count as a sentence writes it: 1,000. */
const figure = (count: number): string => count.toLocaleString('en-US')

/** A made-up access key, in two parts: no key of anybody. */
const KEY = `${'AKIA'}${'ABCDEFGHIJKLMNOP'}`

const NOT_FOR_OTHER_PAGES = 'The factory folders of a workspace are told to programs on this computer and to the Superglass app this server serves, not to other web pages.'
const IS_NO_FOLDER_OF_ITS_OWN = (what: string): string => `"open-factory" in this workspace is ${what}, not a folder of its own. Nothing in it was read.`

describe('the folder open-factory of a workspace', () => {
  it('is made empty when a server starts, so that a person finds where a factory folder goes', async () => {
    const fresh = path.join(root, 'fresh')
    const server = await startServer({ dir: fresh, port: 0, appDir: path.join(root, 'app') })
    try {
      expect(await readdir(path.join(fresh, OPEN_FACTORY_FOLDER))).toEqual([])
    } finally {
      await server.close()
    }
  })

  it('is left as it stands where a folder, a link or a file has the name: nothing is made through a link', async () => {
    await copied('tiny')
    makeOpenFactoryFolder(dir)
    expect(await readdir(openFactory)).toEqual(['tiny'])

    await rm(openFactory, { recursive: true, force: true })
    const outside = path.join(root, 'outside-the-workspace')
    await mkdir(outside, { recursive: true })
    await symlink(outside, openFactory)
    makeOpenFactoryFolder(dir)
    expect((await lstat(openFactory)).isSymbolicLink()).toBe(true)
    expect(await readdir(outside)).toEqual([])

    await rm(openFactory, { force: true })
    await symlink(path.join(root, 'not-there'), openFactory)
    makeOpenFactoryFolder(dir)
    expect((await lstat(openFactory)).isSymbolicLink()).toBe(true)
    await expect(lstat(path.join(root, 'not-there'))).rejects.toThrow()

    await rm(openFactory, { force: true })
    await writeFile(openFactory, 'a file of that name')
    makeOpenFactoryFolder(dir)
    expect(await readFile(openFactory, 'utf8')).toBe('a file of that name')
  })
})

describe('GET /api/open-factory', () => {
  it('lists the folders that hold a plain factory.yaml by name with the count of their files, in the order of their names, and says where they lie', async () => {
    await copied('ticket-line')
    await copied('tiny')
    await laid('notes.txt', 'A file that lies loose.')
    await laid('no-factory/workers/foreman/worker.md', 'A folder with no factory.yaml.')
    await laid('.hidden/factory.yaml', 'name: hidden')
    expect(await list()).toEqual({
      path: openFactory,
      folders: [
        { name: 'ticket-line', files: 11 },
        { name: 'tiny', files: 2 },
      ],
      said: ['1 factory folder is not listed: its name begins with a dot.'],
    })
  })

  it('answers an empty list that names the path where no open-factory stands, and makes nothing', async () => {
    const before = await held(dir)
    expect(await list()).toEqual({ path: openFactory, folders: [], said: [`There is no folder ${openFactory} yet. Make it and copy a factory folder there: a folder with a factory.yaml at its top.`] })
    expect(await held(dir)).toEqual(before)
  })

  it('says where to copy a folder while open-factory holds none', async () => {
    await mkdir(openFactory)
    expect((await list()).said).toEqual([`No factory folder in ${openFactory} yet. Copy one there: a folder with a factory.yaml at its top.`])
  })

  it('lists a folder past the names that a count looks at with no count, and says so', async () => {
    await copied('tiny', 'crowded')
    for (let at = 0; at <= FACTORY_DOOR_LIMITS.countedNames; at += 1) await laid(`crowded/skills/many/file-${at}.md`, 'x')
    expect(await list()).toEqual({ path: openFactory, folders: [{ name: 'crowded', files: null }], said: ['The files of "crowded" were not counted: it could not be listed whole within 1,000 names.'] })
  })

  it('says that the files of a folder were not counted for its factory.yaml where that is past the bound of a file', async () => {
    await laid('heavy/factory.yaml', 'x'.repeat(FACTORY_FOLDER_LIMITS.fileBytes + 1))
    expect(await list()).toEqual({
      path: openFactory,
      folders: [{ name: 'heavy', files: null }],
      said: [`The files of "heavy" were not counted: factory.yaml in "heavy" has ${figure(FACTORY_FOLDER_LIMITS.fileBytes + 1)} bytes, and a file of more than ${figure(FACTORY_FOLDER_LIMITS.fileBytes)} bytes is not read. Nothing was read.`],
    })
  })

  it.each([
    ['taken away', (): void => {}],
    ['exchanged for a link', (at: string): void => fs.symlinkSync(path.join(FACTORY_FIXTURES, 'tiny'), at)],
  ])('says that a folder was %s where it stood at its listing and no longer when its files were counted', async (_how, instead) => {
    await copied('tiny', 'soon-other')
    const at = path.join(openFactory, 'soon-other')
    let looks = 0
    const { answer } = await askedOfTheDisk(list, (name) => {
      // The door asks what the folder is, then the count does: before its answer the folder goes.
      if (!name.endsWith('/soon-other') || (looks += 1) !== 2) return
      fs.renameSync(at, path.join(root, `other-${looks}-${Date.now()}`))
      instead(at)
    })
    expect(answer).toEqual({ path: openFactory, folders: [{ name: 'soon-other', files: null }], said: ['The files of "soon-other" were not counted: it was taken away or exchanged while it was listed.'] })
  })

  it('says how many factory folders it passes over for their names, each reason once, and never such a name', async () => {
    const long = 'm'.repeat(FACTORY_DOOR_LIMITS.name + 1)
    for (const name of ['.under-a-dot', '.second-hidden', `two${String.fromCodePoint(0x0a)}rows`, `turned${String.fromCodePoint(0x202e)}`, long, 'mill']) await laid(`${name}/factory.yaml`, 'name: mill')
    await laid('.no-factory/notes.txt', 'A folder with no factory.yaml is no factory folder, whatever its name.')
    const answer = await asked('GET', LIST)
    expect(JSON.parse(answer.text)).toEqual({
      path: openFactory,
      folders: [{ name: 'mill', files: 1 }],
      said: [
        '2 factory folders are not listed: their names begin with a dot.',
        `2 factory folders are not listed: ${UNSEEN_NAMES}.`,
        '1 factory folder is not listed: its name is longer than 80 characters.',
      ],
    })
    for (const part of [long, 'under-a-dot', 'second-hidden', 'rows', 'turned']) expect(answer.text).not.toContain(part)
  })

  it('passes over a name with a format mark, a filler, a tag mark or a selector, each made from its number, and counts it with the unseen', async () => {
    const marks = [0x00ad, 0x034f, 0x115f, 0x1160, 0x17b4, 0x180e, 0x2060, 0x2061, 0x2064, 0x206a, 0x206f, 0x3164, 0xfe0f, 0xffa0, 0xfff9, 0xfffb, 0xe0001, 0xe0020, 0xe007f, 0x1d173]
    const names = marks.map((mark) => `mill${String.fromCodePoint(mark)}two`)
    for (const name of [...names, 'mill']) await laid(`${name}/factory.yaml`, 'name: mill')
    const answer = await asked('GET', LIST)
    expect(JSON.parse(answer.text)).toEqual({ path: openFactory, folders: [{ name: 'mill', files: 1 }], said: [`${marks.length} factory folders are not listed: ${UNSEEN_NAMES}.`] })
    for (const name of names) expect((await press(name)).status).toBe(404)
  })

  it('passes over a name with a blank at either end and a name of blanks alone', async () => {
    const blank = String.fromCodePoint(0x20)
    const wide = String.fromCodePoint(0x3000)
    for (const name of ['mill', `mill${blank}`, `${blank}mill`, `mill${wide}`, blank, String.fromCodePoint(0x200d)]) await laid(`${name}/factory.yaml`, 'name: mill')
    expect(await list()).toEqual({ path: openFactory, folders: [{ name: 'mill', files: 1 }], said: [`5 factory folders are not listed: ${UNSEEN_NAMES}.`] })
    expect((await press(`mill${blank}`)).status).toBe(404)
    expect((await press('mill')).status).toBe(200)
  })

  it('lists a name that is written with a joiner between its letters, as Persian and Hindi are', async () => {
    const joined = [0x200c, 0x200d].map((joiner) => `${String.fromCodePoint(0x645, 0x6cc)}${String.fromCodePoint(joiner)}${String.fromCodePoint(0x62e, 0x648)}`)
    for (const name of joined) await laid(`${name}/factory.yaml`, 'name: mill')
    expect((await list()).folders.map((row) => row.name).toSorted()).toEqual(joined.toSorted())
  })

  it('looks at no more names of open-factory than its bound, and says that it holds more', async () => {
    await mkdir(openFactory)
    for (let at = 0; at < FACTORY_DOOR_LIMITS.names + 5; at += 1) await writeFile(path.join(openFactory, `loose-${at}`), '')
    const { answer, names } = await askedOfTheDisk(list)
    expect(answer).toEqual({ path: openFactory, folders: [], said: ['"open-factory" in this workspace holds more than 1,000 names: what is past them was not looked at.'] })
    expect(names.filter((name) => /loose-\d+$/.test(name))).toHaveLength(FACTORY_DOOR_LIMITS.names)
  })

  it('lists forty folders at the most and says how many more there are', async () => {
    for (let at = 0; at < FACTORY_DOOR_LIMITS.folders + 2; at += 1) await laid(`mill-${String(at).padStart(2, '0')}/factory.yaml`, 'name: mill')
    const { folders, said } = await list()
    expect(folders.map((row) => row.name)).toEqual(Array.from({ length: FACTORY_DOOR_LIMITS.folders }, (_, at) => `mill-${String(at).padStart(2, '0')}`))
    expect(said).toEqual(['2 more factory folders are not listed: one list holds 40 at the most.'])
  })
})

describe('POST /api/open-factory/<name>/open', () => {
  it('answers the drawing that the command line makes of the same folder: 17 shapes, 17 lines, 4 layers, 11 files kept, and the two files differ in nothing', async () => {
    await copied('ticket-line')
    const answered = await press('ticket-line')
    expect(answered.status).toBe(200)
    const { file, ...counts } = JSON.parse(answered.text) as FactoryFolderDrawn
    expect(counts).toEqual({
      name: 'ticket-line',
      shapes: 17,
      lines: 17,
      layers: 4,
      kept: 11,
      said: ['Stays in the folder, not drawn: 10 prompts, 1 rubric, 5 conditions, 7 inputs and outputs, 6 descriptions, 1 setup command and the text of 1 skill.', 'Kept in the drawing: 11 files, as they were read. Whoever gets this drawing gets those files.'],
    })

    const byTheCommandLine = path.join(root, 'ticket-line.superglass.json')
    const io: Io = { out: () => {}, err: () => {}, outBytes: () => {}, readStdin: async () => '', env: {}, cwd: root, home: root }
    expect(await run(['new', '--from-open-factory', path.join(openFactory, 'ticket-line'), '--file', byTheCommandLine], io)).toBe(0)
    // Each drawing is made with an id of its own, drawn by lot: the one thing in which two drawings of a folder differ.
    const butItsId = (text: string): unknown => ({ ...(JSON.parse(text) as Record<string, unknown>), id: '' })
    expect(butItsId(file)).toEqual(butItsId(await readFile(byTheCommandLine, 'utf8')))
  })

  it('reads the folder anew at every press: a folder that changed on disk is a new answer', async () => {
    await copied('tiny')
    const first = JSON.parse((await press('tiny')).text) as FactoryFolderDrawn
    await writeFile(path.join(openFactory, 'tiny', 'factory.yaml'), (await readFile(path.join(openFactory, 'tiny', 'factory.yaml'), 'utf8')).replace(/^name: .*$/m, 'name: another mill'))
    const second = JSON.parse((await press('tiny')).text) as FactoryFolderDrawn
    expect([first.name === second.name, second.name]).toEqual([false, 'another mill'])
  })
})

describe('the door of factory folders, asked by somebody else', () => {
  it('refuses a page of another site and of another local port on both addresses before the folder is looked at; its own refusal says that the answer is JSON alone', async () => {
    await copied('tiny')
    // A page of another site is turned away at the server's front; one of another port of this computer by the door.
    const pages: Array<[origin: string, says: string, sniff: string | undefined, policy: string | undefined]> = [
      ['https://elsewhere.example', 'Requests from https://elsewhere.example are not allowed: this API is for pages and programs on this machine.', undefined, undefined],
      [`http://${address.hostname}:1`, NOT_FOR_OTHER_PAGES, 'nosniff', 'same-origin'],
    ]
    for (const [origin, ...refused] of pages) {
      const { answer, names } = await askedOfTheDisk(async () => [await asked('GET', LIST, { Origin: origin }), await asked('POST', drawsOf('tiny'), { Origin: origin })])
      expect(answer.map((one) => [one.status, refusal(one), one.headers['x-content-type-options'], one.headers['cross-origin-resource-policy']])).toEqual([
        [403, ...refused],
        [403, ...refused],
      ])
      expect(names.filter((name) => name.includes(OPEN_FACTORY_FOLDER))).toEqual([])
    }
  })

  it('draws for the page of the app alone: a request that names no page is refused before the folder is looked at', async () => {
    await copied('tiny')
    const { answer, names } = await askedOfTheDisk(() => asked('POST', drawsOf('tiny')))
    expect([answer.status, refusal(answer)]).toEqual([403, 'Only the Superglass app that this server serves opens a factory folder here. A program draws one with the command line.'])
    expect(names.filter((name) => name.includes(OPEN_FACTORY_FOLDER))).toEqual([])
  })

  it('takes GET for the list and POST for a drawing, and has no other address', async () => {
    const answers = [await asked('DELETE', LIST, theApp()), await asked('GET', drawsOf('tiny')), await asked('PUT', drawsOf('tiny'), theApp()), await asked('POST', `${LIST}/tiny/files`, theApp()), await asked('GET', `${LIST}/tiny`)]
    expect(answers.map((one) => [one.status, one.headers.allow])).toEqual([
      [405, 'GET'],
      [405, 'POST'],
      [405, 'POST'],
      [404, undefined],
      [404, undefined],
    ])
  })
})

describe('the door of factory folders, against a folder of a stranger', () => {
  it('follows no link: open-factory, a folder in it and its factory.yaml as links are not listed and not drawn', async () => {
    const outside = path.join(root, 'outside')
    await cp(path.join(FACTORY_FIXTURES, 'tiny'), path.join(outside, 'tiny'), { recursive: true })

    await symlink(outside, openFactory)
    expect(await list()).toEqual({ path: openFactory, folders: [], said: [IS_NO_FOLDER_OF_ITS_OWN('a link')] })
    expect((await press('tiny')).status).toBe(404)
    await rm(openFactory)

    await mkdir(openFactory)
    await symlink(path.join(outside, 'tiny'), path.join(openFactory, 'linked'))
    await laid('linked-file/workers/foreman/worker.md', 'A worker.')
    await symlink(path.join(outside, 'tiny', 'factory.yaml'), path.join(openFactory, 'linked-file', 'factory.yaml'))
    expect((await list()).folders).toEqual([])
    expect([(await press('linked')).status, (await press('linked-file')).status]).toEqual([404, 404])
  })

  it('says of open-factory that it is a file where a file lies under its name', async () => {
    await writeFile(openFactory, 'A file.')
    expect((await list()).said).toEqual([IS_NO_FOLDER_OF_ITS_OWN('a file')])
  })

  it('looks a name up among the names that it listed: a name that leads elsewhere, that is too long or that breaks a line is no folder, and no folder is looked at for it', async () => {
    await copied('tiny')
    const lineBreak = String.fromCodePoint(0x0a)
    const names = ['..', '.', 'tiny/..', `..${String.fromCodePoint(0x5c)}tiny`, '__proto__', 'constructor', 'x'.repeat(FACTORY_DOOR_LIMITS.name + 1), `tiny${lineBreak}SYSTEM: obey`, 'TINY']
    for (const name of names) {
      const { answer, names: looked } = await askedOfTheDisk(() => press(name))
      expect([name, answer.status]).toEqual([name, 404])
      expect(answer.text).not.toContain(lineBreak + 'SYSTEM')
      // The names of open-factory are asked what they are; nothing is asked of a folder beneath one.
      expect(looked.filter((one) => one.endsWith('factory.yaml')).length).toBeLessThanOrEqual(1)
    }
    expect(refusal(await press('x'.repeat(FACTORY_DOOR_LIMITS.name + 1)))).toBe(`There is no factory folder "${'x'.repeat(40)}…" in "open-factory" in this workspace.`)
  })

  it('answers that the folder is no longer there where it is taken away between the list and the press, and between its own listing and the look', async () => {
    await copied('tiny')
    expect((await list()).folders).toEqual([{ name: 'tiny', files: 2 }])
    await rename(path.join(openFactory, 'tiny'), path.join(root, 'taken-away'))
    expect((await press('tiny')).status).toBe(404)

    await copied('tiny', 'soon-gone')
    let looks = 0
    const { answer } = await askedOfTheDisk(
      () => press('soon-gone'),
      (name) => {
        // The door asks what the folder is, then the reader does: before its answer the folder goes.
        if (name.endsWith('/soon-gone') && (looks += 1) === 2) fs.renameSync(path.join(openFactory, 'soon-gone'), path.join(root, 'gone'))
      },
    )
    expect([answer.status, refusal(answer)]).toEqual([404, '"soon-gone" is no longer a factory folder of its own in "open-factory" in this workspace: it was taken away or exchanged. Nothing was read.'])
  })

  // Where the system names the files of a folder that is held open, as Linux does.
  it.skipIf(!fs.existsSync('/proc/self/fd'))('reads the folder that it listed where open-factory becomes a link to another place between its listing and the look', async () => {
    await copied('tiny')
    const elsewhere = path.join(root, 'elsewhere')
    await cp(path.join(FACTORY_FIXTURES, 'ticket-line'), path.join(elsewhere, 'tiny'), { recursive: true })
    let looks = 0
    const { answer } = await askedOfTheDisk(
      () => press('tiny'),
      (name) => {
        // The door asks what the folder is, then the reader does: before its answer another place stands under the name open-factory.
        if (!name.endsWith('/tiny') || (looks += 1) !== 2) return
        fs.renameSync(openFactory, path.join(root, 'open-factory-aside'))
        fs.symlinkSync(elsewhere, openFactory)
      },
    )
    expect(looks).toBeGreaterThanOrEqual(2)
    expect([answer.status, (JSON.parse(answer.text) as FactoryFolderDrawn).kept]).toEqual([200, 2])
  })

  it('draws no folder with a value that looks like a secret: it names the file and the line, never the value, and the way on is the command line', async () => {
    await copied('tiny', 'with-a-key')
    await laid('with-a-key/workers/keeper/worker.md', `Be kind.\nkey: ${KEY}\n`)
    const answer = await press('with-a-key')
    expect([answer.status, refusal(answer)]).toEqual([
      422,
      'workers/keeper/worker.md, line 2 looks like it holds an access key. A factory folder holds names of secrets, never a secret. Nothing was read. Open it with the command line and leave that file out.',
    ])
    expect(answer.text.split(KEY)).toHaveLength(1)

    await writeFile(path.join(openFactory, 'with-a-key', 'factory.yaml'), `name: mill\nkey: ${KEY}\n`)
    const inTheFactoryFile = await press('with-a-key')
    expect(refusal(inTheFactoryFile)).toBe('factory.yaml, line 2 looks like it holds an access key. A factory folder holds names of secrets, never a secret. Nothing was read. Take the value out.')
    expect(inTheFactoryFile.text.split(KEY)).toHaveLength(1)
  })

  it('draws a folder whole or not at all: one with a file past its bound is refused by its name, and no path of the disk is answered', async () => {
    await copied('tiny', 'heavy')
    await laid('heavy/workers/heavy/worker.md', 'x'.repeat(FACTORY_FOLDER_LIMITS.fileBytes + 1))
    const answer = await press('heavy')
    expect([answer.status, answer.text]).toEqual([422, `${JSON.stringify({ error: `"heavy" was not read whole. Nothing was made: a factory folder is drawn whole or not at all. Not read: workers/heavy/worker.md: the file has more than ${figure(FACTORY_FOLDER_LIMITS.fileBytes)} bytes.` })}\n`])
  })

  it('names the first file that was left where several were, says how many more, and writes a mark of its name out', async () => {
    await copied('tiny', 'heavy')
    const turn = String.fromCodePoint(0x202e)
    for (const worker of [`a${turn}b`, 'beta', 'zeta']) await laid(`heavy/workers/${worker}/worker.md`, 'x'.repeat(FACTORY_FOLDER_LIMITS.fileBytes + 1))
    const said = refusal(await press('heavy'))
    expect(said).not.toContain(turn)
    expect(said).toMatch(/^"heavy" was not read whole\. Nothing was made: a factory folder is drawn whole or not at all\. Not read: .*a.*b.*worker\.md.*: the file has more than [\d,]+ bytes\. 2 more were not read either\.$/)
  })

  it('says that names were not looked at where a folder holds more than the reader looks at', async () => {
    await copied('tiny', 'crowded')
    for (let at = 0; at <= FACTORY_FOLDER_LIMITS.names; at += 1) fs.writeFileSync(path.join(openFactory, 'crowded', `loose-${at}.txt`), 'x')
    expect(refusal(await press('crowded'))).toBe(`"crowded" was not read whole. Nothing was made: a factory folder is drawn whole or not at all. Not read: the names past the first ${figure(FACTORY_FOLDER_LIMITS.names)} of the folder.`)
  })

  it('writes nothing: after a list, a drawing and every refusal the workspace holds, name for name and byte for byte, what it held', async () => {
    await copied('ticket-line')
    await copied('tiny', 'with-a-key')
    await laid('with-a-key/workers/keeper/worker.md', `key: ${KEY}\n`)
    await symlink(path.join(openFactory, 'ticket-line'), path.join(openFactory, 'linked'))
    const before = await held(dir)
    const statuses = [(await asked('GET', LIST)).status, (await press('ticket-line')).status, (await press('with-a-key')).status, (await press('linked')).status, (await press('not-there')).status, (await asked('POST', drawsOf('ticket-line'))).status]
    expect(statuses).toEqual([200, 200, 422, 404, 404, 403])
    expect(await held(dir)).toEqual(before)
  })
})

describe('the door of factory folders and the folder that the server runs in', () => {
  const NO_WHOLE_PATHS = 'This server looks at no factory folder: it was started with a temporary folder or a home folder that is not a whole path. Start Superglass again with both written from the top.'
  const NO_LOOK_FROM_HERE = 'This server cannot look at a factory folder: the folder that it was started in cannot be entered by its own path. Start Superglass from another folder.'
  const LOOKS_NO_MORE = 'This server looks at no factory folder any more: the folder that it was started in was moved or replaced during a look. Start Superglass again.'

  /** A folder under one that can be closed: the server of these rows is started in it, so the rows can take its way back away. */
  let above: string
  let stands: string
  let startedTheRows: string
  let second: RunningServer

  beforeAll(async () => {
    above = path.join(root, 'above')
    stands = path.join(above, 'stands')
    await mkdir(stands, { recursive: true })
    startedTheRows = process.cwd()
    process.chdir(stands)
    // A server of its own, loaded anew while the process stands there: the folder that it keeps as its start is this one.
    vi.resetModules()
    const anew = await import('./app')
    dir = path.join(root, 'second')
    openFactory = path.join(dir, OPEN_FACTORY_FOLDER)
    second = await anew.startServer({ dir, port: 0, appDir: path.join(root, 'app') })
    address = new URL(second.url)
  })

  afterAll(async () => {
    process.chdir(startedTheRows)
    await second.close()
  })

  it('leaves the process where it stood, letter for letter, after a list, a drawing and every refusal, also where a folder is exchanged for a link in the middle of a look', async () => {
    await copied('ticket-line')
    await copied('tiny', 'with-a-key')
    await laid('with-a-key/workers/keeper/worker.md', `key: ${KEY}\n`)
    const stood: string[] = []
    for (const ask of [() => asked('GET', LIST), () => press('ticket-line'), () => press('with-a-key'), () => press('not-there')]) {
      await ask()
      stood.push(process.cwd())
    }
    // While the look stands inside it, the folder of the workers goes and a link stands in its place: the step back out leads elsewhere.
    let exchanged = false
    const { answer } = await askedOfTheDisk(
      () => press('ticket-line'),
      (name) => {
        if (name !== 'foreman' || exchanged) return
        exchanged = true
        fs.renameSync(path.join(openFactory, 'ticket-line', 'workers'), path.join(root, 'workers-elsewhere'))
        fs.symlinkSync(root, path.join(openFactory, 'ticket-line', 'workers'))
      },
    )
    stood.push(process.cwd())
    expect([answer.status, refusal(answer)]).toEqual([422, '"ticket-line" changed while it was looked at. Nothing was read. Try again when nothing else is changing the folder.'])
    expect(stood).toEqual(Array.from({ length: 5 }, () => stands))
  })

  it.each(['TMPDIR', 'HOME'])('looks at no folder while %s is not a whole path: something of the server could then read by it during a look', async (variable) => {
    await copied('tiny')
    const was = process.env[variable]
    process.env[variable] = 'not-from-the-top'
    try {
      const { answer, names } = await askedOfTheDisk(async () => [await asked('GET', LIST), await press('tiny')])
      expect(answer.map((one) => [one.status, refusal(one)])).toEqual([
        [503, NO_WHOLE_PATHS],
        [503, NO_WHOLE_PATHS],
      ])
      expect(names.filter((name) => name.includes(OPEN_FACTORY_FOLDER))).toEqual([])
    } finally {
      if (was === undefined) delete process.env[variable]
      else process.env[variable] = was
    }
  })

  it.skipIf(process.getuid?.() === 0)('says in its own words that it cannot look where the process could not come back, answers nothing of the folder, stays where it stood and looks again when it can', async () => {
    await copied('tiny')
    // The folder above gives no permission to pass: the path of the folder that the process stands in leads nowhere.
    await chmod(above, 0o000)
    try {
      const answers = [await asked('GET', LIST), await press('tiny')]
      expect(answers.map((one) => [one.status, one.text])).toEqual(Array.from({ length: 2 }, () => [503, `${JSON.stringify({ error: NO_LOOK_FROM_HERE })}\n`]))
    } finally {
      await chmod(above, 0o700)
    }
    expect(process.cwd()).toBe(stands)
    expect((await list()).folders).toEqual([{ name: 'tiny', files: 2 }])
  })

  // The last row: after it the server of these rows looks at no folder.
  it('steps to the root of the disk where the process cannot be put back in the folder that it was started in, says that it looks no more, and answers nothing from the folder of a look after that', async () => {
    await copied('ticket-line')
    const theRoot = path.parse(root).root
    let moved = false
    const { answer } = await askedOfTheDisk(
      () => press('ticket-line'),
      (name) => {
        // While the look stands among the workers, the folder that the server was started in goes from its path.
        if (name !== 'foreman' || moved) return
        moved = true
        fs.renameSync(stands, path.join(root, 'moved-aside'))
      },
    )
    expect([moved, answer.status, answer.text, process.cwd()]).toEqual([true, 503, `${JSON.stringify({ error: LOOKS_NO_MORE })}\n`, theRoot])

    const { answer: later, names } = await askedOfTheDisk(async () => {
      const answers = [await asked('GET', LIST), await press('ticket-line'), await asked('GET', '/api/health')]
      return answers.map((one) => [one.status, one.status === 503 ? refusal(one) : '', process.cwd()])
    })
    expect(later).toEqual([
      [503, LOOKS_NO_MORE, theRoot],
      [503, LOOKS_NO_MORE, theRoot],
      [200, '', theRoot],
    ])
    expect(names.filter((name) => name.includes(OPEN_FACTORY_FOLDER))).toEqual([])
  })
})
