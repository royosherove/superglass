import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { NAME, NPM_PACKAGE } from '../src/name.mjs'
import { packageRoot, packageVersion, rootFrom } from './paths'

let folder: string

beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'cli-paths-'))
})

afterAll(async () => {
  await rm(folder, { recursive: true, force: true })
})

/** Lays a folder, with a package.json of this text where one is given, and answers the folder. */
async function laid(at: string, manifest?: string): Promise<string> {
  await mkdir(at, { recursive: true })
  if (manifest !== undefined) await writeFile(path.join(at, 'package.json'), manifest)
  return at
}

const named = (name: string): string => JSON.stringify({ name, version: '9.9.9' })

describe('the folder of the app, found from the folder of its code', () => {
  it('is the copy that npm installed, not the folder of a person that holds it and is named as the command', async () => {
    const person = await laid(path.join(folder, NAME.command), named(NAME.command))
    const app = await laid(path.join(person, 'node_modules', ...NPM_PACKAGE.split('/')), named(NPM_PACKAGE))
    expect(rootFrom(await laid(path.join(app, 'dist-server')))).toBe(app)
    expect(rootFrom(await laid(path.join(app, 'cli')))).toBe(app)
  })

  it('is the clone, begun in its cli folder and in its dist-server', async () => {
    const clone = await laid(path.join(folder, 'clone'), named(NAME.command))
    expect(rootFrom(await laid(path.join(clone, 'cli')))).toBe(clone)
    expect(rootFrom(await laid(path.join(clone, 'dist-server')))).toBe(clone)
  })

  it('is this checkout for the code that these rows run, and its version is that of its package.json', () => {
    expect(packageRoot()).toBe(path.resolve(fileURLToPath(new URL('..', import.meta.url))))
    expect(packageVersion()).toMatch(/^\d+\.\d+\.\d+/)
  })

  it('is one folder above the bundle where the bundle was copied somewhere by itself', async () => {
    const bundle = await laid(path.join(folder, 'one', 'two', 'three', 'four', 'alone', 'dist-server'))
    expect(rootFrom(bundle)).toBe(path.dirname(bundle))
  })

  it('passes over a package.json that cannot be read, that is no object, or that is named otherwise', async () => {
    const app = await laid(path.join(folder, 'passed', 'app'), named(NAME.command))
    const broken = await laid(path.join(app, 'broken'), '{')
    const empty = await laid(path.join(broken, 'empty'), 'null')
    const other = await laid(path.join(empty, 'other'), named('other'))
    expect(rootFrom(other)).toBe(app)
  })

  it('tries the folder of the code and the four above it, and none further', async () => {
    const app = await laid(path.join(folder, 'far', 'app'), named(NAME.command))
    const fourUnder = await laid(path.join(app, 'one', 'two', 'three', 'four'))
    const fiveUnder = await laid(path.join(fourUnder, 'five'))
    expect(rootFrom(fourUnder)).toBe(app)
    expect(rootFrom(fiveUnder)).toBe(fourUnder)
  })
})
