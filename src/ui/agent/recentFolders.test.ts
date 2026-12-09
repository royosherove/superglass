import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { forgetRecentFolder, MOST_RECENT_FOLDERS, offeredFolders, RECENT_FOLDERS_KEY, recentFolders, rememberFolder, withoutRecent, withRecent } from './recentFolders'
import type { RecentFolders } from './recentFolders'

/**
 * The folders chosen before, as the browser remembers them for the list under the folder's field: the newest
 * first, each once, eight at the most, read and written under one key through the one door to the browser's
 * memory, with a storage of this file's own in the browser's place.
 */

let storage: ReturnType<typeof memoryStorage>

beforeEach(() => {
  storage = memoryStorage()
  vi.stubGlobal('localStorage', storage)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the list of recent folders', () => {
  it('has the folder chosen last at its head, and each folder once, as it was written', () => {
    const list = ['~/code/shop', ' /Volumes/work/flow ', '~/code/shop'].reduce<RecentFolders>(withRecent, [])
    expect(list).toEqual(['~/code/shop', '/Volumes/work/flow'])
  })

  it('holds eight at the most: the ninth pushes the oldest out', () => {
    expect(MOST_RECENT_FOLDERS).toBe(8)
    const nine = Array.from({ length: 9 }, (_, at) => `/work/${at + 1}`).reduce<RecentFolders>(withRecent, [])
    expect(nine).toEqual(['/work/9', '/work/8', '/work/7', '/work/6', '/work/5', '/work/4', '/work/3', '/work/2'])
  })

  it('is the same list after a text that is no folder, the folder at its head again, or taking off one that is not on it', () => {
    const list = withRecent([], '~/code/shop')
    expect(withRecent(list, '   ')).toBe(list)
    expect(withRecent(list, '~/code/shop')).toBe(list)
    expect(withoutRecent(list, '/not/on/it')).toBe(list)
    expect(withoutRecent(list, '~/code/shop')).toEqual([])
  })
})

describe('the recent folders a browser remembers', () => {
  it('are kept under superglass.agent.recentFolders as one list of texts, and nothing is kept with none left', () => {
    expect(RECENT_FOLDERS_KEY).toBe('superglass.agent.recentFolders')
    expect(recentFolders()).toEqual([])
    rememberFolder('~/code/shop')
    rememberFolder('/Volumes/work/flow')
    expect(storage.items.get(RECENT_FOLDERS_KEY)).toBe('["/Volumes/work/flow","~/code/shop"]')
    expect(recentFolders()).toEqual(['/Volumes/work/flow', '~/code/shop'])
    forgetRecentFolder('/Volumes/work/flow')
    expect(recentFolders()).toEqual(['~/code/shop'])
    forgetRecentFolder('~/code/shop')
    expect(storage.items.has(RECENT_FOLDERS_KEY)).toBe(false)
  })

  it('what is kept under the key that is no list of folders is read as none, entry by entry', () => {
    for (const kept of ['not json', '{"a":"~/x"}', '7', 'null']) {
      storage.items.set(RECENT_FOLDERS_KEY, kept)
      expect(recentFolders(), kept).toEqual([])
    }
    storage.items.set(RECENT_FOLDERS_KEY, JSON.stringify(['~/a', 7, '', '~/a', null, ' ~/b ', ...Array.from({ length: 9 }, (_, at) => `/more/${at}`)]))
    expect(recentFolders()).toEqual(['~/a', '~/b', '/more/0', '/more/1', '/more/2', '/more/3', '/more/4', '/more/5'])
  })

  it('a folder that is the newest already writes nothing', () => {
    rememberFolder('~/code/shop')
    const write = vi.spyOn(storage, 'setItem')
    rememberFolder(' ~/code/shop ')
    forgetRecentFolder('/not/on/it')
    expect(write).not.toHaveBeenCalled()
  })
})

describe('the rows the list offers under the field', () => {
  const recent = ['~/code/shop', '/Volumes/work/flow', '~/code/Shop-api']

  it('are the remembered folders but the one that is set, while the field is empty or shows that one', () => {
    expect(offeredFolders(recent, null, '')).toEqual(recent)
    expect(offeredFolders(recent, '~/code/shop', '~/code/shop')).toEqual(['/Volumes/work/flow', '~/code/Shop-api'])
  })

  it('are narrowed to those that hold what is written, whatever its capitals, without the one that is written whole', () => {
    expect(offeredFolders(recent, null, 'SHOP')).toEqual(['~/code/shop', '~/code/Shop-api'])
    expect(offeredFolders(recent, '/Volumes/work/flow', ' ~/code/shop ')).toEqual(['~/code/Shop-api'])
    expect(offeredFolders(recent, null, '/nowhere')).toEqual([])
  })
})
