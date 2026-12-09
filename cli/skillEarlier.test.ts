import { lstat, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { EXIT } from './errors'
import { listFiles } from './skillFiles'

/**
 * The installer where a copy of the skill lies under a name that the skill had before, over a made-up
 * declaration: today's technical word is `kit`, and the two before it are `quib` and, older, `zed`. Every name
 * of the skill in these rows is one that this declaration makes. Each row works in a scratch folder of its own,
 * with a source of its own, and never in a person's home.
 */

const TODAY = 'kit'
const EARLIER = 'quib'
const OLDEST = 'zed'

/** The installer over the made-up declaration, in which no form waits unless a row says otherwise. */
async function installerOf(notYet: string[] = []): Promise<typeof import('./skill')> {
  const declared = await vi.importActual<typeof import('../src/name.mjs')>('../src/name.mjs')
  vi.resetModules()
  vi.doMock('../src/name.mjs', () => ({ ...declared, TECH: declared.techForms({ word: TODAY, earlier: [EARLIER, OLDEST], notYet }) }))
  return import('./skill')
}

const roots: string[] = []

/** A skill's folder: a first page whose head names the skill, and a reference. */
async function skillAt(dir: string, name: string, version: string): Promise<string> {
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, 'SKILL.md'), `---\nname: ${name}\ndescription: ${version}\n---\n`)
  await writeFile(path.join(dir, 'reference.md'), `The reference of ${version}.`)
  return dir
}

/** A scratch folder with this version's skill as the source, and a skills folder that holds nothing yet. */
async function scene(): Promise<{ source: string; skills: string; at: (name: string) => string }> {
  const root = await mkdtemp(path.join(tmpdir(), 'skill-earlier-'))
  roots.push(root)
  const skills = path.join(root, 'home', '.claude', 'skills')
  await mkdir(skills, { recursive: true })
  return { source: await skillAt(path.join(root, 'installation', 'skills', TODAY), TODAY, 'this version'), skills, at: (name) => path.join(skills, name) }
}

/** Every file of a folder with its text. */
async function filesOf(dir: string): Promise<Record<string, string>> {
  const files = await listFiles(dir)
  return Object.fromEntries(await Promise.all(files.map(async (file) => [file, await readFile(path.join(dir, file), 'utf8')] as const)))
}

/** The line of a copy that is left, behind its first sentence. */
const STILL_TEACHES = 'It still teaches the earlier names: to keep only one skill, delete that folder yourself.'

afterEach(() => {
  vi.doUnmock('../src/name.mjs')
  vi.resetModules()
})

afterAll(async () => {
  for (const root of roots) await rm(root, { recursive: true, force: true })
})

describe('skill install where a copy of the skill lies under an earlier name', () => {
  it('a target whose last name is a name that the skill had before is the skill’s own folder: the skill goes beside it under the name that is written, never inside it; a target of the written name is that folder, and a newer name of the declaration is a path as any other', async () => {
    const { skillDestination } = await installerOf()
    const to = (target: string): string => skillDestination(target, '/home/ada', '/work').dir
    expect([EARLIER, OLDEST].map((name) => to(`/opt/agent/${name}`))).toEqual([`/opt/agent/${TODAY}`, `/opt/agent/${TODAY}`])
    expect(to(`/opt/agent/${TODAY}`)).toBe(`/opt/agent/${TODAY}`)
    expect(to('/opt/agent')).toBe(`/opt/agent/${TODAY}`)

    const waits = await installerOf(['skill'])
    const toWritten = (target: string): string => waits.skillDestination(target, '/home/ada', '/work').dir
    expect(toWritten(`/opt/agent/${TODAY}`)).toBe(`/opt/agent/${TODAY}/${EARLIER}`)
    expect(toWritten(`/opt/agent/${EARLIER}`)).toBe(`/opt/agent/${EARLIER}`)
    expect(toWritten(`/opt/agent/${OLDEST}`)).toBe(`/opt/agent/${EARLIER}`)
  })

  it('install without --force over a copy under an earlier name refuses with exit 4, names that folder and says what --force does: nothing is written, renamed or made', async () => {
    const { installSkill } = await installerOf()
    const { source, skills, at } = await scene()
    const copy = await skillAt(at(EARLIER), EARLIER, 'an earlier version')
    const before = await filesOf(skills)
    await expect(installSkill(source, at(TODAY), false, 'how to run this installation')).rejects.toMatchObject({
      exit: EXIT.refused,
      message: `The Superglass skill is already installed in ${copy}, under an earlier name. Nothing was written. Use --force to rename that folder to ${TODAY} and overwrite the skill's files in it with this version: nothing is deleted.`,
    })
    expect(await readdir(skills)).toEqual([EARLIER])
    expect(await filesOf(skills)).toEqual(before)
  })

  it('install --force renames the copy under an earlier name to the name that is written, writes over it and says the rename: one skill is left, a file that a person added is in it, and a page of the skill that was changed by hand is this version’s', async () => {
    const { installSkill, earlierSaid } = await installerOf()
    const { source, skills, at } = await scene()
    const copy = await skillAt(at(EARLIER), EARLIER, 'an earlier version, changed by hand')
    await writeFile(path.join(copy, 'my-notes.md'), 'mine')
    const installed = await installSkill(source, at(TODAY), true, 'how to run this installation')
    expect(installed).toEqual({ dir: at(TODAY), files: [...(await listFiles(source)), 'LOCAL.md'], replaced: true, renamed: copy })
    expect(earlierSaid(installed)).toBe(`Renamed ${copy} to ${TODAY}. Nothing in it was deleted.`)
    expect(await readdir(skills)).toEqual([TODAY])
    expect(await filesOf(at(TODAY))).toEqual({ ...(await filesOf(source)), 'LOCAL.md': 'how to run this installation', 'my-notes.md': 'mine' })
  })

  it('where the rename fails it writes the new folder, leaves the other as it was and says so', async () => {
    const { installSkill, earlierSaid } = await installerOf()
    const { source, at } = await scene()
    const copy = await skillAt(at(EARLIER), EARLIER, 'an earlier version')
    const before = await filesOf(copy)
    const held = async (): Promise<void> => {
      throw Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' })
    }
    const installed = await installSkill(source, at(TODAY), true, undefined, held)
    expect(installed).toEqual({ dir: at(TODAY), files: await listFiles(source), replaced: false, left: copy })
    expect(earlierSaid(installed)).toBe(`${copy} could not be renamed and is left as it is. ${STILL_TEACHES}`)
    expect(await filesOf(copy)).toEqual(before)
    expect(await filesOf(at(TODAY))).toEqual(await filesOf(source))
  })

  it('with both folders there it refuses without --force as it does over one, and with --force writes over the one of the written name, leaves the other as it was and says that it still teaches the earlier names', async () => {
    const { installSkill, earlierSaid } = await installerOf()
    const { source, at } = await scene()
    const copy = await skillAt(at(EARLIER), EARLIER, 'an earlier version')
    const here = await skillAt(at(TODAY), TODAY, 'this version, changed by hand')
    const before = await filesOf(copy)
    await expect(installSkill(source, here, false)).rejects.toMatchObject({
      exit: EXIT.refused,
      message: `The Superglass skill is already installed in ${here}. Nothing was written. Use --force to overwrite it with this version.`,
    })
    const asked: string[] = []
    const installed = await installSkill(source, here, true, undefined, async (from) => void asked.push(String(from)))
    expect(installed).toEqual({ dir: here, files: await listFiles(source), replaced: true, left: copy })
    expect(asked).toEqual([])
    expect(earlierSaid(installed)).toBe(`${copy} is left as it is. ${STILL_TEACHES}`)
    expect(await filesOf(copy)).toEqual(before)
    expect(await filesOf(here)).toEqual(await filesOf(source))
  })

  it('a second install --force changes the files alone: nothing is renamed, and nothing is said of an earlier copy', async () => {
    const { installSkill, earlierSaid } = await installerOf()
    const { source, skills, at } = await scene()
    await skillAt(at(EARLIER), EARLIER, 'an earlier version')
    await installSkill(source, at(TODAY), true)
    await writeFile(path.join(at(TODAY), 'reference.md'), 'changed by hand')
    const second = await installSkill(source, at(TODAY), true)
    expect(second).toEqual({ dir: at(TODAY), files: await listFiles(source), replaced: true })
    expect(earlierSaid(second)).toBeUndefined()
    expect(await readdir(skills)).toEqual([TODAY])
    expect(await filesOf(at(TODAY))).toEqual(await filesOf(source))
  })

  it('a link under an earlier name that leads to the source itself is refused as the installation’s own folder is, with --force and without: nothing is renamed and nothing is written through it; beside the skill it is neither renamed nor named as left', async () => {
    const { installSkill, earlierSaid } = await installerOf()
    const { source, skills, at } = await scene()
    const link = at(EARLIER)
    await symlink(source, link, 'dir')
    const before = await filesOf(source)
    for (const force of [false, true]) {
      await expect(installSkill(source, at(TODAY), force, 'how to run this installation')).rejects.toMatchObject({
        exit: EXIT.refused,
        message: `${link} is the skill folder of this Superglass installation itself: there is nothing to copy. Point --target somewhere else.`,
      })
    }
    expect(await readdir(skills)).toEqual([EARLIER])
    expect(await filesOf(source)).toEqual(before)

    await skillAt(at(TODAY), TODAY, 'this version, changed by hand')
    const installed = await installSkill(source, at(TODAY), true)
    expect(installed).toEqual({ dir: at(TODAY), files: await listFiles(source), replaced: true })
    expect(earlierSaid(installed)).toBeUndefined()
    expect((await lstat(link)).isSymbolicLink()).toBe(true)
    expect(await filesOf(source)).toEqual(before)
  })

  it('a link under an earlier name that leads to the destination itself is no copy of its own: with --force the skill is written over, and the link is neither renamed nor named as left', async () => {
    const { installSkill, earlierSaid } = await installerOf()
    const { source, at } = await scene()
    const here = await skillAt(at(TODAY), TODAY, 'this version, changed by hand')
    await symlink(here, at(EARLIER), 'dir')
    const installed = await installSkill(source, here, true)
    expect(installed).toEqual({ dir: here, files: await listFiles(source), replaced: true })
    expect(earlierSaid(installed)).toBeUndefined()
    expect((await lstat(at(EARLIER))).isSymbolicLink()).toBe(true)
    expect(await filesOf(here)).toEqual(await filesOf(source))
  })
})
