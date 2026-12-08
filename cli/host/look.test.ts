import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TECH } from '../../src/name.mjs'
import { diagramsIn } from './look'

/** The endings of a drawing's file, today's first: they are the declaration's. */
const [TODAYS, EARLIER] = TECH.drawing.read

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-look-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('counting the diagrams of a folder', () => {
  it('counts the files a workspace would list: a diagram’s file under either ending, and none that begins with a dot', async () => {
    const dir = path.join(root, 'diagrams')
    await mkdir(path.join(dir, '.history'), { recursive: true })
    for (const file of [`checkout${EARLIER}`, `factory${TODAYS}`, `.checkout.1a2b.tmp${EARLIER}`, `.factory.1a2b.tmp${TODAYS}`, 'notes.json', 'agent.json']) await writeFile(path.join(dir, file), '{}')
    expect(diagramsIn(dir)).toBe(2)
  })

  it('counts an id that lies under both endings once', async () => {
    const dir = path.join(root, 'twice')
    await mkdir(dir)
    for (const file of [`checkout${EARLIER}`, `checkout${TODAYS}`, `factory${TODAYS}`]) await writeFile(path.join(dir, file), '{}')
    expect(diagramsIn(dir)).toBe(2)
  })

  it('finds none in a folder that is not there, and makes no folder', async () => {
    const missing = path.join(root, 'nowhere', 'diagrams')
    expect(diagramsIn(missing)).toBe(0)
    await expect(mkdir(path.join(root, 'nowhere'))).resolves.toBeUndefined()
  })
})
