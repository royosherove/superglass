// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * The door of the simple UI's (UI-v2's) two lines (./leanFolder.ts): the folder is asked for once in a page,
 * the moment it is wanted; whoever draws by it draws again when the lines have come and has them only while
 * they are wanted; and where the folder does not come, every ask answers "no" and tells the switch's deed.
 * Every case is a page of its own, since the door asks once in a page: a fresh set of modules, React among
 * them, with the folder stood in for by two components and the deed's function by a count, laid anew for each.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const page = { asked: 0, fails: false, didNotCome: 0 }

/** A page as it starts, with one part of it that draws by the door: the two lines where it has them, else the classic top. */
async function freshPage() {
  vi.resetModules()
  vi.doMock('../ui/lean', async () => {
    page.asked += 1
    if (page.fails) throw new Error('The request failed')
    const { createElement } = await import('react')
    return { TopLine: () => createElement('p', null, 'the top line'), PlaceLine: () => createElement('p', null, 'the place line'), ToolLine: () => createElement('p', null, 'the tool line'), FootLine: () => createElement('p', null, 'the foot line'), SheetHead: () => createElement('p', null, 'the sheet’s head') }
  })
  vi.doMock('../commands/shellSwitch', () => ({ leanDidNotCome: () => void (page.didNotCome += 1) }))
  const [{ act, createElement }, { createRoot }, door] = await Promise.all([import('react'), import('react-dom/client'), import('./leanFolder')])
  const Drawn = ({ wanted }: { wanted: boolean }) => {
    const lines = door.useLeanLines(wanted)
    return lines ? createElement('div', null, createElement(lines.TopLine), createElement(lines.PlaceLine), createElement(lines.ToolLine), createElement(lines.FootLine), createElement(lines.SheetHead, { tab: 'design', viewName: '' })) : createElement('p', null, 'the classic top')
  }
  const holder = document.body.appendChild(document.createElement('div'))
  const root = createRoot(holder)
  const draw = (wanted: boolean) => act(async () => root.render(createElement(Drawn, { wanted })))
  /** Lets the request end, well or not, and whoever draws by it draw again. */
  const settled = () => act(async () => void (await door.leanAsked()))
  /** Lets a turn of the page end: what watches the page is told, and whoever draws by it draws again. */
  const turn = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))))
  return { door, draw, settled, turn, drawn: () => [...holder.querySelectorAll('p')].map((one) => one.textContent) }
}

beforeEach(() => {
  page.asked = 0
  page.fails = false
  page.didNotCome = 0
  document.body.replaceChildren()
})

afterEach(() => {
  vi.doUnmock('../ui/lean')
  vi.doUnmock('../commands/shellSwitch')
})

describe('the door of the simple UI’s two lines', () => {
  it('asks for the folder once, the moment it is wanted, and whoever draws by it draws again with the two lines; a second ask gets the first one’s answer and makes no second request', async () => {
    const { door, draw, settled, drawn } = await freshPage()
    expect(door.leanAsked()).toBeNull()
    await draw(true)
    expect(door.leanAsked()).not.toBeNull()
    await settled()
    expect([drawn(), page.asked]).toEqual([['the top line', 'the place line', 'the tool line', 'the foot line', 'the sheet’s head'], 1])
    await expect(door.fetchLean()).resolves.toBe(true)
    expect([page.asked, page.didNotCome]).toEqual([1, 0])
  })

  it('asks for nothing and answers nothing while the two lines are not wanted, at the page’s start in the classic UI either; and once they are no longer wanted it answers nothing at once, though they have come', async () => {
    const { door, draw, settled, drawn } = await freshPage()
    await draw(false)
    door.fetchLeanInUse()
    expect([drawn(), door.leanAsked(), page.asked]).toEqual([['the classic top'], null, 0])
    await draw(true)
    await settled()
    expect(drawn()).toEqual(['the top line', 'the place line', 'the tool line', 'the foot line', 'the sheet’s head'])
    await draw(false)
    expect([drawn(), page.asked]).toEqual([['the classic top'], 1])
  })

  it('answers “no” where the folder does not come and tells the switch’s deed; asked again in the same page it makes no second request, answers “no” and tells the deed again', async () => {
    page.fails = true
    const { door, draw, settled, drawn } = await freshPage()
    await draw(true)
    await settled()
    expect([drawn(), page.asked, page.didNotCome]).toEqual([['the classic top'], 1, 1])
    await expect(door.fetchLean()).resolves.toBe(false)
    expect([page.asked, page.didNotCome]).toEqual([1, 2])
  })

  const LINES = ['the top line', 'the place line', 'the tool line', 'the foot line', 'the sheet’s head']
  /** A control in a cell of the window as the kit marks one whose own menu is open. */
  function openMenuIn(cell: string): HTMLElement {
    const bar = document.body.appendChild(Object.assign(document.createElement('div'), { className: cell }))
    const control = bar.appendChild(document.createElement('button'))
    control.setAttribute('aria-haspopup', 'menu')
    control.setAttribute('aria-expanded', 'true')
    return control
  }

  it('holds the lines back while a menu of a classic bar is open as the folder comes, and hands them over when it closes: the top bar’s, the strip’s and the status bar’s alike; and when the bar leaves the page with its menu open', async () => {
    for (const cell of ['app__top', 'app__strip', 'app__status']) {
      const { door, draw, settled, turn, drawn } = await freshPage()
      const control = openMenuIn(cell)
      await draw(true)
      await settled()
      // The folder has come, and whoever asked is told so; the classic part stands on, with its open menu.
      await expect(door.fetchLean()).resolves.toBe(true)
      expect(drawn(), cell).toEqual(['the classic top'])
      control.setAttribute('aria-expanded', 'false')
      await turn()
      expect(drawn(), cell).toEqual(LINES)
      control.parentElement!.remove()
    }
    // A mode takes the bar away with its menu open: no menu of a classic bar is open any more.
    const { draw, settled, turn, drawn } = await freshPage()
    const control = openMenuIn('app__strip')
    await draw(true)
    await settled()
    expect(drawn()).toEqual(['the classic top'])
    control.parentElement!.remove()
    await turn()
    expect(drawn()).toEqual(LINES)
  })

  it('holds nothing back where no menu of a classic bar is open: a list that is open elsewhere in the window, and a part of a bar that is unfolded and names no list, let the lines come as the folder does (a guard)', async () => {
    const { draw, settled, drawn } = await freshPage()
    openMenuIn('app__side')
    const fold = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'app__strip' })).appendChild(document.createElement('button'))
    fold.setAttribute('aria-expanded', 'true')
    await draw(true)
    await settled()
    expect(drawn()).toEqual(LINES)
  })
})
