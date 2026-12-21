import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, rmdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { chmod, copyFile, cp, lstat, mkdir, mkdtemp, readdir, readFile, readlink, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { lookAt } from '../server/packInstall/look'
import { PACKS_FOLDER } from '../server/packs'
import { CARD_SAYS } from '../src/extend/packs/card'
import { NOT_A_NAME_TO_KEEP } from '../src/extend/packs/leftSays'
import { NAME } from '../src/name.mjs'
import { EXIT } from './errors'
import type { Io } from './io'
import { newPackFolder, PACK_STARTER_FILES, packStarterIn } from './packNewFolder'
import { packageRoot } from './paths'
import { run } from './run'

/**
 * `superglass pack new <folder>`: the starter pack written into one new folder, and every refusal with nothing
 * made. Each case has a ground of its own: a folder to make the pack in, a home and a workspace. What a case
 * leaves on its ground is held name by name and byte by byte.
 */

/** A call of the command at which a case lets another hand act, or makes the disk refuse: the fourth file written, the claim of the name, the rename that lands the pack. */
type Call = 'write' | 'claim' | 'rename'
/**
 * What a case does at an exact call of the command, with no luck: `then` the moment after the folder in the
 * making was made, `before` the moment before one of the calls above, and `fails` makes that call fail as a
 * disk that refuses does.
 */
const making = vi.hoisted((): { then?: () => void; before?: { call: Call; then: () => void }; fails?: Call; writes: number } => ({ writes: 0 }))
/** The copy of the app that a case hands the command in place of this one. */
const copy = vi.hoisted((): { root?: string } => ({}))

vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>()
  const inTheMaking = (file: unknown): boolean => String(file).includes(`${path.sep}.new-pack-`)
  const reached = (call: Call): void => {
    const then = making.before?.call === call ? making.before.then : undefined
    if (then) making.before = undefined
    then?.()
    if (making.fails !== call) return
    making.fails = undefined
    throw Object.assign(new Error('EIO: i/o error'), { code: 'EIO' })
  }
  const mkdirSync = (...asked: Parameters<typeof real.mkdirSync>): ReturnType<typeof real.mkdirSync> => {
    if (!inTheMaking(asked[0])) reached('claim')
    const made = real.mkdirSync(...asked)
    const then = path.basename(String(asked[0])).startsWith('.new-pack-') ? making.then : undefined
    making.then = undefined
    then?.()
    return made
  }
  const writeFileSync = (...asked: Parameters<typeof real.writeFileSync>): void => {
    if (inTheMaking(asked[0]) && (making.writes += 1) === 4) reached('write')
    real.writeFileSync(...asked)
  }
  const renameSync = (...asked: Parameters<typeof real.renameSync>): void => {
    if (inTheMaking(asked[0])) reached('rename')
    real.renameSync(...asked)
  }
  return { ...real, mkdirSync, writeFileSync, renameSync }
})

vi.mock('./paths', async (original) => {
  const real = await original<typeof import('./paths')>()
  return { ...real, packageRoot: () => copy.root ?? real.packageRoot() }
})

const STARTER = packStarterIn(packageRoot())
const [DESK, HOME, WORKSPACE] = ['desk', 'home', 'workspace']
/** Whoever runs as the administrator of the system writes into every folder, so a folder without rights refuses nothing there. */
const writesEverywhere = process.getuid?.() === 0

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pack-new-'))
})

afterEach(() => {
  Object.assign(making, { then: undefined, before: undefined, fails: undefined, writes: 0 })
  copy.root = undefined
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A new ground: the folder that a case makes its pack in, a home and a workspace, each empty. */
async function ground(): Promise<string> {
  const made = await mkdtemp(path.join(root, 'ground-'))
  for (const folder of [DESK, HOME, WORKSPACE]) await mkdir(path.join(made, folder))
  return made
}

/** `pack <words>` on a ground, in process: run in its desk, or in a folder under it. */
async function pack(on: string, words: readonly string[], cwd = DESK): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: path.join(on, cwd), home: path.join(on, HOME) }
  const code = await run(['pack', ...words, '--dir', path.join(on, WORKSPACE)], io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** Every name under a folder with what lies there: a folder, a link with where it points, a file with the sum of its bytes. */
async function asItLies(folder: string): Promise<string[]> {
  const names = (await readdir(folder, { recursive: true })).sort()
  return Promise.all(names.map(async (name) => {
    const file = path.join(folder, name)
    const info = await lstat(file)
    if (info.isSymbolicLink()) return `${name} -> ${await readlink(file)}`
    return `${name} ${info.isDirectory() ? 'folder' : createHash('sha256').update(await readFile(file)).digest('hex')}`
  }))
}

/** The files that the look of an install lists for the starter, by the names that it writes and in its order: the small file first. */
function listedOfStarter(): string[] {
  const looked = lookAt(STARTER)
  return 'refused' in looked ? [] : looked.packs.flatMap((one) => one.files.map((file) => file.as))
}

/** A refusal: the exit code, what was said, and the ground exactly as it lay before. */
async function refused(on: string, words: readonly string[], cwd = DESK): Promise<{ code: number; err: string; moved: boolean }> {
  const before = await asItLies(on)
  const { code, out, err } = await pack(on, words, cwd)
  expect(out).toBe('')
  return { code, err, moved: JSON.stringify(await asItLies(on)) !== JSON.stringify(before) }
}

describe('pack new: the starter pack in one new folder', () => {
  it('writes exactly the files that the look of an install lists for the starter, each to the byte, without its README.md, and moves nothing around the new folder', async () => {
    const on = await ground()
    const before = await asItLies(on)
    expect((await pack(on, ['new', 'tide-gauge'])).code).toBe(EXIT.ok)
    const folder = path.join(on, DESK, 'tide-gauge')
    const listed = listedOfStarter()
    expect(listed.length).toBeGreaterThan(3)
    const written = (await readdir(folder, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    expect(written.sort()).toEqual(listed.toSorted())
    for (const file of listed) expect((await readFile(path.join(folder, file))).equals(await readFile(path.join(STARTER, file))), file).toBe(true)
    expect([(await readdir(STARTER)).includes('README.md'), written.includes('README.md')]).toEqual([true, false])
    expect(await readdir(path.join(on, DESK))).toEqual(['tide-gauge'])
    expect((await asItLies(on)).filter((line) => !line.startsWith(`${DESK}/tide-gauge`))).toEqual(before)
  })

  it('says how many files it wrote and where, that the pack is not installed and how to check it, with no line to install', async () => {
    const on = await ground()
    const { out } = await pack(on, ['new', 'tide-gauge'])
    expect(out.split('\n')).toEqual([
      `Wrote ${listedOfStarter().length} files into "${path.join(on, DESK, 'tide-gauge')}".`,
      `The pack is not installed. To check it, type ${NAME.command} pack check and the path of this folder, then change its files: name, author and license in superglass-pack.json are still the starter's.`,
    ])
    expect(['--yes', 'pack install'].filter((word) => out.includes(word))).toEqual([])
  })

  it('prints with --json one object with the folder, the id of the pack and the files that it wrote, the small file first', async () => {
    const on = await ground()
    const { code, out } = await pack(on, ['new', 'tide-gauge', '--json'])
    expect([code, JSON.parse(out)]).toEqual([EXIT.ok, { folder: path.join(on, DESK, 'tide-gauge'), id: 'tide-gauge', files: listedOfStarter() }])
  })

  it('writes a folder that pack check takes at once, with nothing left out and no fault', async () => {
    const on = await ground()
    await pack(on, ['new', 'tide-gauge'])
    const { code, out } = await pack(on, ['check', 'tide-gauge'])
    expect([code, ['Left out:', 'Fault:'].filter((word) => out.includes(word))]).toEqual([EXIT.ok, []])
  })

  it('reads a leading ~ as the home, and a path that ends in a dot as the folder that it names', async () => {
    const on = await ground()
    expect((await pack(on, ['new', '~/lantern-room'])).code).toBe(EXIT.ok)
    expect((await pack(on, ['new', 'reef-chart/.'])).code).toBe(EXIT.ok)
    expect([await readdir(path.join(on, HOME)), await readdir(path.join(on, DESK))]).toEqual([['lantern-room'], ['reef-chart']])
  })

  it('takes a name of 30 letters, the longest that a drawing keeps the shapes of a pack under', async () => {
    const on = await ground()
    expect((await pack(on, ['new', 'm'.repeat(30)])).code).toBe(EXIT.ok)
  })
})

describe('pack new: refused, with nothing made', () => {
  it.each([
    ['no word after new', ['new']],
    ['two words after new', ['new', 'tide-gauge', 'kelp-bed']],
    ['an option of check', ['new', 'tide-gauge', '--page']],
    ['an option of install and remove', ['new', 'tide-gauge', '--yes']],
    ['--dry-run', ['new', 'tide-gauge', '--dry-run']],
    ['--replace', ['new', 'tide-gauge', '--replace']],
    ['--only', ['new', 'tide-gauge', '--only', 'kelp-bed']],
  ])('%s: the line is wrong', async (_what, words) => {
    const { code, moved } = await refused(await ground(), words)
    expect([code, moved]).toEqual([EXIT.usage, false])
  })

  it('an empty word after new is no word: it says what no word says, with the line of usage', async () => {
    const none = await refused(await ground(), ['new'])
    const empty = await refused(await ground(), ['new', ''])
    expect([empty.code, empty.moved, empty.err]).toEqual([EXIT.usage, false, none.err])
    expect(empty.err).toContain(`${NAME.command} pack new ./my-pack`)
  })

  /** A sign that not every disk keeps in a name, by its number: a colon. */
  const SIGN = String.fromCharCode(58)

  it.each([
    ['one capital', 'Tide-gauge', NOT_A_NAME_TO_KEEP],
    ['one blank', 'tide gauge', NOT_A_NAME_TO_KEEP],
    ['31 letters', 'm'.repeat(31), NOT_A_NAME_TO_KEEP],
    ['a dot first', '.tide-gauge', CARD_SAYS.dot],
    ['the folder of removed packs', '.removed', CARD_SAYS.dot],
    ['the folder of the notes of installs', '.origin', CARD_SAYS.dot],
    ['a device of Windows', 'con', CARD_SAYS.device],
    ['another device of Windows', 'nul', CARD_SAYS.device],
    ['a sign that not every disk keeps', `tide${SIGN}gauge`, CARD_SAYS.signs],
    ['a dot at its end', 'tide-gauge.', CARD_SAYS.ending],
  ])('a name that cannot be the id of a pack with shapes, %s: by the sentence of the judge', async (_what, name, why) => {
    const { code, err, moved } = await refused(await ground(), ['new', name])
    expect([code, moved]).toEqual([EXIT.refused, false])
    expect(err).toContain(`No pack was made at "${name}". `)
    expect(err.endsWith(why)).toBe(true)
  })

  it.each([
    ['an empty folder', 'folder', (at: string) => mkdir(at)],
    ['a folder that holds a file', 'folder', async (at: string) => { await mkdir(at); await writeFile(path.join(at, 'log.txt'), 'kept') }],
    ['a file', 'file', (at: string) => writeFile(at, 'kept')],
    ['a link to a folder', 'link', (at: string) => symlink(path.dirname(at), at)],
    ['a link that leads nowhere', 'link', (at: string) => symlink(path.join(path.dirname(at), 'nowhere'), at)],
  ])('%s stands at the path: it stays byte for byte what it was', async (_what, said, lay) => {
    const on = await ground()
    await lay(path.join(on, DESK, 'kelp-bed'))
    const { code, err, moved } = await refused(on, ['new', 'kelp-bed'])
    expect([code, moved]).toEqual([EXIT.refused, false])
    expect(err).toContain(`A ${said} stands at "kelp-bed" already`)
  })

  /** The name that a run of the command writes its files under, beside the new folder: twelve letters of its own after the word. */
  const IN_THE_MAKING = '.new-pack-0123456789ab'

  it('an empty folder stands at the path and a folder in the making beside it, as a run that was stopped leaves them: the refusal names both and says to remove them, and removes nothing', async () => {
    const on = await ground()
    await mkdir(path.join(on, DESK, 'kelp-bed'))
    await mkdir(path.join(on, DESK, IN_THE_MAKING))
    await writeFile(path.join(on, DESK, IN_THE_MAKING, 'superglass-pack.json'), '{}')
    const { code, err, moved } = await refused(on, ['new', 'kelp-bed'])
    expect([code, moved]).toEqual([EXIT.refused, false])
    expect(err).toContain(`An empty folder stands at "kelp-bed" and the folder "${path.join(on, DESK, IN_THE_MAKING)}" beside it, as a "pack new" that was stopped before its end leaves them: remove both, then run the command again.`)
  })

  it.each([
    ['the folder at the path holds a file', IN_THE_MAKING, (at: string) => writeFile(path.join(at, 'log.txt'), 'kept'), (beside: string) => mkdir(beside)],
    ['the name beside it has other letters than a run gives', '.new-pack-notes', () => undefined, (beside: string) => mkdir(beside)],
    ['what stands beside it is a file', IN_THE_MAKING, () => undefined, (beside: string) => writeFile(beside, 'kept')],
  ])('a folder stands at the path and %s: the refusal names the folder alone', async (_what, name, fill, lay) => {
    const on = await ground()
    await mkdir(path.join(on, DESK, 'kelp-bed'))
    await fill(path.join(on, DESK, 'kelp-bed'))
    await lay(path.join(on, DESK, name))
    const { code, err, moved } = await refused(on, ['new', 'kelp-bed'])
    expect([code, moved, err.includes(name)]).toEqual([EXIT.refused, false, false])
    expect(err).toContain('A folder stands at "kelp-bed" already')
  })

  it('the folder that would hold the new one is not there: no chain of folders is made', async () => {
    const { code, moved } = await refused(await ground(), ['new', 'far/kelp-bed'])
    expect([code, moved]).toEqual([EXIT.notFound, false])
  })

  it('what would hold the new one is a file', async () => {
    const on = await ground()
    await writeFile(path.join(on, DESK, 'note.txt'), 'kept')
    const { code, moved } = await refused(on, ['new', 'note.txt/kelp-bed'])
    expect([code, moved]).toEqual([EXIT.refused, false])
  })

  it.each([
    ['by its name', PACKS_FOLDER, `${PACKS_FOLDER}/kelp-bed`, undefined, DESK],
    ['in other letters', 'Packs', 'Packs/kelp-bed', undefined, DESK],
    ['through a link of another name', PACKS_FOLDER, 'shelf/kelp-bed', ['shelf', PACKS_FOLDER], DESK],
    ['as the name of a link to another folder', 'shed', `${PACKS_FOLDER}/kelp-bed`, [PACKS_FOLDER, 'shed'], DESK],
    ['as the folder that the command runs in', PACKS_FOLDER, 'kelp-bed', undefined, `${DESK}/${PACKS_FOLDER}`],
  ])('the folder that would hold the new one is named packs, %s: make it elsewhere and install it', async (_what, folder, typed, link, cwd) => {
    const on = await ground()
    await mkdir(path.join(on, DESK, folder))
    if (link) await symlink(path.join(on, DESK, link[1]), path.join(on, DESK, link[0]))
    const { code, err, moved } = await refused(on, ['new', typed], cwd)
    expect([code, moved]).toEqual([EXIT.refused, false])
    expect(err).toContain(`make the pack elsewhere, then install it with "${NAME.command} pack install".`)
  })

  it('the starter is not in this copy of the app', async () => {
    const on = await ground()
    copy.root = path.join(on, HOME)
    const { code, moved } = await refused(on, ['new', 'kelp-bed'])
    expect([code, moved]).toEqual([EXIT.unavailable, false])
  })

  it('a starter that is no pack that the app takes is no starter', async () => {
    const on = await ground()
    const broken = path.join(on, HOME, 'broken')
    await mkdir(broken)
    await writeFile(path.join(broken, 'superglass-pack.json'), '{')
    const before = await asItLies(on)
    expect(newPackFolder(path.join(on, DESK, 'kelp-bed'), broken)).toEqual({ refused: 'no-starter' })
    expect(await asItLies(on)).toEqual(before)
  })

  it('the starter of this copy of the app is the seven files that the command writes, by their names', () => {
    expect([PACK_STARTER_FILES.length, listedOfStarter().toSorted()]).toEqual([7, PACK_STARTER_FILES.toSorted()])
  })

  /** A copy of the app in the home of a ground that holds the starter of this one, for a case to change: the command reads it in place of this one. */
  async function starterOfACopy(on: string): Promise<string> {
    copy.root = path.join(on, HOME, 'copy')
    await cp(STARTER, packStarterIn(copy.root), { recursive: true })
    return packStarterIn(copy.root)
  }

  it('a copy of the app with the starter as it ships writes it', async () => {
    const on = await ground()
    await starterOfACopy(on)
    expect([(await pack(on, ['new', 'kelp-bed'])).code, await readdir(path.join(on, DESK))]).toEqual([EXIT.ok, ['kelp-bed']])
  })

  it.each([
    ['holds a picture more', (starter: string) => copyFile(path.join(starter, 'icons', 'crate.svg'), path.join(starter, 'icons', 'buoy.svg'))],
    ['holds a shape more', (starter: string) => copyFile(path.join(starter, 'shapes', 'crate.json'), path.join(starter, 'shapes', 'buoy.json'))],
    ['has a shape file that is no JSON', (starter: string) => writeFile(path.join(starter, 'shapes', 'crate.json'), '{')],
    ['lacks a picture', (starter: string) => rename(path.join(starter, 'icons', 'crate.svg'), path.join(starter, '..', 'crate.svg'))],
    ['has a link in the place of a file', async (starter: string) => {
      await rename(path.join(starter, 'icons', 'crate.svg'), path.join(starter, '..', 'crate.svg'))
      await symlink(path.join(starter, '..', 'crate.svg'), path.join(starter, 'icons', 'crate.svg'))
    }],
    ['has a link in the place of a folder', async (starter: string) => {
      await rename(path.join(starter, 'icons'), path.join(starter, '..', 'icons'))
      await symlink(path.join(starter, '..', 'icons'), path.join(starter, 'icons'))
    }],
  ])('a starter that %s is not the starter that the app ships: nothing is written', async (_what, change) => {
    const on = await ground()
    await change(await starterOfACopy(on))
    const { code, err, moved } = await refused(on, ['new', 'kelp-bed'])
    expect([code, moved, err]).toEqual([EXIT.unavailable, false, expect.stringContaining('has no starter pack to write')])
  })

  it.skipIf(writesEverywhere)('the folder that would hold the new one cannot be written: the disk refused, and nothing half stands', async () => {
    const on = await ground()
    await chmod(path.join(on, DESK), 0o555)
    const { code, moved } = await refused(on, ['new', 'kelp-bed'])
    await chmod(path.join(on, DESK), 0o755)
    expect([code, moved]).toEqual([EXIT.failed, false])
  })

  it('what stands at the path is why before anything is made: not even the folder in the making', async () => {
    const on = await ground()
    await mkdir(path.join(on, DESK, 'kelp-bed'))
    let made = 0
    making.then = () => {
      made += 1
    }
    expect([(await refused(on, ['new', 'kelp-bed'])).code, made]).toEqual([EXIT.refused, 0])
  })

  it('a second call for the same name: the first stands whole', async () => {
    const on = await ground()
    expect((await pack(on, ['new', 'kelp-bed'])).code).toBe(EXIT.ok)
    const { code, moved } = await refused(on, ['new', 'kelp-bed'])
    expect([code, moved]).toEqual([EXIT.refused, false])
    expect((await asItLies(path.join(on, DESK, 'kelp-bed'))).filter((line) => !line.endsWith(' folder'))).toHaveLength(listedOfStarter().length)
  })
})

describe('pack new: what comes to stand at the name while the files are written is never replaced', () => {
  it('an empty folder: it is the folder that came, still empty, and the folder in the making is gone', async () => {
    const on = await ground()
    const at = path.join(on, DESK, 'kelp-bed')
    let came = 0
    making.then = () => {
      mkdirSync(at)
      came = statSync(at).ino
    }
    const { code, err } = await pack(on, ['new', 'kelp-bed'])
    expect([code, err]).toEqual([EXIT.refused, expect.stringContaining('A folder stands at "kelp-bed" already')])
    expect([came > 0, statSync(at).ino === came, await readdir(at), await readdir(path.join(on, DESK))]).toEqual([true, true, [], ['kelp-bed']])
  })

  it('a file: it keeps its bytes, and the folder in the making is gone', async () => {
    const on = await ground()
    const at = path.join(on, DESK, 'kelp-bed')
    making.then = () => writeFileSync(at, 'kept')
    const { code, err } = await pack(on, ['new', 'kelp-bed'])
    expect([code, err]).toEqual([EXIT.refused, expect.stringContaining('A file stands at "kelp-bed" already')])
    expect([await readFile(at, 'utf8'), await readdir(path.join(on, DESK))]).toEqual(['kept', ['kelp-bed']])
  })

  /** What another hand lays at the name. A link points at a thing of the home, by a path that reads the same on every ground. */
  const LAID: readonly (readonly [string, string, (at: string) => void])[] = [
    ['a file', 'file', (at) => writeFileSync(at, 'kept')],
    ['a link to a file', 'link', (at) => symlinkSync('../home/far.txt', at)],
    ['a link to a folder', 'link', (at) => symlinkSync('../home/far', at)],
    ['an empty folder', 'folder', (at) => mkdirSync(at)],
  ]
  /** The moments at which it comes. The claim is the empty folder that the command makes at the name just before the rename. */
  const MOMENTS: readonly (readonly [string, (lay: () => void) => void])[] = [
    ['after the folder in the making was made', (lay) => { making.then = lay }],
    ['while the files are written', (lay) => { making.before = { call: 'write', then: lay } }],
    ['just before the claim', (lay) => { making.before = { call: 'claim', then: lay } }],
  ]

  /** A ground with the two things that the links point at in its home. */
  async function groundWithFar(): Promise<string> {
    const on = await ground()
    await writeFile(path.join(on, HOME, 'far.txt'), 'far')
    await mkdir(path.join(on, HOME, 'far'))
    await writeFile(path.join(on, HOME, 'far', 'log.txt'), 'far')
    return on
  }

  /** How a ground lies where another hand laid the thing and no command ran. */
  async function liesWith(lay: (at: string) => void): Promise<string[]> {
    const on = await groundWithFar()
    lay(path.join(on, DESK, 'kelp-bed'))
    return asItLies(on)
  }

  it.each(MOMENTS.flatMap(([when, at]) => LAID.map(([what, said, lay]) => [what, when, said, lay, at] as const)))('%s that comes %s: it is the thing that came, and nothing else is left', async (_what, _when, said, lay, moment) => {
    const on = await groundWithFar()
    const at = path.join(on, DESK, 'kelp-bed')
    let came = 0
    moment(() => {
      lay(at)
      came = lstatSync(at).ino
    })
    const { code, out, err } = await pack(on, ['new', 'kelp-bed'])
    expect([code, out, err]).toEqual([EXIT.refused, '', expect.stringContaining(`A ${said} stands at "kelp-bed" already`)])
    expect([came > 0, lstatSync(at).ino === came, await asItLies(on)]).toEqual([true, true, await liesWith(lay)])
  })

  it.each(LAID.filter(([, said]) => said !== 'folder'))('%s that another hand lays in the place of the claim, just before the rename: it is the thing that came, and nothing else is left', async (_what, said, lay) => {
    const on = await groundWithFar()
    const at = path.join(on, DESK, 'kelp-bed')
    let came = 0
    making.before = {
      call: 'rename',
      then: () => {
        rmdirSync(at)
        lay(at)
        came = lstatSync(at).ino
      },
    }
    const { code, out, err } = await pack(on, ['new', 'kelp-bed'])
    expect([code, out, err]).toEqual([EXIT.refused, '', expect.stringContaining(`A ${said} stands at "kelp-bed" already`)])
    expect([came > 0, lstatSync(at).ino === came, await asItLies(on)]).toEqual([true, true, await liesWith(lay)])
  })

  it('an empty folder that another hand lays in the place of the claim cannot be told from the claim: the pack lands there whole', async () => {
    const on = await ground()
    const at = path.join(on, DESK, 'kelp-bed')
    making.before = {
      call: 'rename',
      then: () => {
        rmdirSync(at)
        mkdirSync(at)
      },
    }
    expect((await pack(on, ['new', 'kelp-bed'])).code).toBe(EXIT.ok)
    expect([(await asItLies(at)).filter((line) => !line.endsWith(' folder')).length, await readdir(path.join(on, DESK))]).toEqual([listedOfStarter().length, ['kelp-bed']])
  })

  it.each([
    ['the rename', 'rename'],
    ['a write', 'write'],
  ] as const)('the disk refuses %s and no other hand came: the claim and the folder in the making are taken away, and nothing is left', async (_what, call) => {
    const on = await ground()
    making.fails = call
    const { code, err, moved } = await refused(on, ['new', 'kelp-bed'])
    expect([code, moved, err]).toEqual([EXIT.failed, false, expect.stringContaining('EIO')])
  })

  it('the disk refuses a write after a file came to stand at the name: the file keeps its bytes', async () => {
    const on = await ground()
    const at = path.join(on, DESK, 'kelp-bed')
    making.then = () => writeFileSync(at, 'kept')
    making.fails = 'write'
    const { code, err } = await pack(on, ['new', 'kelp-bed'])
    expect([code, err]).toEqual([EXIT.refused, expect.stringContaining('A file stands at "kelp-bed" already')])
    expect([await readFile(at, 'utf8'), await readdir(path.join(on, DESK))]).toEqual(['kept', ['kelp-bed']])
  })
})
