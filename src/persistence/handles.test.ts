import { describe, expect, it, vi } from 'vitest'
import { dropHandle, handleOf, keepHandle, readAgain } from './handles'

/** A handle of the test's own: a file that can be read, with the browser's question answered as told. */
function handle(answers: { query?: PermissionState; request?: PermissionState; gone?: boolean } = {}) {
  const file = new File(['{}'], 'Alpha.superglass.json')
  const asked = { query: vi.fn(async () => answers.query ?? 'granted'), request: vi.fn(async () => answers.request ?? 'granted') }
  const made = {
    kind: 'file',
    name: file.name,
    getFile: async () => {
      if (answers.gone) throw new DOMException('The file is gone.', 'NotFoundError')
      return file
    },
    queryPermission: asked.query,
    requestPermission: asked.request,
  }
  return { handle: made as unknown as FileSystemFileHandle, file, asked }
}

describe('reading a diagram’s file again', () => {
  it('reads the file without a question when the browser already allows it', async () => {
    const { handle: allowed, file, asked } = handle()
    expect(await readAgain(allowed)).toBe(file)
    expect(asked.request).not.toHaveBeenCalled()
  })

  it('lets the browser ask once, and reads the file when the person says yes', async () => {
    const { handle: asks, file, asked } = handle({ query: 'prompt', request: 'granted' })
    expect(await readAgain(asks)).toBe(file)
    expect(asked.request).toHaveBeenCalledTimes(1)
  })

  it('answers null when the person says no, and says of a file that is no longer there that it is gone', async () => {
    expect(await readAgain(handle({ query: 'prompt', request: 'denied' }).handle)).toBeNull()
    expect(await readAgain(handle({ gone: true }).handle)).toBe('gone')
  })

  it('reads a handle of a browser that has no such question', async () => {
    const file = new File(['{}'], 'Alpha.superglass.json')
    expect(await readAgain({ kind: 'file', name: file.name, getFile: async () => file } as unknown as FileSystemFileHandle)).toBe(file)
  })
})

describe('where there is no database for handles', () => {
  it('keeps none, answers none and does not throw', async () => {
    expect(typeof indexedDB).toBe('undefined')
    expect(await keepHandle('d_a', handle().handle)).toBe(false)
    expect(await handleOf('d_a')).toBeNull()
    await expect(dropHandle('d_a')).resolves.toBeUndefined()
  })
})
