// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { registerAllCommands } from '../../commands/defs'
import { commandUnavailable } from '../../commands/meta'
import { getCommand, shortcutLabel } from '../../commands/registry'
import { createDocument } from '../../model/defaults'
import { RECORDINGS_FOLDER } from '../../record/keptTakeBounds'
import { useTake } from '../../record/takeSession'
import { answersAPage, doorSays, folderStandIn, keepingSettled, NO_FOLDER } from '../../record/takesKeptTestkit'
import { useTakesListed } from '../../record/takesListed'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { BASIC_PLACE } from '../chrome/leanPlace'
import { moreList } from '../lean/moreRows'
import { TAKES_NO_PRESS_MS } from '../linked/firstMoment'
import { ModesOnStage } from '../modes/mount'
import { RECORDINGS_COMMAND, RECORDINGS_NEED_SERVER, RECORDINGS_WITH_RECORD } from '../modes/words'
import { RECORDINGS, TAKE_LIST } from './recordWords'

let page: ReturnType<typeof placeInPage>
let clock = 0
let frames: FrameRequestCallback[] = []

const hex = (n: number): string => n.toString(16).padStart(32, '0')
const kept = (n: number, name: string, more: Record<string, unknown> = {}) => ({ take: hex(n), name, made: `2031-05-1${n}T09:30:00.000Z`, ms: 61_000 * n, bytes: 2048, ...more })
/** A folder that lists these takes and forgets by name. */
const folderOf = (takes: Array<ReturnType<typeof kept>>, more: Record<string, unknown> = {}) => {
  const folder = folderStandIn({
    list: () => doorSays(200, { takes, passedOver: 0, more: false, ...more }),
    forget: () => {
      const asked = folder.at('forget').at(-1)?.take
      takes.splice(takes.findIndex((take) => take.take === asked), 1)
      return doorSays(200, { forgotten: asked })
    },
  })
  return folder
}

const corner = () => document.querySelector<HTMLElement>('.record-corner')
const list = () => document.querySelector<HTMLElement>('.take-list')
const rows = () => [...(list()?.querySelectorAll('li') ?? [])].map((row) => [...row.children].map((part) => part.textContent))
const lines = () => [...(list()?.querySelectorAll('p') ?? [])].map((line) => line.textContent)
const button = (says: string, at = 0) => [...(list()?.querySelectorAll('button') ?? [])].filter((one) => one.textContent === says)[at]
const press = (says: string, at = 0) => act(() => void button(says, at).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const key = (name: string, on: Element = document.activeElement ?? document.body) => act(() => void on.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
const settled = () => act(async () => void (await keepingSettled()))
const command = () => getCommand(RECORDINGS_COMMAND.command)!
const whyNot = () => commandUnavailable(RECORDINGS_COMMAND.command)
const run = async (): Promise<void> => {
  act(() => void command().run())
  await settled()
}
const inMore = (): number => moreList(BASIC_PLACE).filter((row) => 'label' in row && row.label === RECORDINGS).length
const day = (n: number): string => new Date(Date.UTC(2031, 4, 10 + n, 9, 30)).toLocaleDateString()
/** The tab Record on, the corner loaded and the folder asked. */
const recordOn = async (): Promise<void> => {
  act(() => useUI.setState({ record: true }))
  for (let turn = 0; turn < 50 && !corner(); turn += 1) await act(async () => void (await vi.dynamicImportSettled()))
  await settled()
}

beforeEach(async () => {
  // What a row before this one began has ended before the stand-in of this row stands.
  await keepingSettled()
  clock = 0
  frames = []
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  registerAllCommands()
  useDoc.getState().setDocument(applyOps(createDocument('Depot'), [{ op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' }]).doc)
  useUI.setState({ appMode: 'basic', record: false, presenting: false, exporting: false, showUI: true, viewMode: '2d', toasts: [] })
  page = placeInPage()
  act(() => page.root.render(<ModesOnStage />))
})

afterEach(() => {
  takeOutOfPage(page)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the way to the list of the kept recordings', () => {
  it('the command is greyed with its reason while the tab Record is off, and More has no row for it; with the tab on and a folder that answers it runs, and More has one row', async () => {
    const folder = folderOf([])
    expect([command().enabled?.(), whyNot(), inMore(), folder.asked.length]).toEqual([false, RECORDINGS_WITH_RECORD, 0, 0])
    await recordOn()
    expect([command().enabled?.(), inMore(), folder.at('list').length, shortcutLabel(RECORDINGS_COMMAND.command)]).toEqual([true, 1, 1, undefined])
    act(() => useUI.setState({ record: false }))
    expect([command().enabled?.(), inMore(), list()]).toEqual([false, 0, null])
  })

  it.each(NO_FOLDER)('no folder (%s): the command is greyed with its reason, More has no row, and nothing is said', async (_kind, answer) => {
    folderStandIn({ list: answer })
    await recordOn()
    expect([command().enabled?.(), whyNot(), inMore(), useUI.getState().toasts]).toEqual([false, RECORDINGS_NEED_SERVER, 0, []])
    await run()
    expect(list()).toBeNull()
  })
})

describe('the folder is asked once a page load', () => {
  const offAndOn = async (): Promise<void> => {
    act(() => useUI.setState({ record: false }))
    await recordOn()
  }

  it('the tab Record going on again asks nothing: of a folder that answered, and of a host of plain files', async () => {
    const folder = folderOf([])
    await recordOn()
    await offAndOn()
    expect([inMore(), command().enabled?.(), folder.asked.length]).toEqual([1, true, 1])
    const plain = folderStandIn({ list: answersAPage })
    await offAndOn()
    await offAndOn()
    expect([inMore(), command().enabled?.(), plain.asked.length]).toEqual([0, false, 1])
  })
})

describe('the list of the kept recordings', () => {
  it('shows the takes in the order of the folder, each with the name of its drawing, its day, its length and Forget, and under them where they are kept; it is read anew at each opening', async () => {
    const folder = folderOf([kept(3, 'Kiln'), kept(2, 'Quarry'), kept(1, 'Depot')])
    await recordOn()
    await run()
    expect(rows()).toEqual([
      ['Kiln', day(3), '3:03', 'Forget'],
      ['Quarry', day(2), '2:02', 'Forget'],
      ['Depot', day(1), '1:01', 'Forget'],
    ])
    expect([lines(), list()?.getAttribute('aria-label'), command().checked?.(), folder.at('list').length]).toEqual([[TAKE_LIST.where(RECORDINGS_FOLDER)], 'Recordings', true, 2])
  })

  it('with no take, one line says that a take is kept when Stop is pressed', async () => {
    folderOf([])
    await recordOn()
    await run()
    expect([rows(), lines()]).toEqual([[], [TAKE_LIST.none, TAKE_LIST.where(RECORDINGS_FOLDER)]])
  })

  it('Esc and a second run of the command close it, and the keyboard goes back to where it was', async () => {
    folderOf([kept(1, 'Depot')])
    await recordOn()
    const was = corner()!.querySelector('button')!
    was.focus()
    await run()
    expect([list() !== null, list()!.contains(document.activeElement)]).toEqual([true, true])
    key('Escape')
    expect([list(), document.activeElement === was]).toEqual([null, true])
    await run()
    await run()
    expect([list(), document.activeElement === was, useTakesListed.getState().open]).toEqual([null, true, false])
  })

  it('Forget asks in the row itself: Keep it holds the keyboard and keeps, as Esc does, with no forget sent; Forget it takes no press in its first moment, then sends one forget, and the row is gone', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const settledByTimers = () => act(async () => void (await vi.advanceTimersByTimeAsync(5)))
    const folder = folderOf([kept(2, 'Quarry'), kept(1, 'Depot')])
    act(() => useUI.setState({ record: true }))
    for (let turn = 0; turn < 50 && !corner(); turn += 1) await act(async () => void (await vi.dynamicImportSettled()))
    await settledByTimers()
    act(() => void command().run())
    await settledByTimers()
    press('Forget', 1)
    expect([rows()[1], document.activeElement?.textContent, rows()[0].at(-1)]).toEqual([['Depot', 'Forget it', 'Keep it'], 'Keep it', 'Forget'])
    press('Keep it')
    press('Forget', 1)
    key('Escape')
    expect([rows()[1].at(-1), list() !== null, folder.at('forget').length]).toEqual(['Forget', true, 0])
    press('Forget', 1)
    press('Forget it')
    await settledByTimers()
    expect([folder.at('forget').length, rows().length]).toEqual([0, 2])
    await act(async () => void (await vi.advanceTimersByTimeAsync(TAKES_NO_PRESS_MS)))
    press('Forget it')
    await settledByTimers()
    expect([folder.at('forget').map((one) => one.take), rows().map((row) => row[0]), list()!.contains(document.activeElement)]).toEqual([[hex(1)], ['Quarry'], true])
  })

  it('forgetting the take that is in hand puts it out of hand', async () => {
    const folder = folderStandIn()
    await recordOn()
    act(() => void corner()!.querySelector('button')!.click())
    act(() => useDoc.getState().apply((draft) => void (draft.nodes.crane.position.x += 3)))
    act(() => {
      clock = 1_400
      frames.shift()?.(0)
    })
    act(() => void corner()!.querySelector('button')!.click())
    await settled()
    const [name] = folder.kept.keys()
    expect([useTake.getState().phase, useTake.getState().kept]).toEqual(['taken', name])
    await run()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    press('Forget')
    await act(async () => void (await vi.advanceTimersByTimeAsync(TAKES_NO_PRESS_MS)))
    press('Forget it')
    await act(async () => void (await vi.advanceTimersByTimeAsync(5)))
    expect([useTake.getState().phase, useTake.getState().take, folder.kept.size, rows()]).toEqual(['idle', null, 0, []])
  })

  it('a name of a stranger is drawn as text inside an element that keeps its reading order to itself, and stands in no attribute, title or address', async () => {
    const markup = String.fromCodePoint(60, 105, 109, 103, 32, 115, 114, 99, 61, 120, 62)
    folderOf([kept(2, markup), kept(1, '')])
    const [title, address] = [document.title, location.href]
    await recordOn()
    await run()
    const names = [...list()!.querySelectorAll('li > :first-child')]
    expect(names.map((name) => [name.tagName, name.textContent, name.children.length])).toEqual([
      ['BDI', markup, 0],
      ['BDI', TAKE_LIST.untitled, 0],
    ])
    const attributes = [...list()!.querySelectorAll('*')].flatMap((element) => [...element.attributes].map((attribute) => attribute.value))
    expect([list()!.querySelector('img'), attributes.filter((value) => value.includes('img')), document.title === title, location.href === address]).toEqual([null, [], true, true])
  })

  it('says under the rows how many files of the folder are no recordings and that they are removed by hand, without a number where the folder holds more than was looked at, and of one file in the singular', async () => {
    const takes = [kept(1, 'Depot')]
    const more = { passedOver: 3, more: false }
    folderOf(takes, more)
    await recordOn()
    await run()
    expect(lines()).toEqual(['3 files in that folder are not recordings. Remove them by hand in that folder.', TAKE_LIST.where(RECORDINGS_FOLDER)])
    for (const passedOver of [0, 1, 9_000]) {
      Object.assign(more, { passedOver, more: true })
      await run()
      await run()
      expect(lines()[0]).toBe('Files in that folder are not recordings. Remove them by hand in that folder.')
    }
    Object.assign(more, { passedOver: 1, more: false })
    await run()
    await run()
    expect(lines()[0]).toBe('1 file in that folder is not a recording. Remove it by hand in that folder.')
  })

  it('hangs from the corner without a place in its flow, so the height that the column of the top right reads stays what it was', () => {
    const sheet = readFileSync('src/ui/record/takeList.css', 'utf8')
    expect(/\.take-list \{\n {2}position: absolute;\n {2}top: calc\(100% \+ var\(--sp-1\)\);/.test(sheet)).toBe(true)
  })
})
