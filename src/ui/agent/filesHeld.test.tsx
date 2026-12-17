// @vitest-environment jsdom
import { act, createRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FOLDER as FOLDER_NOT_DROPPED, WHILE_EXPORTING, WHILE_PRESENTING } from '../../drop/words'
import { createDocument } from '../../model/defaults'
import { agentApi } from '../../remote/agent'
import type { FilePlacesAnswer } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { bridge } from '../../scene/bridge'
import { FileDrop } from '../../scene/overlay/FileDrop'
import { mountFakeStage } from '../../scene/overlay/testing/fakeStage'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { agent } from './agent'
import { ChatRoot } from './AgentPanel'
import { TUTORIAL_CHAT } from './store'
import { arrived, box, eachCaseOnAPageOfItsOwn, host, posted, root, showComposer } from './testing/picturesPage'
import { chooseFolderOf, dropToAdd, NO_CHAT_FOR_FILES, NO_FILES_HERE, NO_FILES_IN_TUTORIAL, noFolderForAgent, notInFolder } from './words'

/**
 * Files dragged over the Agent tab and let go on it (./filesHeld.ts), as a browser tells a page of them, with the
 * drawing's own drop beside the tab: the frame and its sentence, each way the frame goes, and where the files go.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../commands/images', async (original) => ({ ...(await original<typeof import('../../commands/images')>()), encode: vi.fn() }))
// The tabs' keeper would bring the playback's listener with it.
vi.mock('../../ui/docTabs/openTabs', () => ({ inNewTab: (open: () => unknown) => open() }))

eachCaseOnAPageOfItsOwn()

const FOLDER = '/Users/you/code/shop'
const search = vi.spyOn(agentApi, 'filePlaces')
let stage: HTMLDivElement
let stageRoot: Root
const stageHost = createRef<HTMLDivElement>()

const tab = () => host.querySelector<HTMLElement>('[data-agent-panel]')!
const frame = () => host.querySelector('[data-testid="agent-drop-hint"]')?.textContent ?? null
const stageFrame = () => stage.querySelector('[data-testid="drop-hint"]') !== null
const chips = () => [...host.querySelectorAll('[data-agent-file] .agent__file-name')].map((chip) => chip.textContent)
const saidAbove = () => host.querySelector('.agent__files-said .k-status__text')?.textContent ?? null
const waitingChips = () => [...host.querySelectorAll('[data-agent-file-waits] .agent__file-name')].map((chip) => chip.textContent)
const askedAbove = () => host.querySelector('.agent__files-ask .k-status__text')?.textContent ?? null
const said = () => useUI.getState().toasts.map((toast) => toast.message)
const shapes = () => Object.keys(useDoc.getState().doc.nodes).length

/** A file as a browser hands it over: whatever would read what it holds throws. */
function file(name: string): File {
  const read = (): never => {
    throw new Error(`${name} was read`)
  }
  return { name, size: 10, lastModified: 1_700_000_000_000, type: '', text: read, arrayBuffer: read, stream: read, slice: read, bytes: read } as unknown as File
}

/** What a browser hands a page of files that are held: how many and of which type, and no file. */
function held(count: number) {
  return { types: ['Files'], items: Array.from({ length: count }, () => ({ kind: 'file', type: '', getAsFile: () => null, webkitGetAsEntry: () => null })), files: [], dropEffect: 'none' }
}

/** What it hands over once they are let go: the files themselves, a folder among them where `folders` names it. */
function letGoOf(files: File[], folders: string[] = []) {
  const items = files.map((one) => ({ kind: 'file', type: one.type, webkitGetAsEntry: () => ({ isDirectory: folders.includes(one.name) }) }))
  return { types: ['Files'], items, files, dropEffect: 'none' }
}

/** Tells an element of a drag's event, as the browser does; answers the event as it went. */
function tell(type: 'dragenter' | 'dragover' | 'dragleave' | 'drop', carried: object, target: EventTarget, at = { x: 900, y: 300 }): Event {
  const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer: carried, clientX: at.x, clientY: at.y, altKey: false })
  act(() => void target.dispatchEvent(event))
  return event
}

/** Files come over a part of the tab and are held there. */
function hover(count: number, over: Element = box()) {
  const carried = held(count)
  tell('dragenter', carried, over)
  tell('dragover', carried, over)
  return carried
}

/** Files are let go on a part of the tab, and what the search answers has been laid. */
async function letGo(files: File[], on: Element = box(), folders: string[] = []): Promise<Event> {
  const drop = tell('drop', letGoOf(files, folders), on)
  await arrived()
  return drop
}

/** The chat of the diagram "checkout" on a server that takes files, with or without a folder in the field. */
function chatTakingFiles(folder: string | null = FOLDER): void {
  act(() => agent.store.setState({ takesFolders: true, takesFiles: true, folders: folder === null ? {} : { checkout: { folder } } }))
  showComposer()
}

/** The sentence of the frame while one file is held over the tab, and after `leaves`. */
function frameAfter(leaves: () => void): Array<string | null> {
  chatTakingFiles()
  hover(1)
  const shown = frame()
  leaves()
  return [shown, frame()]
}

const answer = (...places: Array<string | null>): FilePlacesAnswer => ({ search: 'done', files: places.map((place) => (place === null ? { place: null, whole: true } : { place })) })

beforeEach(() => {
  const doc = createDocument('Test')
  useDoc.setState({ doc })
  useUI.setState({ activeLayerId: doc.layers[0].id, presenting: false, exporting: false, diagramTransition: null, toasts: [] })
  search.mockReset().mockResolvedValue(answer())
  mountFakeStage()
  stage = document.createElement('div')
  stage.className = 'app__stage'
  document.body.append(stage)
  stageRoot = createRoot(stage)
  act(() =>
    stageRoot.render(
      <>
        <div ref={stageHost} />
        <FileDrop host={stageHost} />
      </>,
    ),
  )
})

afterEach(() => {
  act(() => stageRoot.unmount())
  stage.remove()
  bridge.store = null
  agent.store.setState({ takesFolders: false, takesFiles: false, folders: {}, files: {}, waitingFiles: {}, fileTrouble: {}, lookingForFiles: {} })
})

describe('files held over the Agent tab', () => {
  it('the tab wears a frame that says what letting go does: for one file, for three, and where the browser says no count', () => {
    chatTakingFiles()
    hover(1)
    expect(frame()).toBe('Drop to add this file to your message')
    tell('dragleave', held(1), box())
    hover(3)
    expect(frame()).toBe('Drop to add 3 files to your message')
    tell('dragleave', held(3), box())
    hover(0)
    expect(frame()).toBe('Drop to add to your message')
    expect([dropToAdd(1), dropToAdd(3), dropToAdd(0)]).toEqual(['Drop to add this file to your message', 'Drop to add 3 files to your message', 'Drop to add to your message'])
  })

  it('the frame is said to a screen reader as the frame of the drawing is, takes the drag as a copy, and shows wherever on the tab the files are', () => {
    chatTakingFiles()
    const carried = hover(2, tab())
    const hint = host.querySelector('[data-testid="agent-drop-hint"]')!
    expect([hint.getAttribute('role'), hint.parentElement, carried.dropEffect]).toEqual(['status', tab(), 'copy'])
    expect(hint.className.split(' ')).toContain('so-drop')
    // Crossing from the root onto the message box: an enter for the box, then a leave for the root.
    tell('dragenter', carried, box())
    tell('dragleave', carried, tab())
    expect(frame()).toBe(dropToAdd(2))
  })

  it('with no file held the tab has the nodes it had', () => {
    chatTakingFiles()
    const before = tab().innerHTML
    hover(1)
    expect(tab().innerHTML).not.toBe(before)
    tell('dragleave', held(1), box())
    expect(tab().innerHTML).toBe(before)
  })

  it('the frame goes when the files leave the tab', () => {
    expect(frameAfter(() => tell('dragleave', held(1), box()))).toEqual([dropToAdd(1), null])
  })

  it('the frame goes when the files are heard over the window outside the tab, whatever the tab was told', () => {
    expect(frameAfter(() => tell('dragover', held(1), document.body))).toEqual([dropToAdd(1), null])
  })

  it('the frame goes when the drag leaves the window', () => {
    expect(frameAfter(() => tell('dragleave', held(1), window, { x: 0, y: 300 }))).toEqual([dropToAdd(1), null])
  })

  it('the frame goes at Esc', () => {
    expect(frameAfter(() => act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))))).toEqual([dropToAdd(1), null])
  })

  it('the frame goes when the files are let go', () => {
    expect(frameAfter(() => tell('drop', letGoOf([file('notes.md')]), box()))).toEqual([dropToAdd(1), null])
  })
})

describe('files let go on the Agent tab', () => {
  it('go the road of chosen files once: each that is found stands as a chip, the keyboard is in the message box, nothing is typed or sent, the drawing gets no shape and nothing is refused', async () => {
    chatTakingFiles()
    search.mockResolvedValue(answer('site/index.html', 'photo.png'))
    const before = shapes()
    hover(2)
    const drop = await letGo([file('index.html'), file('photo.png')])
    act(() => void vi.runOnlyPendingTimers())
    expect(drop.defaultPrevented).toBe(true)
    expect(search.mock.calls).toEqual([[FOLDER, [{ name: 'index.html', size: 10, modified: 1_700_000_000_000 }, { name: 'photo.png', size: 10, modified: 1_700_000_000_000 }], 'claude']])
    expect(chips()).toEqual(['index.html', 'photo.png'])
    expect([document.activeElement, box().value, posted.mock.calls.length, shapes(), said(), saidAbove()]).toEqual([box(), '', 0, before, [], null])
  })

  it('are taken on any part of the tab, and a file that is not in the folder waits above the box under the line of a chosen one', async () => {
    chatTakingFiles()
    search.mockResolvedValue(answer(null))
    const drop = await letGo([file('elsewhere.md')], tab())
    expect([drop.defaultPrevented, chips(), waitingChips(), askedAbove(), saidAbove(), said()]).toEqual([true, [], ['elsewhere.md'], notInFolder(['elsewhere.md']), null, []])
  })

  it('a folder among them is not added and is said once; the files beside it are taken', async () => {
    chatTakingFiles()
    search.mockResolvedValue(answer('notes.md'))
    await letGo([file('src'), file('notes.md')], box(), ['src'])
    expect(search.mock.calls.map(([, asked]) => asked.map((one) => one.name))).toEqual([['notes.md']])
    expect([chips(), said()]).toEqual([['notes.md'], [FOLDER_NOT_DROPPED]])
  })

  it('whose every reading throws are found by name, size and date alone', async () => {
    chatTakingFiles()
    search.mockResolvedValue(answer('notes.md'))
    await letGo([file('notes.md')])
    expect(chips()).toEqual(['notes.md'])
  })

  it('with no folder in the field the frame shows, and let go the file waits above the box with the line that asks for its folder; the app says nothing and asks the server nothing', async () => {
    chatTakingFiles(null)
    hover(1)
    expect(frame()).toBe(dropToAdd(1))
    const drop = await letGo([file('notes.md')])
    expect([drop.defaultPrevented, frame(), said(), search.mock.calls, chips(), waitingChips(), askedAbove()]).toEqual([true, null, [], [], [], ['notes.md'], chooseFolderOf(['notes.md'])])
    expect(document.activeElement).toBe(box())
  })

  it('where the chat takes no file no frame shows; the drop is taken all the same, adds nothing and says why in the sentence of the menu', async () => {
    const tried: Array<[string | null, boolean, boolean, string[]]> = []
    const attempt = async (): Promise<void> => {
      useUI.setState({ toasts: [] })
      const carried = hover(1)
      const shown = frame()
      const over = tell('dragover', carried, box())
      const drop = await letGo([file('notes.md')])
      tried.push([shown, over.defaultPrevented, drop.defaultPrevented, said()])
    }
    // A server that takes no files with a message.
    act(() => agent.store.setState({ takesFolders: true, takesFiles: false }))
    showComposer()
    await attempt()
    // An agent that works in no folder.
    act(() => agent.store.setState({ takesFiles: true, harnesses: agent.store.getState().harnesses.map((harness) => ({ ...harness, inFolder: false })) }))
    await attempt()
    // A chat about a tutorial.
    const tutorial = vi.spyOn(agent, 'chatKey').mockReturnValue(TUTORIAL_CHAT)
    await attempt()
    tutorial.mockRestore()
    // No chat on the tab.
    act(() => useRemote.setState({ documentId: null }))
    await attempt()
    expect(tried).toEqual([
      [null, true, true, [NO_FILES_HERE]],
      [null, true, true, [noFolderForAgent('Claude Code')]],
      [null, true, true, [NO_FILES_IN_TUTORIAL]],
      [null, true, true, [NO_CHAT_FOR_FILES]],
    ])
    expect([search.mock.calls, chips()]).toEqual([[], []])
  })

  it('a chat that shows no message box wears no frame, and takes the drop all the same', async () => {
    chatTakingFiles()
    act(() => root.render(<ChatRoot state="chat">A wait</ChatRoot>))
    const carried = hover(1, tab())
    const drop = await letGo([file('notes.md')], tab())
    expect([frame(), carried.dropEffect, drop.defaultPrevented]).toEqual([null, 'copy', true])
  })

  it('while someone presents the tab takes nothing: files let go on the message box show no frame, are left to the window and lay no chip', async () => {
    chatTakingFiles()
    act(() => useUI.setState({ presenting: true }))
    const carried = held(1)
    const enter = tell('dragenter', carried, box())
    expect([frame(), enter.defaultPrevented]).toEqual([null, false])
    const drop = await letGo([file('notes.md')])
    expect([drop.defaultPrevented, search.mock.calls, chips()]).toEqual([true, [], []])
    // The window refused it, in the words of a room: the tab said nothing of its own.
    expect(said()).toEqual([`${WHILE_PRESENTING}.`])
    act(() => useUI.setState({ presenting: false }))
    hover(1)
    expect(frame()).toBe(dropToAdd(1))
  })

  it('a dragged text is not taken: it lands in the box as the browser lays it', () => {
    chatTakingFiles()
    const words = { types: ['text/plain'], items: [{ kind: 'string', type: 'text/plain' }], files: [], dropEffect: 'none' }
    const events = [tell('dragenter', words, box()), tell('dragover', words, box()), tell('drop', words, box())]
    expect([frame(), events.map((event) => event.defaultPrevented), search.mock.calls]).toEqual([null, [false, false, false], []])
    expect(tell('dragover', held(1), box()).defaultPrevented).toBe(true)
  })
})

describe('what the Agent tab takes as files', () => {
  it('while an export runs the tab takes files as its menu does: the frame shows, the file is looked for once and stands as a chip; the drawing beside it takes none and says why', async () => {
    chatTakingFiles()
    search.mockResolvedValue(answer('notes.md'))
    act(() => useUI.setState({ exporting: true }))
    const before = shapes()
    hover(1)
    expect(frame()).toBe(dropToAdd(1))
    await letGo([file('notes.md')])
    expect([search.mock.calls.length, chips(), said(), shapes()]).toEqual([1, ['notes.md'], [], before])
    tell('drop', letGoOf([file('diagram.json')]), stage)
    await arrived()
    expect([said(), shapes(), chips()]).toEqual([[WHILE_EXPORTING], before, ['notes.md']])
  })

  it('a picture dragged from a web page, which the browser hands over as a link, a page and a file, is a file of the drop: with no folder in the field it goes as the picture, with one it is looked for first', async () => {
    const photo = { ...file('photo.png'), type: 'image/png' } as File
    const fromPage = () => ({ ...letGoOf([photo]), types: ['text/uri-list', 'text/html', 'Files'], items: [{ kind: 'string', type: 'text/uri-list' }, { kind: 'string', type: 'text/html' }, ...letGoOf([photo]).items] })
    const pictures = vi.spyOn(agent, 'addPictures').mockResolvedValue(undefined)
    chatTakingFiles(null)
    tell('dragenter', fromPage(), box())
    expect(frame()).toBe(dropToAdd(1))
    tell('drop', fromPage(), box())
    await arrived()
    expect([frame(), pictures.mock.calls, search.mock.calls, waitingChips(), said()]).toEqual([null, [[[photo], [{ name: photo.name, size: photo.size, modified: photo.lastModified }]]], [], [], []])
    chatTakingFiles()
    search.mockResolvedValue(answer(null))
    tell('drop', fromPage(), box())
    await arrived()
    expect([search.mock.calls.map(([, asked]) => asked.map((one) => one.name)), pictures.mock.calls.length, waitingChips(), chips()]).toEqual([[['photo.png']], 2, [], []])
    pictures.mockRestore()
  })

  it('in a browser that does not say which dropped thing is a folder every dropped thing is taken as a file', async () => {
    chatTakingFiles()
    search.mockResolvedValue(answer('src', 'notes.md'))
    const files = [file('src'), file('notes.md')]
    const drop = tell('drop', { types: ['Files'], items: files.map(() => ({ kind: 'file', type: '' })), files, dropEffect: 'none' }, box())
    await arrived()
    expect([drop.defaultPrevented, chips(), said()]).toEqual([true, ['src', 'notes.md'], []])
  })
})

describe('the drawing beside the tab keeps its own drop', () => {
  it('files held over the drawing show its frame and none on the tab', () => {
    chatTakingFiles()
    tell('dragenter', held(1), stage)
    tell('dragover', held(1), stage)
    expect([stageFrame(), frame()]).toEqual([true, null])
  })

  it('carried from the drawing onto the tab and back, one frame shows at a time', () => {
    chatTakingFiles()
    const carried = held(2)
    tell('dragenter', carried, stage)
    tell('dragover', carried, stage)
    // Onto the tab: a browser says the enter of the new place before the leave of the old.
    tell('dragenter', carried, box())
    tell('dragleave', carried, stage)
    tell('dragover', carried, box())
    expect([stageFrame(), frame()]).toEqual([false, dropToAdd(2)])
    tell('dragenter', carried, stage)
    tell('dragleave', carried, box())
    tell('dragover', carried, stage)
    expect([stageFrame(), frame()]).toEqual([true, null])
  })

  it('a leave that the browser never said does not keep the frame of the tab: files heard over the drawing put it away', () => {
    chatTakingFiles()
    const carried = hover(1)
    const shown = frame()
    tell('dragenter', carried, stage)
    tell('dragover', carried, stage)
    expect([shown, stageFrame(), frame()]).toEqual([dropToAdd(1), true, null])
  })

  it('files let go on the tab leave the frame of the drawing away and lay no shape; nothing is let go on the drawing by the tab', async () => {
    chatTakingFiles()
    search.mockResolvedValue(answer('notes.md'))
    const before = shapes()
    tell('dragenter', held(1), stage)
    await letGo([file('notes.md')])
    expect([stageFrame(), shapes(), chips(), said()]).toEqual([false, before, ['notes.md'], []])
  })
})
