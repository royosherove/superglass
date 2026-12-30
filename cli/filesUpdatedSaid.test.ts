import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { startServer } from '../server'
import { arch3d } from './host/testing'

/** What `status` says of a server whose files on the disk were updated while it runs. */

let root: string
beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-updated-'))
})
afterAll(() => rm(root, { recursive: true, force: true }))

it('status names a version of another shape in letters alone, on its one line and short', async () => {
  const dir = path.join(root, 'marks')
  await mkdir(dir)
  const [line, escape, turn] = [10, 27, 0x202e].map((mark) => String.fromCodePoint(mark))
  let onDisk = `1.0.0${line}  Stop it with: another`
  const server = await startServer({ dir, port: 0, agents: false, watch: false, filesVersion: () => onDisk })
  try {
    onDisk = `2.0.0${escape}[2J${turn}${'9'.repeat(5000)}`
    const said = (await arch3d(root, ['status', '--server', server.url])).out
    expect([escape, turn].filter((mark) => said.includes(mark))).toEqual([])
    expect(said.split(line).filter((row) => row.trim().startsWith('Stop it with:'))).toHaveLength(1)
    expect(said).toContain('were updated to 2.0.0')
    expect(said.length).toBeLessThan(1500)
  } finally {
    await server.close()
  }
})

it('status says the version that the server started as, and both versions with what to do once its files are of another one', async () => {
  const dir = path.join(root, 'diagrams')
  await mkdir(dir)
  let onDisk = '1.0.0'
  const server = await startServer({ dir, port: 0, agents: false, watch: false, filesVersion: () => onDisk })
  try {
    const status = async (more: string[] = []): Promise<string> => (await arch3d(root, ['status', '--server', server.url, ...more])).out
    expect(await status()).not.toContain('The files of this app')
    expect(JSON.parse(await status(['--json']))).toMatchObject({ version: '1.0.0' })
    onDisk = '2.0.0'
    expect(await status()).toContain('The files of this app were updated to 2.0.0, and this server still runs 1.0.0: stop it and start it again.')
    expect(JSON.parse(await status(['--json']))).toMatchObject({ version: '1.0.0', filesVersion: '2.0.0' })
  } finally {
    await server.close()
  }
})
