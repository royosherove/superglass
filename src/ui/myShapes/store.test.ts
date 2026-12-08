// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { blocked } from '../../store/doorTestkit'
import type { OwnShape } from './bodies'
import { removeKept } from './store'

/* The browser's side of "Kept" of My shapes (store.ts): what it says where the list cannot be written. */

const said = vi.hoisted(() => ({ toast: vi.fn() }))
vi.mock('../../commands/context', async (original) => ({ ...(await original<typeof import('../../commands/context')>()), toast: said.toast }))

const NO_ROOM = 'This browser has no room left to keep my shapes: they are kept until this page is closed.'

/** Writes the list anew: taking a shape out does, whether or not the list held it. */
const writeTheList = (): void => void removeKept({ name: 'A shape of mine' } as OwnShape)

afterEach(() => {
  vi.unstubAllGlobals()
  said.toast.mockClear()
})

describe('my shapes, where the browser cannot write the list', () => {
  it('says that there is no room where a write is refused', () => {
    const full = (): never => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    }
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: full, removeItem: () => undefined })
    writeTheList()
    expect(said.toast.mock.calls).toEqual([[NO_ROOM, 'error']])
  })

  it('says nothing where the browser keeps nothing for the page', () => {
    blocked('localStorage')
    writeTheList()
    expect(said.toast).not.toHaveBeenCalled()
  })
})
