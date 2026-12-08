import { afterEach, describe, expect, it, vi } from 'vitest'

const listens = vi.fn()
const says = vi.fn()

/** Runs the worker's own file in this realm, with a seal that closes its roads or cannot. */
async function started(closes: boolean): Promise<void> {
  vi.resetModules()
  vi.stubGlobal('addEventListener', listens)
  vi.stubGlobal('postMessage', says)
  vi.doMock('./seal', () => ({
    closeTheRoads: () => {
      if (!closes) throw new Error('fetch is still a road out of the worker')
    },
  }))
  await import('./reader.worker')
}

afterEach(() => {
  vi.doUnmock('./seal')
  vi.unstubAllGlobals()
  listens.mockReset()
  says.mockReset()
})

describe('the worker that reads model files', () => {
  it('listens once its roads are closed, and says nothing', async () => {
    await started(true)
    expect(listens).toHaveBeenCalledWith('message', expect.any(Function))
    expect(says).not.toHaveBeenCalled()
  })

  it('does not listen where a road could not be closed: it says so, once, and reads nothing', async () => {
    await started(false)
    expect(listens).not.toHaveBeenCalled()
    expect(says.mock.calls).toEqual([['not-sealed']])
  })
})
