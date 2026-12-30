// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadBlob } from '../../export/download'
import { useUI } from '../../store/uiStore'
import ExportSeveralBody from './ExportSeveralBody'
import { PICTURES_REST, SEVERAL_SAYS, SEVERAL_WORDS } from './exportSeveralWords'
import { listSeveral } from './severalListed'
import type { DiagramListed, SeveralListed } from './severalListed'
import { makeSeveral } from './severalMade'
import type { SeveralMade } from './severalMade'

vi.mock('./severalListed', async (real) => ({ ...(await real<typeof import('./severalListed')>()), listSeveral: vi.fn() }))
vi.mock('./severalMade', async (real) => ({ ...(await real<typeof import('./severalMade')>()), makeSeveral: vi.fn() }))
vi.mock('../../export/download', () => ({ downloadBlob: vi.fn() }))

const row = (id: string, more: Partial<DiagramListed> = {}): DiagramListed => ({ id, name: `The ${id}`, inside: 0, ...more })
const TOWN = [row('bakery', { inside: 2 }), row('cellar', { unreadable: 'It is no JSON.' }), row('mill')]
const ALL_MADE: SeveralMade = { file: { blob: new Blob(['x']), name: 'pictures.zip' }, made: 2, of: 2, missing: [], notes: [], stopped: false }

let host: HTMLDivElement
let root: Root
const rows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="option"]')]
const button = (name: string): HTMLButtonElement => [...document.querySelectorAll('button')].find((one) => one.textContent?.startsWith(name)) as HTMLButtonElement
const radio = (name: string): HTMLButtonElement => [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((one) => one.textContent === name) as HTMLButtonElement
const press = (element: HTMLElement): Promise<void> => act(async () => element.click())
const key = (name: string): Promise<void> => act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
const says = (): string => document.querySelector('[role="dialog"]')?.textContent ?? ''
const open = async (listed: Partial<SeveralListed> = {}): Promise<void> => {
  vi.mocked(listSeveral).mockResolvedValue({ from: 'workspace', rows: TOWN, ...listed })
  useUI.getState().openDialog('exportSeveral')
  await act(async () => root.render(<ExportSeveralBody />))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.mocked(makeSeveral).mockReset().mockResolvedValue(ALL_MADE)
  vi.mocked(downloadBlob).mockReset()
  useUI.setState({ toasts: [] })
  Element.prototype.scrollIntoView ??= () => {}
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useUI.getState().openDialog(null)
})

describe('the window "Export several diagrams"', () => {
  it('opens with every diagram ticked that can be read, and says what Export makes', async () => {
    await open()
    expect(rows().map((one) => [one.textContent, one.getAttribute('aria-selected')])).toEqual([['The bakery', 'true'], ['The cellarcannot be read', 'false'], ['The mill', 'true']])
    expect(says()).toContain('Makes one page with 2 diagrams.')
  })

  it('takes the ticks by keys alone: the arrows move, Space turns, Enter exports', async () => {
    await open()
    expect(document.activeElement).toBe(rows()[0])
    await key(' ')
    await key('ArrowDown')
    await key(' ')
    await key('End')
    expect(document.activeElement).toBe(rows()[2])
    await key('Enter')
    expect(vi.mocked(makeSeveral).mock.calls[0][0].rows.map(({ id }) => id)).toEqual(['mill'])
  })

  it('rests with nothing ticked', async () => {
    await open()
    await press(document.querySelector<HTMLElement>('.xs > .k-check input')!)
    expect([button('Export').disabled, says().includes('Tick the diagrams to export.')]).toEqual([true, true])
  })

  it('asks for the diagrams inside only for pictures, and counts them', async () => {
    await open()
    expect(says()).not.toContain(SEVERAL_WORDS.levels(2))
    await press(radio('A picture of each'))
    await press([...document.querySelectorAll<HTMLElement>('.k-check')].find((one) => one.textContent === SEVERAL_WORDS.levels(2))!.querySelector('input')!)
    expect(says()).toContain('Makes 4 pictures.')
    await press(button('Export'))
    expect(vi.mocked(makeSeveral).mock.calls[0][0]).toMatchObject({ make: 'pictures', everyLevel: true, mode: '3d', large: false })
  })

  it('saves the file, closes and says it where all is made', async () => {
    await open()
    await press(button('Export'))
    expect(vi.mocked(downloadBlob).mock.calls).toEqual([[ALL_MADE.file!.blob, 'pictures.zip']])
    expect([useUI.getState().dialog, useUI.getState().toasts.map(({ message }) => message)]).toEqual([null, ['Saved pictures.zip with 2 diagrams.']])
  })

  it('stays where one is missing, and names it with the reason', async () => {
    vi.mocked(makeSeveral).mockResolvedValue({ ...ALL_MADE, made: 1, missing: [{ name: 'The mill', why: 'It took too long.' }] })
    await open()
    await press(button('Export'))
    expect(useUI.getState().dialog).toBe('exportSeveral')
    expect(says()).toContain('Saved pictures.zip with 1 of 2 diagrams.')
    expect(says()).toContain('The mill: It took too long.')
  })

  it('says how far it is, and Stop keeps what is made', async () => {
    let end: (made: SeveralMade) => void = () => {}
    vi.mocked(makeSeveral).mockImplementation((_, signal, say) => {
      say({ done: 1, of: 2, now: 'The mill' })
      return new Promise((resolve) => {
        end = resolve
        signal.addEventListener('abort', () => resolve({ ...ALL_MADE, made: 1, stopped: true }))
      })
    })
    await open()
    await press(button('Export'))
    expect(says()).toContain('2 of 2: The mill')
    await press(button('Stop'))
    expect(says()).toContain('Stopped. Saved pictures.zip with 1 of 2 diagrams.')
    end(ALL_MADE)
  })

  /** A run that goes on until it is stopped, and has made one of two by then. */
  const untilStopped = (more: Partial<SeveralMade> = {}): AbortSignal[] => {
    const signals: AbortSignal[] = []
    vi.mocked(makeSeveral).mockImplementation((_, signal) => {
      signals.push(signal)
      return new Promise((resolve) => signal.addEventListener('abort', () => resolve({ ...ALL_MADE, made: 1, stopped: true, ...more })))
    })
    return signals
  }

  it('goes on where Export is pressed again: the button rests in its place, behind Stop', async () => {
    const signals = untilStopped()
    await open()
    const pressed = button('Export')
    await press(pressed)
    await press(pressed)
    expect([signals.map(({ aborted }) => aborted), button('Export') === pressed, pressed.disabled]).toEqual([[false], true, true])
    expect([...pressed.parentElement!.querySelectorAll('button')].map((one) => one.textContent?.replace(/Esc.*/, ''))).toEqual(['Stop', 'Export'])
    await press(button('Stop'))
    expect([signals[0].aborted, pressed.disabled]).toEqual([true, false])
  })

  it.each([
    [{}, 'Saved pictures.zip with 1 of 2 diagrams.', 1],
    [{ file: null, made: 0 }, 'Nothing was saved.', 0],
  ])('a run whose window is taken away stops, saves what is made and says so in the app: %j', async (more, said, saved) => {
    const signals = untilStopped(more)
    await open()
    await press(button('Export'))
    await act(async () => root.render(null))
    expect(signals[0].aborted).toBe(true)
    expect(useUI.getState().toasts.map(({ message }) => message)).toEqual([`The export stopped, because its window closed. ${said}`])
    expect(downloadBlob).toHaveBeenCalledTimes(saved)
  })

  it('offers what is open where there is no server: the page works, and it says why the pictures do not', async () => {
    await open({ from: 'tabs', because: 'no server', rows: [row('mill')] })
    expect([radio('One page').disabled, radio('A picture of each').disabled, radio('One picture of all').disabled]).toEqual([false, true, true])
    expect(says()).toContain(PICTURES_REST['no server'])
  })

  it('says why nothing was saved where the run ended', async () => {
    vi.mocked(makeSeveral).mockResolvedValue({ ...ALL_MADE, file: null, made: 0, ended: SEVERAL_SAYS.serverGone })
    await open()
    await press(button('Export'))
    expect(says()).toContain(`${SEVERAL_SAYS.serverGone} Nothing was saved.`)
    expect(downloadBlob).not.toHaveBeenCalled()
  })
})
