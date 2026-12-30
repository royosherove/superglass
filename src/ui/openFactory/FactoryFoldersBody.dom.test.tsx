// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_TABS } from '../../docTabs/tabs'
import { openFromText } from '../../persistence'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { inNewTab } from '../docTabs/openTabs'
import FactoryFoldersBody from './FactoryFoldersBody'
import { askFactoryFolderDrawn, askFactoryFolders, FOLDERS_SHOWN } from './factoryFoldersAsked'
import type { FactoryFolderDrawn, FactoryFoldersListed } from './factoryFoldersAsked'

vi.mock('./factoryFoldersAsked', async (real) => ({ FOLDERS_SHOWN: (await real<typeof import('./factoryFoldersAsked')>()).FOLDERS_SHOWN, askFactoryFolders: vi.fn(), askFactoryFolderDrawn: vi.fn() }))
vi.mock('../../persistence', () => ({ openFromText: vi.fn() }))
vi.mock('../docTabs/openTabs', () => ({ inNewTab: vi.fn(async (open: () => void) => open()) }))

const NOT_COUNTED = 'The files of "page-line" were not counted: it could not be listed whole within 1,000 names.'
const NOT_LISTED = '1 factory folder is not listed: its name begins with a dot.'
const TWO: FactoryFoldersListed = {
  path: '/srv/diagrams/open-factory',
  folders: [
    { name: 'ticket-line', files: 11 },
    { name: 'page-line', files: null },
    { name: 'tiny', files: 1 },
  ],
  said: [NOT_COUNTED, NOT_LISTED],
}
const NONE: FactoryFoldersListed = { path: TWO.path, folders: [], said: ['No factory folder in /srv/diagrams/open-factory yet. Copy one there: a folder with a factory.yaml at its top.'] }
const DRAWN: FactoryFolderDrawn = { file: '{"a":"drawing"}', said: ['Kept in the drawing: 11 files, as they were read.'] }
/** The reader of a file stood in: it lays a drawing of so many shapes and lines on the stage. */
function readsADrawingOf(shapes: number, lines: number): void {
  const things = (count: number, letter: string) => Object.fromEntries(Array.from({ length: count }, (_, at) => [`${letter}${at}`, {}]))
  vi.mocked(openFromText).mockImplementation(() => useDoc.setState({ doc: { ...useDoc.getState().doc, nodes: things(shapes, 'n'), edges: things(lines, 'e') } as never }))
}

let host: HTMLDivElement
let root: Root
const options = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('[data-factory-folders] [role="option"]')]
const said = (): string[] => [...document.querySelectorAll('.factory-folders__said, .factory-folders__refused')].map((one) => one.textContent ?? '')
const alerts = (): string[] => [...document.querySelectorAll('[role="alert"]')].map((one) => one.textContent ?? '')
/** The words of the keys at the window's foot, in their order. */
const keysSaid = (): string[] => [...document.querySelectorAll('.recent-all__keys > span')].map((one) => one.lastChild?.textContent ?? '')
const key = (name: string): void => {
  act(() => {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))
  })
}

/** The window opened on what the server lists; null where no list comes. */
async function opened(listed: FactoryFoldersListed | { refused: string } | null): Promise<void> {
  vi.mocked(askFactoryFolders).mockResolvedValue(listed)
  useUI.getState().openDialog('factoryFolders')
  await act(async () => root.render(<FactoryFoldersBody />))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.mocked(askFactoryFolderDrawn).mockReset()
  vi.mocked(openFromText).mockReset()
  vi.mocked(inNewTab).mockClear()
  useUI.setState({ toasts: [] })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useUI.getState().openDialog(null)
})

describe('the window "Open a factory folder"', () => {
  it('lists a row a folder with its name and how many files it holds, the first in hand, and says under them what the server said and where a folder goes', async () => {
    await opened(TWO)
    expect(options().map((row) => [row.querySelector('.recent-all__name')!.textContent, row.querySelector('.recent-all__detail')!.textContent])).toEqual([
      ['ticket-line', '11 files'],
      ['page-line', 'files not counted'],
      ['tiny', '1 file'],
    ])
    expect(document.activeElement).toBe(options()[0])
    expect(said()).toEqual([NOT_COUNTED, NOT_LISTED, 'These folders are in /srv/diagrams/open-factory. Copy another one there and open this window again to see it.'])
    expect(keysSaid()).toEqual(['Choose', 'Open', 'Close'])
  })

  it('says under its title which tab a drawing takes: a new one, or the one in front where that is empty and unchanged or every tab is taken', async () => {
    await opened(TWO)
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain(
      `A factory folder is a folder with a factory.yaml at its top. Opening one changes nothing in the folder. Its drawing opens in a new tab, unless the tab in front is empty and unchanged or ${MAX_TABS} tabs are open: then it takes the tab in front.`,
    )
  })

  it('walks the rows with the arrows, Home and End, and stops at the ends', async () => {
    await opened(TWO)
    key('ArrowDown')
    key('ArrowDown')
    key('ArrowDown')
    expect(document.activeElement).toBe(options()[2])
    key('Home')
    key('ArrowUp')
    expect(document.activeElement).toBe(options()[0])
    key('End')
    expect(document.activeElement).toBe(options()[2])
  })

  it('with no folder says what the server says of where one goes, and has no list', async () => {
    await opened(NONE)
    expect(options()).toEqual([])
    expect(said()).toEqual(NONE.said)
    expect(keysSaid()).toEqual(['Close'])
  })

  it('says why in the sentence of the server where it refuses the list, and has no list', async () => {
    const refused = 'This server looks at no factory folder any more: the folder that it was started in was moved or replaced during a look. Start Superglass again.'
    await opened({ refused })
    expect(alerts()).toEqual([refused])
    expect(options()).toEqual([])
    expect(keysSaid()).toEqual(['Close'])
  })

  it('says that the list did not come', async () => {
    await opened(null)
    expect(alerts()).toEqual(['The list of factory folders did not come. Close this window and open it again.'])
  })

  it('draws the pressed folder as a diagram of the person\'s own by the reader of a file, closes, and says what was opened with what the server said', async () => {
    vi.mocked(askFactoryFolderDrawn).mockResolvedValue(DRAWN)
    readsADrawingOf(17, 1)
    await opened(TWO)
    await act(async () => options()[0].click())
    expect(askFactoryFolderDrawn).toHaveBeenCalledWith('ticket-line')
    expect(inNewTab).toHaveBeenCalledTimes(1)
    expect(openFromText).toHaveBeenCalledWith(DRAWN.file)
    expect(useUI.getState().dialog).toBeNull()
    expect(useUI.getState().toasts.map((toast) => [toast.message, toast.tone])).toEqual([['Drawn from the factory folder "ticket-line": 17 shapes and 1 line. Kept in the drawing: 11 files, as they were read.', 'success']])
  })

  it('says the shapes and lines of the drawing that was read, and of what the server said no more than its bound', async () => {
    vi.mocked(askFactoryFolderDrawn).mockResolvedValue({ ...DRAWN, said: Array.from({ length: 48 }, (_, at) => `${at} ${'s'.repeat(390)}.`) })
    readsADrawingOf(2, 0)
    await opened(TWO)
    await act(async () => options()[0].click())
    const [{ message }] = useUI.getState().toasts
    expect(message.startsWith('Drawn from the factory folder "ticket-line": 2 shapes and 0 lines. 0 sss')).toBe(true)
    expect(message.length).toBe(FOLDERS_SHOWN.saying)
    expect(message.endsWith(String.fromCodePoint(0x2026))).toBe(true)
  })

  it('asks the server once for two quick presses on a row', async () => {
    let answer: (drawn: FactoryFolderDrawn) => void = () => {}
    vi.mocked(askFactoryFolderDrawn).mockReturnValue(new Promise((resolve) => (answer = resolve)))
    await opened(TWO)
    await act(async () => {
      options()[0].click()
      options()[0].click()
    })
    expect(askFactoryFolderDrawn).toHaveBeenCalledTimes(1)
    expect(said()).toContain('Drawing "ticket-line"…')
    await act(async () => answer(DRAWN))
    expect(openFromText).toHaveBeenCalledTimes(1)
  })

  it('hands an answer that comes after the window was closed on to nobody: no tab, no saying, and a window opened since stays open', async () => {
    let answer: (drawn: FactoryFolderDrawn) => void = () => {}
    vi.mocked(askFactoryFolderDrawn).mockReturnValue(new Promise((resolve) => (answer = resolve)))
    await opened(TWO)
    await act(async () => options()[0].click())
    await act(async () => root.render(null))
    useUI.getState().openDialog('settings')
    await act(async () => answer(DRAWN))
    expect(inNewTab).not.toHaveBeenCalled()
    expect(openFromText).not.toHaveBeenCalled()
    expect(useUI.getState().dialog).toBe('settings')
    expect(useUI.getState().toasts).toEqual([])
  })

  it('closes itself after a drawing only where it is still the window in front', async () => {
    vi.mocked(askFactoryFolderDrawn).mockResolvedValue(DRAWN)
    vi.mocked(inNewTab).mockImplementationOnce(async (open) => {
      await open()
      useUI.getState().openDialog('settings')
    })
    await opened(TWO)
    await act(async () => options()[0].click())
    expect(openFromText).toHaveBeenCalledWith(DRAWN.file)
    expect(useUI.getState().dialog).toBe('settings')
  })

  it('stays open with the sentence of the server where a folder is refused, and with its own where no answer came', async () => {
    const refused = '"tiny" was not read whole. Nothing was made: a factory folder is drawn whole or not at all. Not read: workers/foreman/worker.md: the file could not be opened.'
    vi.mocked(askFactoryFolderDrawn).mockResolvedValueOnce({ refused }).mockResolvedValueOnce(null)
    await opened(TWO)
    await act(async () => options()[2].click())
    expect(alerts()).toEqual([refused])
    await act(async () => options()[2].click())
    expect(alerts()).toEqual(['No answer came, so nothing was drawn. Try again.'])
    expect(useUI.getState().dialog).toBe('factoryFolders')
    expect(openFromText).not.toHaveBeenCalled()
  })

  it('says why where the reader of a file refuses what came, and opens nothing', async () => {
    vi.mocked(askFactoryFolderDrawn).mockResolvedValue(DRAWN)
    vi.mocked(openFromText).mockImplementation(() => {
      throw new Error('This file is not a diagram.')
    })
    await opened(TWO)
    await act(async () => options()[0].click())
    expect(alerts()).toEqual(['The drawing of "ticket-line" could not be opened: This file is not a diagram.'])
    expect(useUI.getState().dialog).toBe('factoryFolders')
    expect(useUI.getState().toasts).toEqual([])
  })

  it('shows a name and a sentence with markup as their letters', async () => {
    const lessThan = String.fromCodePoint(0x3c)
    const markup = `${lessThan}img src=x onerror=alert(1)>`
    await opened({ path: TWO.path, folders: [{ name: markup, files: 2 }], said: [`${markup} was said.`] })
    expect(options()[0].querySelector('.recent-all__name')!.textContent).toBe(markup)
    expect(said()[0]).toBe(`${markup} was said.`)
    expect(document.querySelector('img')).toBeNull()
  })
})
