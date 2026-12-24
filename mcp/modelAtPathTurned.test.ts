import { execFileSync } from 'node:child_process'
import { renameSync } from 'node:fs'
import { mkdir, mkdtemp, open, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { IMPORT_WORDS } from '../src/api/traces'
import { modelOutsideWords } from '../src/drop/modelWords'
import { FORMS_READ } from '../src/drop/words'
import { FILE_LIMITS } from '../src/files/limits'
import { sha256 } from '../src/files/sha256'
import { fileWords } from '../src/files/words'
import { binaryStl, cube } from '../src/solid/model/testing/figures'
import { MODEL, modelSource } from './server'

/**
 * `modelSource`, which reads the file of "model" of add_shapes, held by what it asks of the disk: every asking
 * is a moment, in its order. The file is read only where it lies under the workspace folder, also where its
 * name, or a folder above it, is turned into a link that leads out of the folder while it is read: the row
 * makes the turn itself, once, right before one moment, and tries every moment of a reading in turn.
 */

/** What the rows hold of the disk: every asking of it as a moment, in its order, the path that each asking by a path names, and the turn that is made right before one of them. */
const disk = vi.hoisted(() => ({ moments: [] as string[], names: [] as string[], turnBefore: -1, turn: (): void => {} }))

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>()
  type Asked = (...all: unknown[]) => Promise<unknown>
  const moment = (what: string): void => {
    if (disk.moments.push(what) - 1 === disk.turnBefore) disk.turn()
  }
  const asked = (what: 'stat' | 'lstat' | 'realpath'): Asked => (...all) => {
    disk.names.push(String(all[0]))
    moment(what)
    return (real[what] as Asked)(...all)
  }
  const opened: Asked = async (...all) => {
    disk.names.push(String(all[0]))
    moment('open')
    const handle = (await (real.open as Asked)(...all)) as { read: Asked; stat: Asked }
    const [read, stat] = [handle.read.bind(handle), handle.stat.bind(handle)]
    handle.read = (...some) => {
      moment(READ)
      return read(...some)
    }
    handle.stat = (...some) => {
      moment('the open file asked what it is')
      return stat(...some)
    }
    return handle
  }
  const stood = { ...real, stat: asked('stat'), lstat: asked('lstat'), realpath: asked('realpath'), open: opened }
  return { ...stood, default: stood }
})

const READ = 'a read of the open file'

let root: string
let cases = 0
/** A made-up model that lies in the folder, and a wider one that lies outside it. */
let gate: Buffer
let far: Buffer

const stlOf = async (corners: ArrayLike<number>): Promise<Buffer> => Buffer.from(await binaryStl(corners).arrayBuffer())

/** A workspace folder of one case with a folder `in` inside it, and a folder beside it that is outside. */
async function folders(): Promise<{ workspace: string; inside: string; outside: string }> {
  const top = path.join(root, `case-${(cases += 1)}`)
  const made = { workspace: path.join(top, 'ws'), inside: path.join(top, 'ws', 'in'), outside: path.join(top, 'far') }
  await mkdir(made.inside, { recursive: true })
  await mkdir(made.outside)
  return made
}

/** Where a turn is made: at the name itself, or at the folder above it. */
type Turned = 'the name' | 'a folder above it'

/** What the reading says: the hash of the bytes that it read, or its refusal. */
const said = (workspace: string, wanted: string, home = root): Promise<string> => modelSource(workspace, wanted, home).then((read) => sha256(read.bytes), (error: Error) => error.message)

/**
 * The model in the folder is read while the link that waits beside it takes its place right before the moment
 * of that number (no turn at -1). The link leads to the model outside, under the same name.
 */
async function readWithATurn(turned: Turned, before: number): Promise<{ said: string; asked: string; workspace: string; moments: string[] }> {
  const { workspace, inside, outside } = await folders()
  const asked = path.join(inside, 'gate.stl')
  await writeFile(asked, gate)
  await writeFile(path.join(outside, 'gate.stl'), far)
  const [stands, waits] = turned === 'the name' ? [asked, path.join(inside, 'waits.lnk')] : [inside, path.join(workspace, 'waits.lnk')]
  await symlink(turned === 'the name' ? path.join(outside, 'gate.stl') : outside, waits)
  const turn = (): void => {
    renameSync(stands, `${stands}.was`)
    renameSync(waits, stands)
  }
  Object.assign(disk, { moments: [], names: [], turnBefore: before, turn })
  return { said: await said(workspace, asked), asked, workspace, moments: disk.moments }
}

/** A reading with no turn, of a path in a workspace of its own: what it said and the moments of the disk. */
async function readAt(lay: (at: { workspace: string; inside: string; outside: string }) => Promise<string>): Promise<{ said: string; wanted: string; workspace: string; moments: string[]; names: string[] }> {
  const at = await folders()
  const wanted = await lay(at)
  Object.assign(disk, { moments: [], names: [], turnBefore: -1 })
  return { said: await said(at.workspace, wanted, at.outside), wanted, workspace: at.workspace, moments: disk.moments, names: disk.names }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'mcp-model-turned-'))
  gate = await stlOf(cube())
  far = await stlOf(cube().map((along, place) => (place % 3 === 0 ? 2 * along : along)))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('the file of "model" while its name is turned into a link that leads out of the workspace folder', () => {
  it.each<Turned>(['the name', 'a folder above it'])('is read or refused, and the model outside is never read, at whichever asking of the disk %s is turned', async (turned) => {
    const whole = await readWithATurn(turned, -1)
    expect(whole.said).toBe(sha256(gate))
    expect(whole.moments.length).toBeGreaterThanOrEqual(12)
    const readThrough: string[] = []
    for (let before = 0; before < whole.moments.length; before += 1) {
      const { said: now, asked, workspace } = await readWithATurn(turned, before)
      if (now === sha256(far)) readThrough.push(`before ${whole.moments[before]} (${before})`)
      else expect([sha256(gate), modelOutsideWords('gate.stl', workspace), IMPORT_WORDS.noFile(asked)], `before ${whole.moments[before]} (${before})`).toContain(now)
    }
    expect(readThrough).toEqual([])
  })

  it('refuses a link that stands before the reading begins in the sentence of the folder, with nothing opened', async () => {
    for (const turned of ['the name', 'a folder above it'] as const) {
      const { said: now, workspace, moments } = await readWithATurn(turned, 0)
      expect(now).toBe(modelOutsideWords('gate.stl', workspace))
      expect(moments).not.toContain('open')
    }
  })

  it('opens the file once, judges it before the first byte is read and reads every byte from that open file', async () => {
    const { moments } = await readWithATurn('the name', -1)
    expect(moments.filter((moment) => moment === 'open')).toEqual(['open'])
    const firstRead = moments.indexOf(READ)
    expect(moments.slice(firstRead).filter((moment) => moment !== READ)).toEqual([])
    expect(moments.slice(0, firstRead).filter((moment) => moment === 'realpath').length).toBeGreaterThanOrEqual(4)
  })
})

describe('a path of "model" that does not end as a 3D model file ends', () => {
  it.each(['gate', 'gate.txt', 'gate.stl.txt', 'gate.stl.bak', 'id_rsa', 'gate.pem', '.env', 'gate.stl/'])('is refused before the disk is asked: %s', async (name) => {
    const { said: now, moments } = await readAt(async ({ inside }) => {
      if (!name.endsWith('/')) await writeFile(path.join(inside, name), gate)
      return path.join(inside, name)
    })
    expect(now).toBe(MODEL.ending)
    expect(moments).toEqual([])
  })

  it('names the seven forms in its sentence, and each of them is a path that is looked at', async () => {
    for (const form of FORMS_READ) {
      expect(MODEL.ending).toContain(form)
      const { said: now, wanted } = await readAt(async ({ inside }) => path.join(inside, `gate.${form.toLowerCase()}`))
      expect(now).toBe(IMPORT_WORDS.noFile(wanted))
    }
  })

  it('refuses a link in the folder that ends as a model and leads to a file of the folder that ends otherwise: a binary STL under another ending is not read', async () => {
    const { said: now, workspace, moments } = await readAt(async ({ inside }) => {
      await writeFile(path.join(inside, 'gate.bin'), gate)
      await symlink(path.join(inside, 'gate.bin'), path.join(inside, 'gate.stl'))
      return path.join(inside, 'gate.stl')
    })
    expect(now).toBe(modelOutsideWords('gate.stl', workspace))
    expect(moments).not.toContain('open')
  })
})

describe('the bounds of the file of "model"', () => {
  it('refuses a file of one byte more than a stored file may have by the size of the open file, with no byte read', async () => {
    const { said: now, moments } = await readAt(async ({ inside }) => {
      const file = await open(path.join(inside, 'heavy.stl'), 'w')
      await file.truncate(FILE_LIMITS.file + 1)
      await file.close()
      return path.join(inside, 'heavy.stl')
    })
    expect(now).toBe(fileWords.tooLarge('heavy.stl', FILE_LIMITS.file + 1))
    expect(moments).toContain('open')
    expect(moments).not.toContain(READ)
  })

  it('refuses a folder and a path where no file is, with nothing opened', async () => {
    const folder = await readAt(async ({ inside }) => {
      await mkdir(path.join(inside, 'yard.stl'))
      return path.join(inside, 'yard.stl')
    })
    expect(folder.said).toBe(IMPORT_WORDS.folder(folder.wanted))
    const none = await readAt(async ({ inside }) => path.join(inside, 'none.stl'))
    expect(none.said).toBe(IMPORT_WORDS.noFile(none.wanted))
    expect([...folder.moments, ...none.moments]).not.toContain('open')
  })

  it('is not held by a pipe that has no writer: it is no plain file, and nothing is opened', async () => {
    const { said: now, wanted, moments } = await readAt(async ({ inside }) => {
      execFileSync('mkfifo', [path.join(inside, 'pipe.stl')])
      return path.join(inside, 'pipe.stl')
    })
    expect(now).toBe(IMPORT_WORDS.noFile(wanted))
    expect(moments).not.toContain('open')
  })

  it('reads a relative path from the workspace folder', async () => {
    const { said: now } = await readAt(async ({ inside }) => {
      await writeFile(path.join(inside, 'gate.stl'), gate)
      return path.join('in', 'gate.stl')
    })
    expect(now).toBe(sha256(gate))
  })
})

describe('a path of "model" that leads out of the workspace folder', () => {
  it('is refused by the home sign, by dots that climb and by its whole path, with nothing opened', async () => {
    for (const written of ['~/gate.stl', '../far/gate.stl', 'in/../../far/gate.stl', null]) {
      const { said: now, workspace, moments } = await readAt(async ({ outside }) => {
        await writeFile(path.join(outside, 'gate.stl'), far)
        return written ?? path.join(outside, 'gate.stl')
      })
      expect(now, String(written)).toBe(modelOutsideWords('gate.stl', workspace))
      expect(moments).not.toContain('open')
    }
  })

  /** What lies at a path outside the folder when it is asked for. */
  const LIES = ['a file', 'a folder', 'nothing'] as const
  const laid = async (at: string, lies: (typeof LIES)[number]): Promise<void> => {
    if (lies === 'a file') await writeFile(at, far)
    if (lies === 'a folder') await mkdir(at)
  }

  it.each(['~/gate.stl', '../far/gate.stl', 'in/../../far/gate.stl', '../far/no-such-folder/gate.stl', null])('is refused in the sentence of the folder whether a file, a folder or nothing lies there, and the disk is never asked for the name: %s', async (written) => {
    for (const lies of LIES) {
      const { said: now, workspace, names } = await readAt(async ({ outside }) => {
        await laid(path.join(outside, 'gate.stl'), lies)
        return written ?? path.join(outside, 'gate.stl')
      })
      expect(now, lies).toBe(modelOutsideWords('gate.stl', workspace))
      expect(names.filter((name) => path.basename(name) === 'gate.stl'), lies).toEqual([])
    }
  })

  it.each(['a link to a folder outside', 'a link to a folder that is not there'])('is refused in the same sentence through a folder of the workspace that is %s, whatever lies behind it, with the name not asked', async (through) => {
    for (const lies of LIES) {
      const { said: now, workspace, names } = await readAt(async ({ inside, outside }) => {
        await laid(path.join(outside, 'gate.stl'), lies)
        await symlink(through === 'a link to a folder outside' ? outside : path.join(outside, 'no-such-folder'), path.join(inside, 'out'))
        return 'in/out/gate.stl'
      })
      expect(now, lies).toBe(modelOutsideWords('gate.stl', workspace))
      expect(names.filter((name) => path.basename(name) === 'gate.stl'), lies).toEqual([])
    }
  })

  it('is refused in the same sentence where the name is a link in the folder that leads out, to a file, to a folder and to nothing, with nothing opened', async () => {
    for (const lies of LIES) {
      const { said: now, workspace, moments } = await readAt(async ({ inside, outside }) => {
        await laid(path.join(outside, 'gate.stl'), lies)
        await symlink(path.join(outside, 'gate.stl'), path.join(inside, 'gate.stl'))
        return 'in/gate.stl'
      })
      expect(now, lies).toBe(modelOutsideWords('gate.stl', workspace))
      expect(moments).not.toContain('open')
    }
  })
})

describe('a workspace folder that is not on this computer', () => {
  it('refuses every path of "model" in one sentence, a whole one too, before the disk is asked', async () => {
    Object.assign(disk, { moments: [], names: [], turnBefore: -1 })
    for (const wanted of ['gate.stl', '/srv/models/gate.stl', path.join(root, 'gate.stl')]) expect(await said('/srv/a-workspace-of-another-computer', wanted)).toBe(MODEL.notHere)
    expect(disk.moments).toEqual([])
  })
})
