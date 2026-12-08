// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearOpened, fileNoted, forgetOpened, forgetWorkspaceDiagram, leaveWorkspaceOf, linkedDocumentId, linkedPlace, listOpened, noteFile, noteWorkspaceDiagram, noteWorkspaceLeft, OPENED_LIMIT, openedKey, setOpenedListing } from './opened'
import { OPENED_KEY, OPENED_WORKSPACE_KEY } from './storage'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 24, 12, 0, 0))
  localStorage.clear()
  setOpenedListing(true)
  noteWorkspaceLeft()
  leave.mockClear()
})

/** A minute later, so that "most recent first" is by the clock. */
const later = (): void => void vi.setSystemTime(Date.now() + 60_000)

const places = (): string[] => listOpened().map((entry) => entry.place)

/** How the link lets go, as the link hands it over: here it only says that it was asked, and why. */
const leave = vi.fn<(reason: string) => void>()
/** "Clear this list" with nothing to spare. */
const nothing = (): boolean => false

describe('where the diagrams opened lately live', () => {
  it('lists a file from the moment it is noted, the most recent first, each diagram once', () => {
    noteFile('d_a', 'Alpha', 'Alpha.superglass.json', false)
    later()
    noteFile('d_b', 'Beta', 'Beta.superglass.json', false)
    expect(places()).toEqual(['Beta.superglass.json', 'Alpha.superglass.json'])
    later()
    // The same diagram saved under another name is the same diagram: its row moves, and names the newer file.
    noteFile('d_a', 'Alpha', 'Alpha (2).superglass.json', false)
    expect(places()).toEqual(['Alpha (2).superglass.json', 'Beta.superglass.json'])
    expect(listOpened()[0]).toEqual({ id: 'd_a', name: 'Alpha', lives: 'file', place: 'Alpha (2).superglass.json', at: Date.now() })
  })

  it('remembers that a file has a handle when its name is said again, and forgets it when the diagram moves to another file', () => {
    noteFile('d_a', 'Alpha', 'Alpha.superglass.json', true)
    noteFile('d_a', 'Alpha', 'Alpha.superglass.json', false)
    expect(listOpened()[0].handle).toBe(true)
    noteFile('d_a', 'Alpha', 'Copy of Alpha.superglass.json', false)
    expect(listOpened()[0].handle).toBeUndefined()
  })

  it('holds as many as the list has rows, the oldest going first', () => {
    for (let n = 1; n <= OPENED_LIMIT + 2; n++) {
      noteFile(`d_${n}`, `Diagram ${n}`, `${n}.superglass.json`, false)
      later()
    }
    expect(places()).toHaveLength(OPENED_LIMIT)
    expect(places()[0]).toBe(`${OPENED_LIMIT + 2}.superglass.json`)
    expect(places()).not.toContain('1.superglass.json')
  })

  it('keeps the workspace diagrams under a key of their own, and lists them with the files wherever the tab stands', () => {
    noteFile('d_a', 'Alpha', 'Alpha.superglass.json', false)
    later()
    noteWorkspaceDiagram('d_w', 'Checkout line', 'checkout', leave)
    expect(places()).toEqual(['checkout', 'Alpha.superglass.json'])
    expect(listOpened()[0]).toEqual({ id: 'd_w', name: 'Checkout line', lives: 'workspace', place: 'checkout', at: Date.now() })
    expect(JSON.parse(localStorage.getItem(OPENED_WORKSPACE_KEY)!)).toHaveLength(1)
    expect(JSON.parse(localStorage.getItem(OPENED_KEY)!)).toHaveLength(1)
    // A file opened in a tab that is linked to the workspace is listed like any other.
    later()
    noteFile('d_b', 'Beta', 'Beta.superglass.json', false)
    expect(places()).toEqual(['Beta.superglass.json', 'checkout', 'Alpha.superglass.json'])
  })

  it('tells two workspace diagrams with one document apart by their place', () => {
    noteWorkspaceDiagram('d_w', 'Checkout line', 'checkout', leave)
    later()
    noteWorkspaceDiagram('d_w', 'Checkout line', 'checkout-copy', leave)
    expect(places()).toEqual(['checkout-copy', 'checkout'])
    expect(openedKey(listOpened()[0])).toBe('workspace:checkout-copy')
  })

  it('sees nothing, notes no file and clears nothing in a session that keeps nothing', () => {
    noteFile('d_a', 'Alpha', 'Alpha.superglass.json', false)
    setOpenedListing(false)
    expect(listOpened()).toEqual([])
    noteFile('d_b', 'Beta', 'Beta.superglass.json', false)
    clearOpened(nothing)
    setOpenedListing(true)
    expect(places()).toEqual(['Alpha.superglass.json'])
  })

  it('says the file that a diagram was opened from or saved to last by the diagram’s id, and none for a diagram of the workspace, for another diagram, or in a session that keeps nothing', () => {
    noteFile('d_a', 'Alpha', 'Alpha.superglass.json', false)
    later()
    noteFile('d_a', 'Alpha', 'Alpha (2).superglass.json', true)
    noteFile('d_b', 'Beta', 'Beta.superglass.json', false)
    noteWorkspaceDiagram('d_w', 'Checkout', 'checkout', leave)
    expect(['d_a', 'd_b', 'd_w', 'd_other'].map(fileNoted)).toEqual(['Alpha (2).superglass.json', 'Beta.superglass.json', null, null])
    setOpenedListing(false)
    expect(['d_a', 'd_b'].map(fileNoted)).toEqual([null, null])
  })

  it('takes one reference off, or every one in sight', () => {
    noteFile('d_a', 'Alpha', 'Alpha.superglass.json', false)
    noteFile('d_b', 'Beta', 'Beta.superglass.json', false)
    forgetOpened('file:d_a')
    expect(places()).toEqual(['Beta.superglass.json'])
    noteWorkspaceDiagram('d_w', 'Checkout line', 'checkout', leave)
    // The files and the workspace's diagrams are one list, also in a tab that is linked to the workspace.
    clearOpened(nothing)
    expect(listOpened()).toEqual([])
    expect(localStorage.getItem(OPENED_WORKSPACE_KEY)).toBeNull()
    expect(localStorage.getItem(OPENED_KEY)).toBeNull()
  })

  it('spares what it is told to spare when the list is cleared, and answers what it took off', () => {
    noteFile('d_a', 'Alpha', 'Alpha.superglass.json', true)
    noteFile('d_b', 'Beta', 'Beta.superglass.json', false)
    expect(clearOpened((entry) => entry.id === 'd_b').map((entry) => [entry.place, entry.handle])).toEqual([['Alpha.superglass.json', true]])
    expect(places()).toEqual(['Beta.superglass.json'])
  })

  it('forgets a diagram that is gone from the workspace by its place, and leaves one that goes by the same document', () => {
    noteWorkspaceDiagram('d_w', 'Checkout line', 'checkout', leave)
    noteWorkspaceDiagram('d_w', 'Checkout line, second take', 'checkout-copy', leave)
    forgetWorkspaceDiagram('checkout')
    expect(places()).toEqual(['checkout-copy'])
  })

  it('lists nothing of a list that cannot be read, and leaves out what is no reference', () => {
    localStorage.setItem(OPENED_KEY, 'not a list')
    expect(listOpened()).toEqual([])
    localStorage.setItem(OPENED_KEY, JSON.stringify([{ id: 'd_a', name: 'Alpha', lives: 'file', place: 'Alpha.superglass.json', at: 5 }, { id: '', lives: 'file' }, 'x', null]))
    expect(places()).toEqual(['Alpha.superglass.json'])
  })
})

describe('the workspace diagram a tab is linked to', () => {
  it('is the one the link noted last, by its place and by its document, until the link is cut', () => {
    expect([linkedPlace(), linkedDocumentId()]).toEqual([null, null])
    noteWorkspaceDiagram('d_w', 'Checkout line', 'checkout', leave)
    expect([linkedPlace(), linkedDocumentId()]).toEqual(['checkout', 'd_w'])
    noteWorkspaceLeft()
    expect([linkedPlace(), linkedDocumentId()]).toEqual([null, null])
    // What was opened stays on the list.
    expect(places()).toEqual(['checkout'])
  })

  it('has the tab let go for a copy of the very diagram it is linked to, says why, and leaves any other diagram to the link', () => {
    noteWorkspaceDiagram('d_w', 'Checkout line', 'checkout', leave)
    leaveWorkspaceOf('d_other')
    expect(leave).not.toHaveBeenCalled()
    leaveWorkspaceOf('d_w')
    expect(leave).toHaveBeenCalledExactlyOnceWith('This tab now shows the copy this browser kept, so it is no longer linked to "checkout" in the workspace.')
  })

  it('takes the reference of the linked diagram off the list when the link cuts itself while that diagram stays on the stage: the workspace no longer has it', () => {
    noteWorkspaceDiagram('d_w', 'Checkout line', 'checkout', leave)
    noteWorkspaceLeft('d_w')
    expect(places()).toEqual([])
  })

  it('leaves the reference when another diagram took the stage, and when persistence itself had the tab let go for a kept copy', () => {
    noteWorkspaceDiagram('d_w', 'Checkout line', 'checkout', leave)
    noteWorkspaceLeft('d_other')
    expect(places()).toEqual(['checkout'])

    // As the link answers: it tells persistence that the tab let go, with the linked diagram still on the stage.
    noteWorkspaceDiagram('d_w', 'Checkout line', 'checkout', () => noteWorkspaceLeft('d_w'))
    leaveWorkspaceOf('d_w')
    expect(linkedPlace()).toBeNull()
    expect(places()).toEqual(['checkout'])
  })

  it('asks nothing of a tab that works on its own', () => {
    noteWorkspaceDiagram('d_w', 'Checkout line', 'checkout', leave)
    noteWorkspaceLeft()
    leaveWorkspaceOf('d_w')
    expect(leave).not.toHaveBeenCalled()
  })
})
