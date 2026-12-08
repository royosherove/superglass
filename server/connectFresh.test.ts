import { mkdtemp, rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { listFiles } from '../cli/skillFiles'
import { connectRoutes } from './connect'
import type { ConnectHost } from './connect'
import { Workspace } from './workspace'

/**
 * How often `GET /api/connect` reads the installation from the disk: the page asks every four seconds, and
 * only the dialog's opening and "Check again" (`?fresh=1`) may read it again. The reading of the skill's folder
 * is counted; a file of its own, since the count stands in for that reading in the whole file.
 */

vi.mock('../cli/skillFiles', async (importOriginal) => {
  const original = await importOriginal<typeof import('../cli/skillFiles')>()
  return { ...original, listFiles: vi.fn(original.listFiles) }
})

let root: string
let host: ConnectHost

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-connect-fresh-'))
  host = { address: 'http://127.0.0.1:1', host: '127.0.0.1', workspace: new Workspace(path.join(root, 'diagrams')), followers: new Map(), tabsOn: () => 0, send: () => {} }
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

const ask = (route: string, query = ''): Promise<void> => connectRoutes({ method: 'GET', headers: {} } as IncomingMessage, {} as ServerResponse, [route], new URLSearchParams(query), host)

describe('what the routes read from the disk', () => {
  it('read the installation once, however often they are asked, and afresh only for ?fresh=1', async () => {
    await ask('connect')
    await ask('connect')
    await ask('skill')
    expect(vi.mocked(listFiles)).toHaveBeenCalledTimes(1)
    await ask('connect', 'fresh=1')
    expect(vi.mocked(listFiles)).toHaveBeenCalledTimes(2)
    await ask('connect')
    expect(vi.mocked(listFiles)).toHaveBeenCalledTimes(2)
    await ask('skill', 'fresh=1')
    expect(vi.mocked(listFiles)).toHaveBeenCalledTimes(3)
  })
})
