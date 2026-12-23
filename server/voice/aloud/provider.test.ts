import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { importsOf } from '../../../src/testing/imports'
import { FAULTS, isFault } from './provider'

const here = path.dirname(new URL(import.meta.url).pathname)

/** The files under a folder of the server that are part of the app: no test, and nothing under a folder `testing`. */
const filesOfTheApp = async (folder: string) =>
  (await readdir(folder, { recursive: true })).filter((file) => /\.(ts|mjs)$/.test(file) && !/\.test\.ts$/.test(file) && !/(^|\/)testing\//.test(file)).map((file) => path.join(folder, file))

describe('the faults of a speech service', () => {
  it('are six, each one sentence of 60 letters at the most with a status of its own kind', () => {
    expect(Object.keys(FAULTS)).toEqual(['not-signed-in', 'no-such-voice', 'busy', 'too-long', 'no-answer', 'failed'])
    for (const [fault, { status, error }] of Object.entries(FAULTS)) {
      expect(error.length, fault).toBeLessThanOrEqual(60)
      expect(error, fault).toMatch(/^[A-Z][^.]*\.( Try again in a moment\.)?$/)
      expect(status, fault).toBeGreaterThanOrEqual(400)
      expect(isFault(fault)).toBe(true)
    }
    expect(new Set(Object.values(FAULTS).map(({ error }) => error)).size).toBe(6)
    expect([isFault(true), isFault({ voices: [] })]).toEqual([false, false])
  })

  it('are those six words alone: no other text, and no name that every object has', () => {
    for (const word of ['x', '', 'Failed', 'failed ', 'toString', 'constructor', '__proto__', 'hasOwnProperty']) expect(isFault(word), word).toBe(false)
    expect([isFault(null), isFault(7), isFault(['failed'])]).toEqual([false, false, false])
  })
})

describe('the files that a speech service is written in', () => {
  it('call fetch in the file of ask alone, and read no environment, no disk and write no log', async () => {
    const files = await filesOfTheApp(here)
    expect(files.length).toBeGreaterThanOrEqual(2)
    const callFetch: string[] = []
    for (const file of files) {
      const text = await readFile(file, 'utf8')
      if (/\bfetch\b/.test(text)) callFetch.push(path.basename(file))
      expect(text, file).not.toMatch(/process\.env|node:fs|from 'fs|console\./)
    }
    expect(callFetch).toEqual(['ask.ts'])
  })

  it('read the body of an answer whole in the file of ask alone, and so does the service of the tests', async () => {
    const whole = /\.(json|text|arrayBuffer|blob|bytes|formData)\(/
    expect(['await answer.json()', 'answer.text()', 'answer.bytes()'].every((line) => whole.test(line))).toBe(true)
    const files = [...(await filesOfTheApp(here)), path.join(here, '../testing/standInService.ts')]
    const readWhole: string[] = []
    for (const file of files) if (whole.test(await readFile(file, 'utf8'))) readWhole.push(path.basename(file))
    expect(readWhole).toEqual([])
    expect(await readFile(path.join(here, 'ask.ts'), 'utf8')).toMatch(/export async function jsonWithin\(/)
  })

  it('and every other file of speech on the server import no stand-in', async () => {
    const files = await filesOfTheApp(path.dirname(here))
    expect(files.length).toBeGreaterThanOrEqual(6)
    expect(files.filter((file) => importsOf(file).some((line) => /(^|\/)testing(\/|$)/.test(line.from)))).toEqual([])
  })
})
