import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { WRITES } from '../../../scripts/aws-icons.mjs'
import { officialConceptIds, officialSetOf, officialText } from './loader'
import type { OfficialIndex } from './loader'
import { RESOURCES } from './resources'
import { REST } from './rest'

/**
 * Where the official pictures lie: in the folder of their maker's pack, builtin/aws/official, with their index and
 * their notice. This folder keeps the code that hands them out. Each set is held as its module answers it, against
 * the files on the disk.
 */

const HERE = fileURLToPath(new URL('.', import.meta.url))
const PLACE = fileURLToPath(new URL('../../../builtin/aws/official/', import.meta.url))
const index = JSON.parse(readFileSync(`${PLACE}index.json`, 'utf8')) as OfficialIndex
const onDisk = (set: string, id: string): string => readFileSync(`${PLACE}${set}/${id}.svg`, 'utf8')
/** The folders that the globs of a module of this folder read, in their order: each pattern without the name of its file. */
const globbedBy = (module: string): string[] => [...readFileSync(`${HERE}${module}`, 'utf8').matchAll(/import\.meta\.glob\('([^']+)'/g)].map(([, pattern]) => dirname(resolve(HERE, pattern)))

describe('the place of the official pictures', () => {
  it('is the pack folder of AWS under five names, and this folder holds modules and their rows alone', () => {
    const here = readdirSync(HERE, { withFileTypes: true })
    expect(here.filter((entry) => !entry.isFile() || !/\.tsx?$/.test(entry.name)).map((entry) => entry.name)).toEqual([])
    expect(readdirSync(PLACE).sort()).toEqual(['NOTICE.md', 'first', 'index.json', 'resources', 'rest'])
  })

  it('is read by the loader for its index: the 303 pictures with the 51 concepts that carry one, and the 417 resource icons', () => {
    expect(officialConceptIds()).toEqual([...Object.keys(index.pictures), ...Object.keys(index.carries)].sort())
    expect(officialConceptIds().filter((id) => Object.hasOwn(index.pictures, id))).toHaveLength(303)
    expect(Object.keys(index.resources.pictures).filter((id) => officialSetOf(id) === 'resources')).toHaveLength(417)
  })

  it('is read by each set: 76 pictures of the first paint, 227 of the rest and 417 resource icons, each one of the index and each text its file', () => {
    const first = Object.keys(index.pictures).filter((id) => officialSetOf(id) === undefined)
    expect(first).toHaveLength(76)
    for (const id of first) expect(officialText(id), id).toBe(onDisk('first', id))

    expect(Object.keys(REST)).toHaveLength(227)
    for (const [id, text] of Object.entries(REST)) {
      expect(officialSetOf(id), id).toBe('rest')
      expect(text, id).toBe(onDisk('rest', id))
    }

    expect(Object.keys(RESOURCES)).toHaveLength(417)
    for (const [id, text] of Object.entries(RESOURCES)) {
      expect(officialSetOf(id), id).toBe('resources')
      expect(text, id).toBe(onDisk('resources', id))
    }
  })

  it('is where the converter writes: the folder that the globs of the three modules read, with its three sets as folders', () => {
    expect(globbedBy('loader.ts')).toEqual([WRITES.folder, join(WRITES.folder, 'first')])
    expect(globbedBy('rest.ts')).toEqual([join(WRITES.folder, 'rest')])
    expect(globbedBy('resources.ts')).toEqual([join(WRITES.folder, 'resources')])
    expect(WRITES.sets).toEqual(['first', 'rest', 'resources'])
    for (const set of WRITES.sets) expect(statSync(join(WRITES.folder, set), { throwIfNoEntry: false })?.isDirectory(), set).toBe(true)
  })
})
