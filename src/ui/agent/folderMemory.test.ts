import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { changeFolders, changeHeld, FOLDER_KEY, folderText, forgetFolder, keepFolders, noteIsAway, onFolderForgotten, readFolders, sameFolders, withFolder, withNoteAway } from './folderMemory'

/**
 * The folder the agent works in, as the browser remembers it for each diagram: read, written and removed under
 * one key through the one door to the browser's memory, with a storage of this file's own in the browser's place.
 */

let storage: ReturnType<typeof memoryStorage>

beforeEach(() => {
  storage = memoryStorage()
  vi.stubGlobal('localStorage', storage)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the folder a browser remembers for a diagram', () => {
  it('is kept under superglass.agent.folder as one object, from the diagram to its folder as written', () => {
    expect(FOLDER_KEY).toBe('superglass.agent.folder')
    expect(readFolders()).toEqual({})
    keepFolders(withFolder({}, 'checkout', '~/code/shop'))
    expect(storage.items.get(FOLDER_KEY)).toBe('{"checkout":{"folder":"~/code/shop"}}')
    expect(readFolders()).toEqual({ checkout: { folder: '~/code/shop' } })
    keepFolders(withNoteAway(withFolder(readFolders(), 'flow', '/Volumes/work/flow'), 'flow', null))
    expect(JSON.parse(storage.items.get(FOLDER_KEY) ?? '')).toEqual({ checkout: { folder: '~/code/shop' }, flow: { folder: '/Volumes/work/flow', noted: true } })
  })

  it('an emptied field takes the diagram out, and with none left nothing is kept', () => {
    keepFolders({ checkout: { folder: '~/code/shop' }, flow: { folder: '/x' } })
    keepFolders(withFolder(readFolders(), 'checkout', '   '))
    expect(readFolders()).toEqual({ flow: { folder: '/x' } })
    keepFolders(withFolder(readFolders(), 'flow', ''))
    expect(storage.items.has(FOLDER_KEY)).toBe(false)
    expect(readFolders()).toEqual({})
  })

  it('the same text again changes nothing; another text is a folder whose note was not put away', () => {
    const folders = { checkout: { folder: '~/code/shop', noted: true as const } }
    expect(withFolder(folders, 'checkout', '~/code/shop')).toBe(folders)
    expect(withFolder(folders, 'checkout', '  ~/code/shop \n')).toBe(folders)
    expect(withFolder(folders, 'checkout', '~/code/other')).toEqual({ checkout: { folder: '~/code/other' } })
    expect(withFolder({}, 'checkout', '')).toEqual({})
    // The note is put away for the folder that is set, once.
    const noted = withNoteAway({ checkout: { folder: '/a' } }, 'checkout', null)
    expect(noted).toEqual({ checkout: { folder: '/a', noted: true } })
    expect(withNoteAway(noted, 'checkout', null)).toBe(noted)
    expect(withNoteAway(noted, 'flow', null)).toBe(noted)
  })

  it('the note is put away with the sentence of the agent in use on it: away for that sentence and for an agent with none, back for another sentence', () => {
    const plain = { folder: '/a', noted: true as const }
    expect(noteIsAway(undefined, null)).toBe(false)
    expect(noteIsAway({ folder: '/a' }, null)).toBe(false)
    expect(noteIsAway(plain, null)).toBe(true)
    expect(noteIsAway(plain, 'It only reads.')).toBe(false)
    const withSentence = withNoteAway({ checkout: plain }, 'checkout', 'It only reads.')
    expect(withSentence).toEqual({ checkout: { folder: '/a', noted: true, given: 'It only reads.' } })
    expect(noteIsAway(withSentence.checkout, 'It only reads.')).toBe(true)
    expect(noteIsAway(withSentence.checkout, null)).toBe(true)
    expect(noteIsAway(withSentence.checkout, 'It reads and writes.')).toBe(false)
    expect(withNoteAway(withSentence, 'checkout', 'It only reads.')).toBe(withSentence)
    expect(withNoteAway(withSentence, 'checkout', null)).toBe(withSentence)
    // It is kept and read back; another folder's note begins anew.
    keepFolders(withSentence)
    expect(readFolders()).toEqual(withSentence)
    expect(withFolder(withSentence, 'checkout', '/b')).toEqual({ checkout: { folder: '/b' } })
  })

  it('a change reads what is kept at that moment, changes it and keeps it: what was kept since the last read is not lost', () => {
    keepFolders({ checkout: { folder: '~/code/shop' } })
    // Kept by another tab since: one more entry.
    storage.items.set(FOLDER_KEY, '{"checkout":{"folder":"~/code/shop"},"flow":{"folder":"/x"}}')
    expect(changeFolders((folders) => withFolder(folders, 'checkout', ''))).toEqual({ flow: { folder: '/x' } })
    expect(readFolders()).toEqual({ flow: { folder: '/x' } })
    expect(sameFolders(readFolders(), { flow: { folder: '/x' } })).toBe(true)
    expect(sameFolders(readFolders(), { flow: { folder: '/x', noted: true } })).toBe(false)
    expect(sameFolders(readFolders(), {})).toBe(false)
    expect(sameFolders({}, readFolders())).toBe(false)
    // A change that changes nothing writes nothing.
    storage.items.set(FOLDER_KEY, '{"flow":{"folder":"/x"},"unread":7}')
    expect(changeFolders((folders) => withFolder(folders, 'flow', '/x'))).toEqual({ flow: { folder: '/x' } })
    expect(storage.items.get(FOLDER_KEY)).toBe('{"flow":{"folder":"/x"},"unread":7}')
  })

  it('a text is one line with nothing around it, cut at the longest a path is read at', () => {
    expect(folderText('  /Users/ada/My code \n')).toBe('/Users/ada/My code')
    expect(folderText('/a\n/b')).toBe('/a /b')
    expect(folderText(`/${'x'.repeat(5000)}`)).toHaveLength(4096)
  })

  it('what is kept that is no such object is read as nothing', () => {
    for (const kept of ['not json', '7', '"~/code"', '[{"folder":"/a"}]', 'null']) {
      storage.items.set(FOLDER_KEY, kept)
      expect(readFolders(), kept).toEqual({})
    }
    storage.items.set(FOLDER_KEY, JSON.stringify({ a: '/a', b: { folder: 7 }, c: { folder: '  ' }, d: null, e: { folder: '/e', noted: 'yes' }, f: { folder: ' /f ', noted: true } }))
    expect(readFolders()).toEqual({ e: { folder: '/e' }, f: { folder: '/f', noted: true } })
  })

  it('a tab\'s change is of what is kept at that moment while the browser takes it, and the tab holds what is kept then', () => {
    storage.items.set(FOLDER_KEY, '{"flow":{"folder":"/x"}}')
    // The tab read the memory before another tab kept "flow": the change is of one entry, and "flow" is not lost.
    expect(changeHeld({ folders: {}, own: false }, (folders) => withFolder(folders, 'checkout', '/a'))).toEqual({ folders: { flow: { folder: '/x' }, checkout: { folder: '/a' } }, own: false })
    expect(readFolders()).toEqual({ flow: { folder: '/x' }, checkout: { folder: '/a' } })
  })

  it('a change the browser did not take is made to what the tab holds, which is the tab\'s own from then on, and is offered whole when the browser writes again', () => {
    const kept = '{"checkout":{"folder":"/old"}}'
    storage.items.set(FOLDER_KEY, kept)
    const writes = storage.setItem
    storage.setItem = () => {
      throw new DOMException('The storage is full.', 'QuotaExceededError')
    }
    const replaced = changeHeld({ folders: readFolders(), own: false }, (folders) => withFolder(folders, 'checkout', '/a/longer/new'))
    expect(replaced).toEqual({ folders: { checkout: { folder: '/a/longer/new' } }, own: true })
    // The next change is of the tab's own, not of the old folder the browser still keeps; one that changes nothing leaves it the tab's own.
    const noted = changeHeld(replaced, (folders) => withNoteAway(folders, 'checkout', null))
    expect(noted).toEqual({ folders: { checkout: { folder: '/a/longer/new', noted: true } }, own: true })
    expect(changeHeld(noted, (folders) => folders)).toEqual(noted)
    expect(storage.items.get(FOLDER_KEY)).toBe(kept)
    // The browser writes again: the tab's own is kept whole, and is the browser's from then on.
    storage.setItem = writes
    expect(changeHeld(noted, (folders) => withFolder(folders, 'flow', '/x'))).toEqual({ folders: { checkout: { folder: '/a/longer/new', noted: true }, flow: { folder: '/x' } }, own: false })
    expect(readFolders()).toEqual({ checkout: { folder: '/a/longer/new', noted: true }, flow: { folder: '/x' } })
  })

  it('forgetting a diagram takes its entry out of what is kept, and tells whoever holds folders in this tab which diagram it was', () => {
    keepFolders({ checkout: { folder: '~/code/shop', noted: true }, flow: { folder: '/x' } })
    const heard: string[] = []
    onFolderForgotten((diagram) => heard.push(diagram))
    forgetFolder('checkout')
    expect(readFolders()).toEqual({ flow: { folder: '/x' } })
    expect(heard).toEqual(['checkout'])
  })

  it('nothing throws where the browser blocks its storage', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {
        throw new Error('blocked')
      },
    })
    expect(readFolders()).toEqual({})
    expect(() => keepFolders({ checkout: { folder: '/a' } })).not.toThrow()
    expect(() => keepFolders({})).not.toThrow()
  })
})
