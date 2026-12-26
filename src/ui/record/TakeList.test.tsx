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
import { closeTake, startTake, stopTake, useTake } from '../../record/takeSession'
import { answersAPage, doorHandsOut, doorRefuses, doorSays, folderStandIn, keepingSettled, neverAnswers, NO_FOLDER } from '../../record/takesKeptTestkit'
import { useTakesListed } from '../../record/takesListed'
import { refusal, stillTake, written } from '../../record/takeWrittenTestkit'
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
/** A folder that lists these takes and forgets by name; `read` is what it hands out of a take. */
const folderOf = (takes: Array<ReturnType<typeof kept>>, more: Record<string, unknown> = {}, read?: () => Response | Promise<Response>) => {
  const folder = folderStandIn({
    ...(read && { read }),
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
  it('shows the takes in the order of the folder, each with the name of its drawing, its day, its length, Play, Save again and Forget, and under them where they are kept; it is read anew at each opening', async () => {
    const folder = folderOf([kept(3, 'Kiln'), kept(2, 'Quarry'), kept(1, 'Depot')])
    await recordOn()
    await run()
    expect(rows()).toEqual([
      ['Kiln', day(3), '3:03', 'Play', 'Save again…', 'Forget'],
      ['Quarry', day(2), '2:02', 'Play', 'Save again…', 'Forget'],
      ['Depot', day(1), '1:01', 'Play', 'Save again…', 'Forget'],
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

describe('a kept recording from the list', () => {
  const bytesOf = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)
  /** The bytes of a kept take of the drawing that is on the stage. */
  const keptOfStage = (): Uint8Array<ArrayBuffer> => bytesOf(written(stillTake(useDoc.getState().doc)))
  const NO_RECORDING = '{"format":"a letter"}'
  const cornerSays = () => [...corner()!.querySelectorAll(':scope > button')].map((one) => one.textContent)
  const inHand = () => [useTake.getState().phase, useTake.getState().kept, useTake.getState().listed]
  const said = () => useUI.getState().toasts.map((toast) => toast.message)
  const greyed = (says: string) => button(says).getAttribute('aria-disabled')
  /** What a button of a row says at a rest of the pointer: the tip that came last, after one that the keyboard may hold open. */
  const reason = (says: string) => {
    act(() => void button(says).dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    act(() => void vi.advanceTimersByTime(1_000))
    const reads = [...document.querySelectorAll('[role="tooltip"]')].at(-1)?.textContent ?? null
    act(() => void button(says).dispatchEvent(new MouseEvent('pointerout', { bubbles: true })))
    return reads
  }
  const pressed = async (says: string): Promise<void> => {
    await run()
    press(says)
    await settled()
  }

  it('Play of a row asks one read, takes the take in hand as after Stop, with Close and without Discard, closes the list and plays the take on its drawing', async () => {
    const bytes = keptOfStage()
    const folder = folderOf([kept(1, 'Depot')], {}, () => doorHandsOut(bytes))
    await recordOn()
    await pressed('Play')
    expect([folder.at('read').map((one) => [one.method, one.take, one.hasBody]), list(), inHand()]).toEqual([[['POST', hex(1), false]], null, ['playing', hex(1), true]])
    act(() => stopTake())
    expect([inHand(), cornerSays()]).toEqual([['taken', hex(1), true], ['Play', 'Save…', 'Close']])
  })

  it('on another drawing the take comes into the hand and does not play: Play of the corner is greyed, and Save again opens no window', async () => {
    const bytes = keptOfStage()
    const folder = folderOf([kept(1, 'Depot')], {}, () => doorHandsOut(bytes))
    await recordOn()
    act(() => useDoc.getState().setDocument(createDocument('Quay')))
    await pressed('Play')
    expect([inHand(), list(), corner()!.querySelector('button')!.disabled]).toEqual([['taken', hex(1), true], null, true])
    await pressed('Save again…')
    expect([inHand(), list(), useUI.getState().dialog, folder.at('read').length]).toEqual([['taken', hex(1), true], null, null, 2])
  })

  it('Save again of a row takes the take in hand the same way and opens the Export window', async () => {
    const bytes = keptOfStage()
    const folder = folderOf([kept(1, 'Depot')], {}, () => doorHandsOut(bytes))
    await recordOn()
    await pressed('Save again…')
    expect([folder.at('read').length, list(), inHand(), useUI.getState().dialog]).toEqual([1, null, ['taken', hex(1), true], 'export'])
    act(() => useUI.getState().openDialog(null))
  })

  it('a take that was recorded, kept and closed plays again from the list', async () => {
    folderStandIn()
    await recordOn()
    act(() => startTake())
    clock = 900
    act(() => void frames.shift()?.(0))
    act(() => stopTake())
    await settled()
    const name = useTake.getState().kept
    act(() => closeTake())
    await pressed('Play')
    expect([name === null, inHand(), useTake.getState().take?.length]).toEqual([false, ['playing', name, true], 900])
  })

  it('a read that answers what is no recording says one sentence: nothing new is in hand, the kept take that was in hand stays, and the list stays open', async () => {
    const folder = folderOf([kept(1, 'Depot')], {}, () => doorHandsOut(bytesOf(NO_RECORDING)))
    await recordOn()
    const mine = stillTake(useDoc.getState().doc)
    act(() => useTake.setState({ phase: 'taken', take: mine, kept: hex(7) }))
    await pressed('Play')
    expect([said(), useTake.getState().take === mine, inHand(), list() !== null, folder.at('read').length]).toEqual([[refusal(NO_RECORDING)], true, ['taken', hex(7), false], true, 1])
  })

  it('a recording that its folder no longer keeps says so, and the list is read again', async () => {
    const folder = folderOf([kept(1, 'Depot')], {}, () => doorRefuses(404, 'no-take'))
    await recordOn()
    await pressed('Play')
    expect([said(), inHand(), folder.at('list').length]).toEqual([[TAKE_LIST.gone], ['idle', null, false], 3])
  })

  it('a recording that the folder does not hand out says that it could not be read', async () => {
    folderOf([kept(1, 'Depot')], {}, () => doorRefuses(409, 'busy'))
    await recordOn()
    await pressed('Play')
    expect([said(), inHand(), list() !== null]).toEqual([[TAKE_LIST.notOpened], ['idle', null, false], true])
  })

  it('with a take in hand that is not kept, and while a take is recorded, played or saved, Play and Save again of a row are greyed with what holds the hand, and ask nothing', async () => {
    const folder = folderOf([kept(1, 'Depot')])
    await recordOn()
    await run()
    vi.useFakeTimers()
    const take = stillTake(useDoc.getState().doc)
    const holds = [
      ['not-kept', { phase: 'taken', take, kept: null }],
      ['recording', { phase: 'recording', take: null, kept: null }],
      ['playing', { phase: 'playing', take, kept: hex(1) }],
      ['saving', { phase: 'saving', take, kept: hex(1) }],
    ] as const
    for (const [held, session] of holds) {
      act(() => useTake.setState(session))
      press('Play')
      press('Save again…')
      expect([held, greyed('Play'), reason('Play'), greyed('Save again…'), reason('Save again…')]).toEqual([held, 'true', TAKE_LIST.held[held], 'true', TAKE_LIST.held[held]])
    }
    act(() => useTake.setState({ phase: 'taken', take, kept: hex(1) }))
    expect([greyed('Play'), reason('Play'), greyed('Save again…'), folder.at('read').length, list() !== null]).toEqual([null, null, null, 0, true])
  })

  it('while a recording is read the rows are greyed and ask nothing more; closing the list ends the reading with one sentence, and nothing comes into the hand', async () => {
    const folder = folderOf([kept(2, 'Quarry'), kept(1, 'Depot')], {}, neverAnswers)
    await recordOn()
    await pressed('Play')
    press('Play', 1)
    press('Save again…')
    expect([greyed('Play'), button('Save again…', 1).getAttribute('aria-disabled'), folder.at('read').length]).toEqual(['true', 'true', 1])
    key('Escape')
    await settled()
    expect([list(), said(), inHand()]).toEqual([null, [TAKE_LIST.readEnded], ['idle', null, false]])
  })

  it('the tab Record going off ends a reading that is on its way', async () => {
    folderOf([kept(1, 'Depot')], {}, neverAnswers)
    await recordOn()
    await pressed('Play')
    act(() => useUI.setState({ record: false }))
    await settled()
    expect([said(), inHand(), useTakesListed.getState().reading]).toEqual([[TAKE_LIST.readEnded], ['idle', null, false], null])
  })
})
