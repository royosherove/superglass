import { execFileSync } from 'node:child_process'
import { appendFileSync, linkSync, lstatSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { FACTORY_FOLDER_LIMITS, factoryHolds, factoryTree } from '../src/openFactory'
import type { FactoryTree, FolderListing } from '../src/openFactory'
import { listFactoryFolder, readFactoryFolder } from './factoryFolder'
import type { FolderRead } from './factoryFolder'

/**
 * A factory folder may be a stranger's: it is listed by the names and sizes of its files, no file is opened, no
 * link is followed and the look has an end. Each case makes its folder, so that a link is a real one.
 */

/** What a case does the moment after the lister has looked at a name: a folder changes under a look at an exact moment, with no luck. */
const look = vi.hoisted((): { then?: (asked: string) => void } => ({}))

vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>()
  const lstatSync = (...asked: Parameters<typeof real.lstatSync>): ReturnType<typeof real.lstatSync> => {
    const info = real.lstatSync(...asked)
    look.then?.(String(asked[0]))
    return info
  }
  return { ...real, lstatSync }
})

const FIXTURES = fileURLToPath(new URL('../src/openFactory/fixtures', import.meta.url))
const made: string[] = []

/** A new folder with these files (a path that ends in "/" is a folder), each of `bytes` bytes. */
async function folderWith(files: readonly string[], bytes = 10): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), 'factory-folder-'))
  made.push(folder)
  for (const file of files) {
    const at = path.join(folder, file)
    await mkdir(file.endsWith('/') ? at : path.dirname(at), { recursive: true })
    if (!file.endsWith('/')) await writeFile(at, 'x'.repeat(bytes))
  }
  return folder
}

/** A folder as it is listed. */
function listed(...asked: Parameters<typeof listFactoryFolder>): FolderListing {
  const listing = listFactoryFolder(...asked)
  if (typeof listing === 'string') throw new Error(`not listed: ${listing}`)
  return listing
}

/** The files of a folder that are read, and what is left. */
function looked(folder: string): FactoryTree {
  const tree = factoryTree(listed(folder))
  if ('refused' in tree) throw new Error(`refused: ${tree.refused}`)
  return tree
}

const paths = (listing: FolderListing): string[] => listing.files.map((file) => file.path)

/** Once the lister has looked at the name `after`, `folder` is moved aside; `then` lays what stands in its place. */
function movesAside(folder: string, after: string, then: () => void = () => {}): void {
  look.then = (asked) => {
    if (path.basename(asked) !== after) return
    look.then = undefined
    renameSync(folder, `${folder}-moved`)
    made.push(`${folder}-moved`)
    then()
  }
}

/** Once the lister has looked at the name `after`, a link to `target` stands in the place of `folder`. */
const becomesALink = (folder: string, target: string, after = path.basename(folder)): void => movesAside(folder, after, () => symlinkSync(target, folder))

/** What a look that is not made fails with: the process could not come back to the folder that it stands in. */
const NO_WAY_BACK = 'The folder that the command runs in cannot be entered by its own path, so a factory folder cannot be looked at from it. Run the command from another folder.'

/** The folder that the process stands in, as the disk tells folders apart. */
function whereItStands(): string {
  const here = lstatSync('.', { bigint: true })
  return `${here.dev}:${here.ino}`
}

/** What `ask` answers while the process stands in a folder under one that gives no permission to pass. */
async function fromAFolderWithNoWayBack<Answer>(ask: () => Answer): Promise<Answer> {
  const above = await folderWith(['stands/'])
  const started = process.cwd()
  process.chdir(path.join(above, 'stands'))
  await chmod(above, 0o000)
  try {
    return ask()
  } finally {
    await chmod(above, 0o700)
    process.chdir(started)
  }
}

afterEach(() => {
  look.then = undefined
})

afterAll(async () => {
  for (const folder of made) await rm(folder, { recursive: true, force: true })
})

describe('a factory folder as it is listed', () => {
  it('lists the made-up folder "tiny": two files, 280 bytes', () => {
    const tree = looked(path.join(FIXTURES, 'tiny'))
    expect(tree.files).toEqual([
      { path: 'factory.yaml', bytes: 115 },
      { path: 'workers/foreman/worker.md', bytes: 165 },
    ])
    expect([tree.bytes, tree.left]).toEqual([280, []])
  })

  it('lists the made-up folder "ticket-line": eleven files are read, one of them a program, and README.md is not', () => {
    const tree = looked(path.join(FIXTURES, 'ticket-line'))
    expect(tree.files.map((file) => file.path)).toEqual([
      'factory.yaml',
      'automations/New ticket/automation.md',
      'automations/nightly-sweep/automation.md',
      'runners/linux-small.yaml',
      'scorers/Reply quality/scorer.md',
      'skills/ticket-reply/SKILL.md',
      'skills/ticket-reply/scripts/draft-reply',
      'webhooks/helpdesk.yaml',
      'workers/coder/worker.md',
      'workers/foreman/worker.md',
      'workers/reviewer/worker.md',
    ])
    expect(tree.files.filter((file) => file.program)).toEqual([{ path: 'skills/ticket-reply/scripts/draft-reply', bytes: 172, program: true }])
    expect([tree.bytes, tree.left]).toEqual([4708, [{ why: 'notPartOfTheSpec', count: 1, paths: ['README.md'] }]])
    expect(factoryHolds(tree.files)).toEqual({ workers: ['coder', 'foreman', 'reviewer'], automations: ['New ticket', 'nightly-sweep'], runners: ['linux-small'], webhooks: ['helpdesk'], skills: ['skills/ticket-reply'], scorers: ['Reply quality'], benchmarks: [], stageFiles: 0 })
  })

  it('says of a folder that is not there, of a file and of a link where the folder belongs that it listed nothing', async () => {
    const folder = await folderWith(['factory.yaml', 'real/factory.yaml'])
    await symlink(path.join(folder, 'real'), path.join(folder, 'linked'))
    expect(listFactoryFolder(path.join(folder, 'not-there'))).toBe('missing')
    expect(listFactoryFolder(path.join(folder, 'factory.yaml'))).toBe('notAFolder')
    expect(listFactoryFolder(path.join(folder, 'linked'))).toBe('link')
    expect(paths(listed(path.join(folder, 'real')))).toEqual(['factory.yaml'])
  })

  it('follows no link: a link to a file and a link to a folder are passed over, whatever they point at', async () => {
    const outside = await folderWith(['secret.md', 'skill/SKILL.md'])
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md', 'skills/'])
    await symlink(path.join(outside, 'secret.md'), path.join(folder, 'workers', 'foreman', 'notes.md'))
    await symlink(path.join(outside, 'skill'), path.join(folder, 'skills', 'borrowed'))
    await symlink(path.join(outside, 'nothing-there'), path.join(folder, 'runners'))
    const listing = listed(folder)
    expect(paths(listing)).toEqual(['factory.yaml', 'workers/foreman/worker.md'])
    expect(listing.passed).toEqual([
      { path: 'runners', why: 'link' },
      { path: 'skills/borrowed', why: 'link' },
      { path: 'workers/foreman/notes.md', why: 'link' },
    ])
    expect(looked(folder).left).toEqual([{ why: 'link', count: 3, paths: ['runners', 'skills/borrowed', 'workers/foreman/notes.md'] }])
  })

  it('refuses a folder whose factory.yaml is a link', async () => {
    const outside = await folderWith(['factory.yaml'])
    const folder = await folderWith(['workers/foreman/worker.md'])
    await symlink(path.join(outside, 'factory.yaml'), path.join(folder, 'factory.yaml'))
    expect(factoryTree(listed(folder))).toEqual({ refused: 'factoryFileIsALink' })
  })

  it('passes over a name that begins with a dot, at the top and inside, and enters no such folder', async () => {
    const folder = await folderWith(['factory.yaml', '.env', '.git/config', 'workers/foreman/worker.md', 'workers/foreman/.notes', 'skills/.hidden/SKILL.md'])
    const listing = listed(folder)
    expect(paths(listing)).toEqual(['factory.yaml', 'workers/foreman/worker.md'])
    expect(listing.passed).toEqual([
      { path: '.env', why: 'dot' },
      { path: '.git', why: 'dot' },
      { path: 'skills/.hidden', why: 'dot' },
      { path: 'workers/foreman/.notes', why: 'dot' },
    ])
  })

  it('enters only the eight folders that the spec names: another folder at the top costs one name, whatever it holds', async () => {
    const folder = await folderWith(['factory.yaml', 'README.md', 'node_modules/a/b/c.js', 'node_modules/d.js', 'agents/one/agent.md', 'stages/triage.md', 'benchmarks/replies/suite.yaml'])
    const listing = listed(folder, { ...FACTORY_FOLDER_LIMITS, names: 9 })
    expect(paths(listing)).toEqual(['README.md', 'benchmarks/replies/suite.yaml', 'factory.yaml', 'stages/triage.md'])
    expect(listing.passed).toEqual([
      { path: 'agents', why: 'notPartOfTheSpec' },
      { path: 'node_modules', why: 'notPartOfTheSpec' },
    ])
    expect(listing.cut).toBe(false)
    expect(looked(folder).left).toEqual([{ why: 'notPartOfTheSpec', count: 3, paths: ['README.md', 'agents', 'node_modules'] }])
  })

  it('reads 400 of 401 files and says that one was left', async () => {
    const folder = await folderWith(['factory.yaml', ...Array.from({ length: 400 }, (_, at) => `runners/r${String(at).padStart(3, '0')}.yaml`)], 1)
    const tree = looked(folder)
    expect(tree.files).toHaveLength(400)
    expect(tree.left).toEqual([{ why: 'tooMany', count: 1, paths: ['runners/r399.yaml'] }])
  })

  it('leaves a file that is a byte past its bound, and reads one that is at it', async () => {
    const folder = await folderWith(['factory.yaml'])
    await writeFile(path.join(folder, 'factory.yaml'), 'x'.repeat(FACTORY_FOLDER_LIMITS.fileBytes))
    await mkdir(path.join(folder, 'workers', 'foreman'), { recursive: true })
    await writeFile(path.join(folder, 'workers', 'foreman', 'worker.md'), 'x'.repeat(FACTORY_FOLDER_LIMITS.fileBytes + 1))
    const tree = looked(folder)
    expect(tree.files).toEqual([{ path: 'factory.yaml', bytes: 262_144 }])
    expect(tree.left).toEqual([{ why: 'tooLarge', count: 1, paths: ['workers/foreman/worker.md'] }])
    await writeFile(path.join(folder, 'factory.yaml'), 'x'.repeat(FACTORY_FOLDER_LIMITS.fileBytes + 1))
    expect(factoryTree(listed(folder))).toEqual({ refused: 'factoryFileTooLarge', bytes: 262_145 })
  })

  it('takes "__proto__" as a name like any other: of a worker, of a file at the top and of a folder at the top', async () => {
    const folder = await folderWith(['factory.yaml', 'workers/__proto__/worker.md', 'runners/__proto__.yaml'])
    expect(factoryHolds(looked(folder).files)).toMatchObject({ workers: ['__proto__'], runners: ['__proto__'] })
    const atTheTop = await folderWith(['factory.yaml', '__proto__/worker.md'])
    expect(looked(atTheTop).left).toEqual([{ why: 'notPartOfTheSpec', count: 1, paths: ['__proto__'] }])
  })

  it('enters eight folders of a path and not a ninth', async () => {
    const eight = 'skills/a/b/c/d/e/f/g'
    const folder = await folderWith(['factory.yaml', `${eight}/at-the-bound.md`, `${eight}/h/too-deep.md`])
    const listing = listed(folder)
    expect(paths(listing)).toEqual(['factory.yaml', `${eight}/at-the-bound.md`])
    expect(listing.passed).toEqual([{ path: `${eight}/h`, why: 'tooDeep' }])
  })

  it('looks at no more names than its bound, in all folders together, and says that it stopped', async () => {
    const folder = await folderWith(['factory.yaml', ...Array.from({ length: 12 }, (_, at) => `runners/r${at}.yaml`)])
    const listing = listed(folder, { ...FACTORY_FOLDER_LIMITS, names: 7 })
    expect(listing.cut).toBe(true)
    expect(listing.files.length + listing.passed.length).toBeLessThanOrEqual(7)
    expect(listed(folder, { ...FACTORY_FOLDER_LIMITS, names: 14 }).cut).toBe(false)
  })

  it('passes over what is neither a file nor a folder: a pipe is not opened', async () => {
    const folder = await folderWith(['factory.yaml', 'runners/'])
    execFileSync('mkfifo', [path.join(folder, 'runners', 'door.yaml')])
    expect(listed(folder).passed).toEqual([{ path: 'runners/door.yaml', why: 'notAFile' }])
  })

  it('counts a name that it cannot look at: one whose bytes are no text', async (context) => {
    const folder = await folderWith(['factory.yaml', 'runners/'])
    try {
      await writeFile(Buffer.concat([Buffer.from(`${path.join(folder, 'runners')}${path.sep}`), Buffer.from([0x72, 0xff]), Buffer.from('.yaml')]), 'x')
    } catch {
      // A system that takes only names that are text has no such file to pass over.
      context.skip()
    }
    expect(listed(folder).passed).toEqual([{ why: 'unseen' }])
    expect(looked(folder).left).toEqual([{ why: 'unseen', count: 1, paths: [] }])
  })

  // The owner of a system reads every folder: there the case has nothing to hold.
  it.skipIf(process.getuid?.() === 0)('says so of a folder inside that it may not list, and of the folder itself', async () => {
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md', 'skills/closed/SKILL.md'])
    await chmod(path.join(folder, 'skills', 'closed'), 0o000)
    try {
      const listing = listed(folder)
      expect(paths(listing)).toEqual(['factory.yaml', 'workers/foreman/worker.md'])
      expect(listing.passed).toEqual([{ path: 'skills/closed', why: 'unlisted' }])
      expect(listFactoryFolder(path.join(folder, 'skills', 'closed'))).toBe('unlisted:noPermission')
    } finally {
      await chmod(path.join(folder, 'skills', 'closed'), 0o700)
    }
  })

  // Where a folder is stepped into through a descriptor that follows no link (Linux), a link is refused at the step; elsewhere the step follows it, and the look ends.
  const NO_LINK_IS_STEPPED_INTO = process.platform === 'linux'

  it('lists nothing of a folder outside when a folder inside becomes a link to it during the look: the name could not be listed, or the look ends as changed where a step follows a link', async () => {
    const outside = await folderWith(['OUTSIDE/worker.md'])
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md'])
    becomesALink(path.join(folder, 'workers'), outside)
    expect(listFactoryFolder(folder)).toEqual(NO_LINK_IS_STEPPED_INTO ? { files: [{ path: 'factory.yaml', bytes: 10 }], passed: [{ path: 'workers', why: 'unlisted' }], cut: false } : 'changed')
  })

  it('lists nothing where the folder itself becomes a link to another folder during the look: it could not be listed, or the look ends as changed where a step follows a link', async () => {
    const outside = await folderWith(['factory.yaml', 'workers/OUTSIDE/worker.md'])
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md'])
    becomesALink(folder, outside)
    expect(listFactoryFolder(folder)).toBe(NO_LINK_IS_STEPPED_INTO ? 'unlisted' : 'changed')
  })

  it.runIf(NO_LINK_IS_STEPPED_INTO)('steps into a folder by its name where the system keeps no folder of the descriptors that are open', async () => {
    const step = process.chdir.bind(process)
    const stepped = vi.spyOn(process, 'chdir').mockImplementation((asked) => {
      if (asked.startsWith('/proc/')) throw Object.assign(new Error('ENOENT: no such file or directory'), { code: 'ENOENT' })
      step(asked)
    })
    try {
      expect(paths(listed(path.join(FIXTURES, 'tiny')))).toEqual(['factory.yaml', 'workers/foreman/worker.md'])
    } finally {
      stepped.mockRestore()
    }
  })

  it.runIf(NO_LINK_IS_STEPPED_INTO)('never stands in what a link points at, not for one question, where a folder becomes a link after it was looked at', async () => {
    const outside = await folderWith(['OUTSIDE/worker.md'])
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md'])
    const stood: string[] = []
    movesAside(path.join(folder, 'workers'), 'workers', () => {
      symlinkSync(outside, path.join(folder, 'workers'))
      // From the exchange on, each question of where the process stands is written down.
      look.then = (asked) => {
        if (asked === '.') stood.push(process.cwd())
      }
    })
    listFactoryFolder(folder)
    expect(stood.length).toBeGreaterThan(0)
    expect(stood).not.toContain(realpathSync(outside))
  })

  it('walks no path twice: a folder that becomes a link while the look is below it leads nowhere else', async () => {
    const outside = await folderWith(['a/OUTSIDE.md', 'b/OUTSIDE.md'])
    const folder = await folderWith(['factory.yaml', 'stages/a/in.md', 'stages/b/in.md'])
    becomesALink(path.join(folder, 'stages'), outside, 'a')
    expect(paths(listed(folder))).toEqual(['factory.yaml', 'stages/a/in.md', 'stages/b/in.md'])
  })

  it('stands where the process was started after every look, whatever its end', async () => {
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md', 'changes/factory.yaml', 'changes/workers/foreman/worker.md'])
    await symlink(folder, `${folder}-link`)
    made.push(`${folder}-link`)
    const started = process.cwd()
    /** How a look ended, and where the process stands after it. */
    const ended = (asked: string): [end: string, stands: string] => {
      const listing = listFactoryFolder(asked)
      return [typeof listing === 'string' ? listing : 'listed', process.cwd()]
    }
    const ends = [ended(folder), ended(path.join(folder, 'not-there')), ended(path.join(folder, 'factory.yaml')), ended(`${folder}-link`)]
    // While the look stands inside it, a folder goes to another folder: the step back out of it leads elsewhere.
    look.then = (asked) => {
      if (asked !== 'foreman') return
      look.then = undefined
      renameSync(path.join(folder, 'changes', 'workers'), path.join(folder, 'workers-elsewhere'))
    }
    expect([...ends, ended(path.join(folder, 'changes'))]).toEqual([
      ['listed', started],
      ['missing', started],
      ['notAFolder', started],
      ['link', started],
      ['changed', started],
    ])
  })

  it('fails where the folder that the process stands in is another one after the look', async () => {
    const outside = await folderWith(['elsewhere.md'])
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md'])
    const stands = await folderWith([])
    const started = process.cwd()
    process.chdir(stands)
    try {
      becomesALink(stands, outside, 'workers')
      expect(() => listFactoryFolder(folder)).toThrow('The folder that the command runs in was moved or replaced while a factory folder was looked at. Run the command again.')
    } finally {
      process.chdir(started)
    }
  })

  it('fails in the same words where the process cannot be put back in the folder that it stood in', async () => {
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md'])
    const stands = await folderWith([])
    const started = process.cwd()
    process.chdir(stands)
    try {
      movesAside(stands, 'workers')
      expect(() => listFactoryFolder(folder)).toThrow('The folder that the command runs in was moved or replaced while a factory folder was looked at. Run the command again.')
    } finally {
      process.chdir(started)
    }
  })

  it('says that there is no folder where the folder is gone between the look at its name and the step into it', async () => {
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md'])
    movesAside(folder, path.basename(folder))
    expect(listFactoryFolder(folder)).toBe('missing')
  })

  it.skipIf(process.getuid?.() === 0)('makes no look where the process could not come back: it stands in a folder under one that gives no permission', async () => {
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md'])
    await fromAFolderWithNoWayBack(() => {
      const stood = whereItStands()
      expect(() => listFactoryFolder(folder)).toThrow(NO_WAY_BACK)
      expect(whereItStands()).toBe(stood)
    })
  })

  it.skipIf(process.getuid?.() === 0)("keeps each refusal's own word from such a folder: no such folder, a link and a file", async () => {
    const folder = await folderWith(['factory.yaml'])
    await symlink(folder, `${folder}-link`)
    made.push(`${folder}-link`)
    await fromAFolderWithNoWayBack(() => {
      const asked = [path.join(folder, 'not-there'), `${folder}-link`, path.join(folder, 'factory.yaml')]
      expect(asked.map((one) => listFactoryFolder(one))).toEqual(['missing', 'link', 'notAFolder'])
    })
  })

  it('makes no look where the process stands in a folder whose name is no text', async (context) => {
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md'])
    const stands = await folderWith([])
    const noText = Buffer.concat([Buffer.from(`${stands}-`), Buffer.from([0x62, 0x61, 0x64, 0xff, 0xfe])])
    const started = process.cwd()
    process.chdir(stands)
    try {
      try {
        renameSync(stands, noText)
      } catch {
        // A system that takes only names that are text has no such folder to stand in.
        context.skip()
      }
      // The system is asked anew where the process stands: it answers with the text that the bytes read as.
      process.chdir('.')
      const stood = whereItStands()
      expect(() => listFactoryFolder(folder)).toThrow(NO_WAY_BACK)
      expect(whereItStands()).toBe(stood)
    } finally {
      process.chdir(started)
      await rm(noText, { recursive: true, force: true })
    }
  })

  it('steps by no path where a look ends in the folder that the process stands in: moved meanwhile, that folder is listed as it is', async () => {
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md'])
    const started = process.cwd()
    process.chdir(folder)
    try {
      movesAside(folder, 'workers')
      expect(paths(listed(folder))).toEqual(['factory.yaml', 'workers/foreman/worker.md'])
    } finally {
      process.chdir(started)
    }
  })

  it('counts a file once where a name whose bytes are no text stands beside the name that it reads as', async (context) => {
    const folder = await folderWith(['factory.yaml', 'runners/'])
    try {
      await writeFile(Buffer.concat([Buffer.from(`${path.join(folder, 'runners')}${path.sep}`), Buffer.from([0x72, 0xff]), Buffer.from('.yaml')]), 'x'.repeat(5))
    } catch {
      // A system that takes only names that are text has no such pair.
      context.skip()
    }
    await writeFile(path.join(folder, 'runners', 'r\ufffd.yaml'), 'x'.repeat(1000))
    const listing = listed(folder)
    expect(listing.files).toEqual([
      { path: 'factory.yaml', bytes: 10 },
      { path: 'runners/r\ufffd.yaml', bytes: 1000 },
    ])
    expect(listing.passed).toEqual([{ why: 'unseen' }])
  })

  it('finds factory.yaml however many names stand beside it at the top', async () => {
    const folder = await folderWith(['factory.yaml', ...Array.from({ length: 200 }, (_, at) => `other-${at}.txt`)])
    const listing = listed(folder, { ...FACTORY_FOLDER_LIMITS, names: 1 })
    expect([paths(listing), listing.passed, listing.cut]).toEqual([['factory.yaml'], [], true])
  })

  it('enters no folder below the top that the spec names no file under: it costs one name, whatever it holds', async () => {
    const folder = await folderWith([
      'factory.yaml',
      'automations/nightly/automation.md',
      'automations/nightly/node_modules/a/b.js',
      'benchmarks/b/suite.yaml',
      'benchmarks/b/tasks/t.yaml',
      'benchmarks/b/tasks/more/t.yaml',
      'runners/more/r.yaml',
      'scorers/q/extra/scorer.md',
      'stages/a/b/c.md',
      'workers/foreman/worker.md',
      'workers/foreman/notes/x.md',
      'workers/foreman/skills/s/deep/SKILL.md',
    ])
    const listing = listed(folder, { ...FACTORY_FOLDER_LIMITS, names: 28 })
    expect(paths(listing)).toEqual(['automations/nightly/automation.md', 'benchmarks/b/suite.yaml', 'benchmarks/b/tasks/t.yaml', 'factory.yaml', 'stages/a/b/c.md', 'workers/foreman/skills/s/deep/SKILL.md', 'workers/foreman/worker.md'])
    expect(listing.passed).toEqual([
      { path: 'automations/nightly/node_modules', why: 'notPartOfTheSpec' },
      { path: 'benchmarks/b/tasks/more', why: 'notPartOfTheSpec' },
      { path: 'runners/more', why: 'notPartOfTheSpec' },
      { path: 'scorers/q/extra', why: 'notPartOfTheSpec' },
      { path: 'workers/foreman/notes', why: 'notPartOfTheSpec' },
    ])
    expect(listing.cut).toBe(false)
  })

  // The owner of a system reaches and enters every folder: there the case has nothing to hold.
  it.skipIf(process.getuid?.() === 0)('says of a folder that it cannot reach that it could not be looked at, and of one that it may list and not enter that it could not be listed', async () => {
    const folder = await folderWith(['closed/factory/factory.yaml', 'listed/factory.yaml', 'inside/factory.yaml', 'inside/stages/a.md'])
    const closed = [path.join(folder, 'closed'), path.join(folder, 'listed'), path.join(folder, 'inside', 'stages')]
    await chmod(closed[0], 0o000)
    await chmod(closed[1], 0o444)
    await chmod(closed[2], 0o444)
    try {
      expect(listFactoryFolder(path.join(folder, 'closed', 'factory'))).toBe('unseen:noPermission')
      expect(listFactoryFolder(path.join(folder, 'listed'))).toBe('unlisted:noPermission')
      expect(listed(path.join(folder, 'inside')).passed).toEqual([{ path: 'stages', why: 'unlisted' }])
    } finally {
      for (const one of closed) await chmod(one, 0o700)
    }
  })
})

describe('a factory folder as its files are opened', () => {
  /** A folder as it was read. */
  function read(...asked: Parameters<typeof readFactoryFolder>): FolderRead {
    const answer = readFactoryFolder(...asked)
    if (typeof answer === 'string') throw new Error(`not listed: ${answer}`)
    return answer
  }

  /** What a case does once the lister has looked at the last name of the folder that `folderWith(['factory.yaml', 'workers/foreman/worker.md'])` makes: every file is listed by then, and none is opened. */
  const onceListed = (then: () => void): void => {
    look.then = (asked) => {
      if (asked !== 'worker.md') return
      look.then = undefined
      then()
    }
  }

  it.each(['tiny', 'ticket-line', 'page-line', 'odd', 'as-the-examples'])('opens the files of the made-up folder "%s" that are read, each as it stands byte for byte, and no other', (name) => {
    const { tree, files } = read(path.join(FIXTURES, name))
    if ('refused' in tree) throw new Error(tree.refused)
    expect(files.map((file) => [file.path, file.bytes.length, file.program])).toEqual(tree.files.map((file) => [file.path, file.bytes, file.program]))
    for (const file of files) expect(Buffer.from(file.bytes).equals(readFileSync(path.join(FIXTURES, name, file.path)))).toBe(true)
    expect(files.map((file) => file.path)).not.toContain('README.md')
  })

  it('stands where the process was started after it has opened the files', async () => {
    const started = process.cwd()
    read(path.join(FIXTURES, 'ticket-line'))
    expect(process.cwd()).toBe(started)
  })

  it('opens no file that is left out, and none where the folder is refused', async () => {
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md', 'skills/s/SKILL.md'])
    expect(read(folder, { leaveOut: ['skills/s/SKILL.md'] }).files.map((file) => file.path)).toEqual(['factory.yaml', 'workers/foreman/worker.md'])
    expect(read(folder, { leaveOut: ['not/there.md'] })).toEqual({ tree: { refused: 'nothingLeftOut', path: 'not/there.md' }, files: [] })
  })

  it('ends the look as changed where another file stands at a name when it is opened, though it has the same size', async () => {
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md'])
    onceListed(() => {
      writeFileSync(path.join(folder, 'other'), 'y'.repeat(10))
      renameSync(path.join(folder, 'other'), path.join(folder, 'factory.yaml'))
    })
    expect(readFactoryFolder(folder)).toBe('changed')
  })

  it('reads no more of a file than was listed: a file that grew since ends the look as changed', async () => {
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md'])
    onceListed(() => appendFileSync(path.join(folder, 'workers', 'foreman', 'worker.md'), 'more'))
    expect(readFactoryFolder(folder)).toBe('changed')
  })

  it('opens no link: a file that became a link since it was listed ends the look as changed', async () => {
    const outside = await folderWith(['secret.md'])
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md'])
    onceListed(() => {
      rmSync(path.join(folder, 'factory.yaml'))
      symlinkSync(path.join(outside, 'secret.md'), path.join(folder, 'factory.yaml'))
    })
    expect(readFactoryFolder(folder)).toBe('changed')
  })

  it('ends the look as changed where a folder on the way to a file is another one when the file is opened', async () => {
    const outside = await folderWith(['foreman/worker.md'])
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md'])
    onceListed(() => {
      renameSync(path.join(folder, 'workers'), path.join(folder, 'workers-aside'))
      renameSync(outside, path.join(folder, 'workers'))
    })
    expect(readFactoryFolder(folder)).toBe('changed')
  })

  // The owner of a system opens every file: there the case has nothing to hold.
  it.skipIf(process.getuid?.() === 0)('leaves a file that gives no permission to be opened, with its reason; factory.yaml so refuses the folder', async () => {
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md', 'workers/night/worker.md'])
    await chmod(path.join(folder, 'workers', 'night', 'worker.md'), 0o000)
    const { tree, files } = read(folder)
    expect(files.map((file) => file.path)).toEqual(['factory.yaml', 'workers/foreman/worker.md'])
    expect(tree).toEqual({ files: [{ path: 'factory.yaml', bytes: 10 }, { path: 'workers/foreman/worker.md', bytes: 10 }], bytes: 20, left: [{ why: 'unopened', count: 1, paths: ['workers/night/worker.md'] }], missed: [{ path: 'workers/night/worker.md', why: 'unopened', because: 'noPermission' }] })
    await chmod(path.join(folder, 'factory.yaml'), 0o000)
    expect(read(folder)).toEqual({ tree: { refused: 'factoryFileUnopened', because: 'noPermission' }, files: [] })
  })

  it('leaves a file that has a second name (a hard link) and hands on none of its bytes; factory.yaml so refuses the folder', async () => {
    const outside = await folderWith(['notes.md', 'kept.yaml'])
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md'])
    await mkdir(path.join(folder, 'workers', 'night'))
    linkSync(path.join(outside, 'notes.md'), path.join(folder, 'workers', 'night', 'worker.md'))
    const { tree, files } = read(folder)
    expect(files.map((file) => file.path)).toEqual(['factory.yaml', 'workers/foreman/worker.md'])
    expect(tree).toEqual({ files: [{ path: 'factory.yaml', bytes: 10 }, { path: 'workers/foreman/worker.md', bytes: 10 }], bytes: 20, left: [{ why: 'severalNames', count: 1, paths: ['workers/night/worker.md'] }], missed: [{ path: 'workers/night/worker.md', why: 'severalNames' }] })
    linkSync(path.join(folder, 'factory.yaml'), path.join(outside, 'second-name.yaml'))
    expect(read(folder)).toEqual({ tree: { refused: 'factoryFileHasNames' }, files: [] })
  })

  it('names with such a file each of its names beside it that has the form of a file under way of a write, and no other name', async () => {
    const folder = await folderWith(['factory.yaml', 'workers/foreman/worker.md'])
    linkSync(path.join(folder, 'workers/foreman/worker.md'), path.join(folder, 'workers/foreman/.0123456789ab.tmp'))
    // A name that has not the form, and one of the form in another folder: neither is named.
    linkSync(path.join(folder, 'workers/foreman/worker.md'), path.join(folder, 'workers/foreman/.keep.tmp'))
    linkSync(path.join(folder, 'workers/foreman/worker.md'), path.join(folder, '.ffffffffffff.tmp'))
    expect(read(folder).tree).toMatchObject({ missed: [{ path: 'workers/foreman/worker.md', why: 'severalNames', leftover: ['.0123456789ab.tmp'] }] })
    for (const name of ['.00000000000b.tmp', '.00000000000a.tmp']) linkSync(path.join(folder, 'factory.yaml'), path.join(folder, name))
    expect(read(folder)).toEqual({ tree: { refused: 'factoryFileHasNames', leftover: ['.00000000000a.tmp', '.00000000000b.tmp'] }, files: [] })
  })

  it('lists a file once where it stands under factory.yaml and under the same name in other capitals, as a disk without capitals hands it', async () => {
    const folder = await folderWith(['factory.yaml', 'FACTORY.YAML'])
    // One file under two names: the nearest that a disk which tells capitals apart comes to one that does not.
    linkSync(path.join(folder, 'factory.yaml'), path.join(folder, 'Factory.yaml'))
    expect(paths(listed(folder))).toEqual(['FACTORY.YAML', 'factory.yaml'])
  })
})

