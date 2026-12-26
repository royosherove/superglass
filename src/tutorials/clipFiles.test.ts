import { existsSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { fileOf, importsOf, sourcesOf } from '../testing/imports'
import { clipAddress, hasClips } from './clipFiles'
import { capsOf, CLIP_THEMES, clipFile, clipsOf } from './clips'
import type { ListedClip } from './clips'
import { doors, listedDoors } from './doors'
import { wholeHandle } from './handle'
import type { Tutorial } from './types'

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('../commands/defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

/*
 * The clips on the disk held against the lessons and the real registry: A TUTORIAL HAS ALL ITS CLIPS OR NONE. A
 * tutorial that has a folder has every task's file at its digest of now, in each theme, and no other file; so a
 * lesson, a key, a title or an example that changed turns this red, and the failure says the command that makes
 * the clips anew. With what the clips may weigh, and that nothing of them is in the first download.
 */

const CLIPS = fileURLToPath(new URL('./clips', import.meta.url))
const KB = 1024

/** The files of a tutorial's folder as they are named from the folder of the clips; none where it has no folder. */
function onDisk(tutorial: string): string[] {
  const folder = `${CLIPS}/${tutorial}`
  return existsSync(folder) ? readdirSync(folder).map((name) => `${tutorial}/${name}`).sort() : []
}

const lessons = new Map<string, Tutorial>()
/** The tutorials that were filmed: each with the clips its tasks name now. */
const filmed = new Map<string, ListedClip[]>()

beforeAll(async () => {
  await registerEveryCommand()
  for (const door of doors()) if (door.load) lessons.set(door.id, await door.load())
  for (const [id, lesson] of lessons) if (onDisk(id).length > 0) filmed.set(id, clipsOf(lesson))
}, 240_000)

describe('the clips of the tutorials', () => {
  it('are, for a tutorial that was filmed, every task’s clip at its digest of now in each theme, and no other file', () => {
    for (const [id, clips] of filmed) {
      const due = clips.flatMap((clip) => CLIP_THEMES.map((theme) => clip.files[theme])).sort()
      const cure = `${id}: its clips no longer show what its tasks ask (a key, a title, the practice drawing or a task’s keys changed). Make them anew: node scripts/record-tutorial-clips.mjs --only ${id}`
      expect(onDisk(id), cure).toEqual(due)
    }
  })

  it('have no folder that is no tutorial’s', () => {
    const folders = existsSync(CLIPS) ? readdirSync(CLIPS) : []
    for (const folder of folders) expect(lessons.has(folder), `src/tutorials/clips/${folder} is no tutorial’s`).toBe(true)
  })

  it('weigh 60 KB a clip at the most, 2 MB in one theme and 4 MB in all', () => {
    const weight = (file: string): number => statSync(`${CLIPS}/${file}`).size
    const files = [...filmed.keys()].flatMap(onDisk)
    for (const file of files) expect(weight(file), file).toBeLessThanOrEqual(60 * KB)
    for (const theme of CLIP_THEMES) {
      const ofTheme = files.filter((file) => file.includes(`.${theme}.`))
      expect(ofTheme.reduce((sum, file) => sum + weight(file), 0), theme).toBeLessThanOrEqual(2 * KB * KB)
    }
    expect(files.reduce((sum, file) => sum + weight(file), 0)).toBeLessThanOrEqual(4 * KB * KB)
  })
})

describe('the page’s handle, which the recorder reads', () => {
  it('answers the clips of every listed tutorial in the order of the list, as this test makes them: one a task, of Basic too, with a file in each theme', async () => {
    const handle = await wholeHandle()
    const listed = listedDoors().map((door) => lessons.get(door.id)!)
    const due = listed.flatMap((lesson) => clipsOf(lesson))
    expect(handle.clips()).toEqual(due)
    expect(due.length).toBeGreaterThan(0)
    for (const lesson of listed) {
      const clips = handle.clips().filter((clip) => clip.tutorial === lesson.id)
      expect(clips.map((clip) => clip.task), lesson.id).toEqual(lesson.tasks.map((task) => task.id))
      for (const clip of clips) for (const theme of CLIP_THEMES) expect(clip.files[theme], lesson.id).toBe(clipFile(lesson.id, clip.task, theme, clip.digest))
    }
    expect(listed.some((lesson) => lesson.app === 'basic')).toBe(true)
  })

  it('names, for a tutorial that was filmed, exactly the files on the disk', async () => {
    const handle = await wholeHandle()
    for (const id of filmed.keys()) {
      const named = handle.clips().filter((clip) => clip.tutorial === id).flatMap((clip) => CLIP_THEMES.map((theme) => clip.files[theme]))
      expect(named.toSorted(), id).toEqual(onDisk(id))
    }
  })

  it('names a key cap by the one function the digest reads', async () => {
    expect((await wholeHandle()).caps).toBe(capsOf)
  })
})

describe('the record of the clips', () => {
  it('answers every clip on the disk by an address of its own, and nothing for a clip that is not there', () => {
    const addresses = new Set<string>()
    for (const [id, clips] of filmed) {
      for (const clip of clips) {
        for (const theme of CLIP_THEMES) {
          const address = clipAddress(id, clip.task, clip.digest, theme)
          expect(address, clip.files[theme]).toMatch(/\.webm/)
          addresses.add(address ?? '')
        }
      }
      expect(clipAddress(id, clips[0].task, 'another', 'dark')).toBeNull()
    }
    expect(addresses.size).toBe([...filmed.values()].flat().length * CLIP_THEMES.length)
  })

  it('says a tutorial has clips exactly when it has a folder', () => {
    for (const id of lessons.keys()) expect(hasClips(id), id).toBe(filmed.has(id))
  })

  it('is read by the card’s clip alone, so the first download holds no clip and no address of one', () => {
    const readers = sourcesOf('src').filter((file) => importsOf(file).some((line) => fileOf(line.from, file) === 'src/tutorials/clipFiles.ts'))
    expect(readers).toEqual(['src/ui/tutorials/Clip.tsx'])
  })
})
