import { mkdirSync, readdirSync, readFileSync, realpathSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { takeLock } from './updateLock'
import { LEFT_AFTER_MS, leftStagesAway, newStage } from './updateStage'

/** The lock of the updates and what a cut-off update leaves, in a folder of the row's own. The time is handed in. */

let folder: string
let [updates, row] = ['', 0]
beforeAll(async () => {
  folder = realpathSync(await mkdtemp(path.join(tmpdir(), 'update-lock-')))
})
beforeEach(() => {
  updates = path.join(folder, String((row += 1)))
  mkdirSync(updates)
})
afterAll(() => rm(folder, { recursive: true, force: true }))

describe('the lock of the updates', () => {
  it('is one file that this person alone reads, taken once, and free again after its release', async () => {
    const lock = await takeLock(updates)
    expect(readdirSync(updates)).toEqual(['lock'])
    expect(statSync(path.join(updates, 'lock')).mode & 0o777).toBe(0o600)
    expect(await lock.stands()).toBe(true)
    await expect(takeLock(updates)).rejects.toThrow(/^Another update is at work since/)
    await lock.release()
    expect(readdirSync(updates)).toEqual([])
    await (await takeLock(updates)).release()
  })

  it('goes to one alone of many that ask at once, an old lock too', async () => {
    const winners = async (now: () => number): Promise<number> => {
      const asked = await Promise.allSettled(Array.from({ length: 12 }, () => takeLock(updates, now)))
      return asked.filter(({ status }) => status === 'fulfilled').length
    }
    expect(await winners(Date.now)).toBe(1)
    // One round hardly ever shows two that take it: a lock taken away while another update had just made it.
    for (let round = 0; round < 20; round++) {
      utimesSync(path.join(updates, 'lock'), 1, 1)
      expect(await winners(Date.now)).toBe(1)
      expect(readdirSync(updates)).toEqual(['lock'])
    }
  })

  it('goes to the second that asks where one that took an old lock away was cut off', async () => {
    for (const name of ['lock', 'lock.old']) {
      writeFileSync(path.join(updates, name), '')
      utimesSync(path.join(updates, name), 1, 1)
    }
    await takeLock(updates).catch(() => undefined)
    if (!readdirSync(updates).includes('lock.old')) await takeLock(updates).catch(() => undefined)
    expect(readFileSync(path.join(updates, 'lock'), 'utf8')).toContain('"pid"')
    expect(readdirSync(updates)).toEqual(['lock'])
  })

  it('that another took is not taken away by its first holder', async () => {
    const lock = await takeLock(updates)
    writeFileSync(path.join(updates, 'lock'), 'of another')
    expect(await lock.stands()).toBe(false)
    await lock.release()
    expect(readFileSync(path.join(updates, 'lock'), 'utf8')).toBe('of another')
  })

  it('is not made where a folder has its name', async () => {
    mkdirSync(path.join(updates, 'lock'))
    await expect(takeLock(updates)).rejects.toThrow('is no plain file')
  })
})

describe('the stages that were left', () => {
  it('go by their age, and nothing else in the folder does', async () => {
    const { dir } = await newStage(updates)
    mkdirSync(path.join(updates, 'mine'))
    writeFileSync(path.join(updates, 'stage-file'), '')
    const at = statSync(dir).mtimeMs
    await leftStagesAway(updates, at + LEFT_AFTER_MS)
    expect(readdirSync(updates)).toHaveLength(3)
    await leftStagesAway(updates, at + LEFT_AFTER_MS * 2)
    expect(readdirSync(updates).sort()).toEqual(['mine', 'stage-file'])
  })
})
