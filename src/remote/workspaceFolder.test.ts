import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { healthNameWritten } from '../api/wire.mjs'

const answered = (status: number, body: unknown): Response => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response

let fetched: ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>
let workspaceFolder: () => Promise<string | null>
let workspaceFolderNow: () => string | null

beforeEach(async () => {
  fetched = vi.fn()
  vi.stubGlobal('fetch', fetched)
  // Each case begins as a page does: nothing is known yet.
  vi.resetModules()
  ;({ workspaceFolder, workspaceFolderNow } = await import('./workspaceFolder'))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the folder of the workspace behind the page', () => {
  it('is what the server’s health says, asked for once in the life of the page', async () => {
    fetched.mockResolvedValue(answered(200, { ok: true, name: 'arch3d', workspace: '/home/me/diagrams' }))
    expect(await workspaceFolder()).toBe('/home/me/diagrams')
    expect(await workspaceFolder()).toBe('/home/me/diagrams')
    expect(fetched.mock.calls.map(([url]) => url)).toEqual(['/api/health'])
  })

  it('is said at once and with no request from then on, and is not known before the server named it', async () => {
    fetched.mockResolvedValue(answered(200, { ok: true, name: healthNameWritten(), workspace: '/home/me/diagrams' }))
    expect([workspaceFolderNow(), fetched.mock.calls.length]).toEqual([null, 0])
    await workspaceFolder()
    expect([workspaceFolderNow(), workspaceFolderNow(), fetched.mock.calls.length]).toEqual(['/home/me/diagrams', '/home/me/diagrams', 1])
  })

  it.each<[string, () => Promise<Response>]>([
    ['no server answers', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['whatever answers knows no such route', async () => answered(404, 'Not found')],
    ['the answer names no folder', async () => answered(200, { ok: true, name: 'arch3d' })],
    ['the folder is no text', async () => answered(200, { workspace: { dir: '/home/me' } })],
    ['the answer is no JSON', async () => ({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError('Unexpected token <')) }) as unknown as Response],
  ])('is not known where %s, and is asked for again the next time', async (_what, answer) => {
    fetched.mockImplementationOnce(answer)
    expect(await workspaceFolder()).toBeNull()
    fetched.mockResolvedValue(answered(200, { ok: true, name: 'arch3d', workspace: '/home/me/diagrams' }))
    expect(await workspaceFolder()).toBe('/home/me/diagrams')
    expect(fetched).toHaveBeenCalledTimes(2)
  })
})
