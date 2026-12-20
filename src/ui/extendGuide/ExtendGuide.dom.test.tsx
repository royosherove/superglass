// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { extendPrompt } from '../../api/extendPrompt'
import { connectFacts } from '../../api/testing/connectFacts'
import { registerAllCommands } from '../../commands/defs'
import { getCommand, runCommand } from '../../commands/registry'
import { registerBuiltInKinds } from '../../extend/builtInKinds'
import { examples } from '../../extend/exampleTable'
import { kinds } from '../../extend/kinds'
import { noteRow, registerNoteKind } from '../../extend/testKind'
import { PACK_WAY, ways } from '../../extend/ways'
import { NAME, TECH } from '../../name.mjs'
import { useUI } from '../../store/uiStore'
import { connect, useConnect } from '../connect/store'
import { COPY_PROMPT } from '../connect/words'
import { useExtendUi } from '../extend/open'
import { COPIED, NOT_COPIED } from '../kit/useCopy'
import { ExtendGuideDialog } from './ExtendGuideDialog'
import { EXTEND_GUIDE } from './guideCommand'
import { EXAMPLES, foundAt, pageSays } from './guideWords'

/** The dialog that says what a person can add of their own, drawn in a page. */

const realRects = HTMLElement.prototype.getClientRects
let host: HTMLDivElement
let root: Root
let opener: HTMLButtonElement
let clipboard: string[]

beforeAll(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // The body is a chunk of its own, loaded with its first use: here it is at hand before a test asks.
  await import('./ExtendGuideBody')
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
  // jsdom lays nothing out: everything on the page counts as seen, as the kit's `tabbables` asks.
  HTMLElement.prototype.getClientRects = function rects(this: HTMLElement) {
    return (this.isConnected ? [{}] : []) as unknown as DOMRectList
  }
})
afterAll(() => {
  HTMLElement.prototype.getClientRects = realRects
})

beforeEach(async () => {
  registerBuiltInKinds()
  useUI.setState({ appMode: 'factory', dialog: null })
  registerAllCommands()
  // No server is asked: what it says of itself is laid by a row, and a look is counted.
  vi.spyOn(connect, 'look').mockResolvedValue()
  useConnect.setState({ facts: null, known: true, checking: false })
  clipboard = []
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (written: string) => void clipboard.push(written) } })
  opener = document.body.appendChild(document.createElement('button'))
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => root.render(<ExtendGuideDialog />))
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  opener.remove()
  useUI.setState({ dialog: null })
  useConnect.setState({ facts: null })
  vi.restoreAllMocks()
})

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-extend-way]')]
const doors = () => rows().map((row) => row.querySelector<HTMLElement>('[data-extend-door]')!)
const copies = () => rows().map((row) => row.querySelector<HTMLElement>('[data-extend-copy]')!)
/** The title of the command that the row Pack leads to, as the registry says it: the tab's own rows spell it (../settings/commands.test.ts). */
const packsTitle = () => getCommand(PACK_WAY.door)!.title
const names = () => rows().map((row) => row.querySelector<HTMLElement>('[data-extend-opens]')!)
const opened = () => [...document.querySelectorAll<HTMLElement>('[data-extend-more]')]
const shown = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>('[data-extend-example]')].map((line) => [...line.children].map(text))
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
const press = async (el: Element) => act(async () => el.dispatchEvent(new MouseEvent('click', { bubbles: true })))
/** A press on the name of a row, and the turns in which the table of examples is read. */
const pressName = async (at: number) => {
  await press(names()[at])
  await act(async () => void (await examples()))
}
const openIt = async () => {
  opener.focus()
  await act(async () => void runCommand(EXTEND_GUIDE))
  // The lazy body: one turn of the loop for the chunk that is at hand.
  await act(async () => new Promise((done) => setTimeout(done, 0)))
}

describe('the dialog that says what a person can add', () => {
  it('is not in the page until it is asked for', () => {
    expect(dialog()).toBeNull()
    expect(document.querySelector('[data-extend-guide]')).toBeNull()
  })

  it('says its title and its two lines: what can be added, from the registry, and that none of it is code', async () => {
    await openIt()
    expect(text(dialog())).toContain(`Extend ${NAME.display}`)
    expect(text(dialog())).toContain(`Add your own packs, views, icon sets and rules. Each is data: ${NAME.display} runs no code from it.`)
  })

  it('has four rows, the pack first: each its name, which is a button, what it is, who makes it, one button to where it is added and one that copies', async () => {
    await openIt()
    expect(rows().map((row) => row.dataset.extendWay)).toEqual(['pack', 'view', 'icons', 'rule'])
    for (const [at, way] of ways().entries()) {
      const row = rows()[at]
      expect(text(row.querySelector('.xg__name')), way.id).toBe(way.name)
      expect(text(row.querySelector('.xg__about')), way.id).toBe(way.about)
      expect([...row.querySelectorAll('button')], way.id).toEqual([names()[at], doors()[at], copies()[at]])
    }
    expect(doors().map(text)).toEqual([packsTitle(), 'Extensions', 'Extensions', 'Extensions'])
    expect(doors().map((door) => door.getAttribute('aria-label'))).toEqual([`${packsTitle()}: Pack`, 'Extensions: View', 'Extensions: Icon set', 'Extensions: Rule'])
  })

  it('sends a person to the chat for a kind, with the sentence of the registry, and never for the pack', async () => {
    await openIt()
    const who = rows().map((row) => text(row.querySelector('.xg__who')))
    expect(who[0]).toBe('Ask an agent of your own that has a terminal, or make it by hand.')
    expect(text(rows()[0])).not.toMatch(/\bchat\b/i)
    expect(who.slice(1)).toEqual(kinds().map((kind) => `Ask in the chat: “${kind.ask}”`))
  })

  it('shows no text of a prompt, no steps, no examples and no list of what is installed until a row is opened: the buttons are the four names, the four doors, the four that copy, Close and the corner', async () => {
    await openIt()
    const buttons = [...dialog()!.querySelectorAll('button')].filter((button) => !names().includes(button)).map((button) => button.getAttribute('aria-label') ?? text(button))
    expect(buttons.filter((name) => !name.startsWith(`${packsTitle()}: `) && !/^(Close|Extensions: |Copy the prompt: )/.test(name))).toEqual([])
    expect(buttons).toHaveLength(10)
    expect(names().map(text)).toEqual(ways().map((way) => way.name))
    expect([opened(), document.querySelectorAll('[data-extend-example]').length]).toEqual([[], 0])
    for (const way of ways()) expect(text(dialog()), way.id).not.toContain(way.cannot)
    expect(dialog()!.querySelectorAll('input, textarea, select, a, pre, code, ol')).toHaveLength(0)
  })

  it('brings the row of a kind that is registered while it is open', async () => {
    await openIt()
    let back = () => {}
    await act(async () => void (back = registerNoteKind()))
    expect(rows().map((row) => row.dataset.extendWay)).toEqual(['pack', 'view', 'icons', 'rule', 'note'])
    expect(text(rows()[4].querySelector('.xg__who'))).toBe(`Ask in the chat: “${noteRow.ask}”`)
    expect(text(dialog())).toContain('Add your own packs, views, icon sets, rules and notes.')
    await act(async () => back())
    expect(rows()).toHaveLength(4)
  })

  it('says to a hearer that every row is closed when it opens, and closed again at the next opening', async () => {
    await openIt()
    expect(names().map((name) => name.getAttribute('aria-expanded'))).toEqual(['false', 'false', 'false', 'false'])
    // No label stands over the name, and nothing says a popup: the name folds a part of the page.
    expect(names().map((name) => [name.getAttribute('aria-label'), name.getAttribute('aria-haspopup'), name.parentElement?.tagName])).toEqual(ways().map(() => [null, null, 'H3']))
    await pressName(1)
    expect(names().map((name) => name.getAttribute('aria-expanded'))).toEqual(['false', 'true', 'false', 'false'])
    expect(opened().map((part) => [part.id, part.closest<HTMLElement>('[data-extend-way]')?.dataset.extendWay])).toEqual([[names()[1].getAttribute('aria-controls'), 'view']])
    await press(document.querySelector('.k-dialog__foot button')!)
    await openIt()
    expect(names().map((name) => name.getAttribute('aria-expanded'))).toEqual(['false', 'false', 'false', 'false'])
    expect(opened()).toEqual([])
  })

  it('opens a row to every example of the table of examples that is of its way: its name, what it shows, where it is found', async () => {
    const table = await examples()
    await openIt()
    for (const [at, way] of ways().entries()) {
      await pressName(at)
      const ofWay = table.filter((example) => example.way === way.id)
      expect(ofWay.length, way.id).toBeGreaterThan(0)
      expect(shown(rows()[at]), way.id).toEqual(ofWay.map((example) => [example.name, example.shows, foundAt(example)]))
      expect(text(rows()[at].querySelector('[data-extend-more] h4')), way.id).toBe(EXAMPLES)
    }
    // Each row opens by itself: the four stand open together.
    expect(opened()).toHaveLength(4)
  })

  it('names every example that the row of a kind answers, and says of one that the app offers where it is offered', async () => {
    await openIt()
    for (const [at, way] of ways().entries()) {
      if (way.whoMakes !== 'chat') continue
      await pressName(at)
      const listed = shown(rows()[at])
      const own = await way.examples()
      expect(own.length, way.id).toBeGreaterThan(0)
      for (const name of own) expect(listed.find((line) => line[0] === name)?.[2], `${way.id} ${name}`).toBe('In the app: File, Extensions, "Try an example".')
    }
    // A set that ships is found by its folder.
    expect(shown(rows()[2]).filter((line) => /^builtin\/[a-z0-9-]+\/iconSet in the folder of /.test(line[2])).length).toBeGreaterThan(0)
  })

  it('says where the files of the pack to copy are, and that the page of the skill shows each: no other row names a page', async () => {
    await openIt()
    for (const at of [0, 1, 2, 3]) await pressName(at)
    expect(shown(rows()[0]).map((line) => line[2])).toEqual([`examples/packs/hello in the folder of ${NAME.display}`])
    const pages = rows().map((row) => text(row.querySelector('[data-extend-page]')))
    expect(pages).toEqual([pageSays(PACK_WAY), '', '', ''])
    expect(pages[0]).toBe(`How to make one, file by file: extend.md of the ${NAME.display} skill, the part “A pack”.`)
  })

  it('ends an open row with the one line of what it cannot be', async () => {
    await openIt()
    for (const [at, way] of ways().entries()) {
      await pressName(at)
      expect(text(rows()[at].querySelector('[data-extend-more]')?.lastElementChild), way.id).toBe(way.cannot)
    }
  })

  it('names the examples of a kind that code registers, which no folder of the app lists, by their names alone', async () => {
    await openIt()
    let back = () => {}
    await act(async () => void (back = registerNoteKind()))
    await pressName(4)
    expect(shown(rows()[4])).toEqual((await noteRow.examples!()).map((example) => [example.name]))
    expect(text(rows()[4].querySelector('[data-extend-more]')?.lastElementChild)).toBe(ways()[4].cannot)
    await act(async () => back())
  })

  it('starts nothing from an open row: it adds no button, no link and no field; a second press closes it, the focus stays on the name and Escape still closes the dialog', async () => {
    await openIt()
    const before = dialog()!.querySelectorAll('button').length
    names()[2].focus()
    await pressName(2)
    expect(dialog()!.querySelectorAll('button')).toHaveLength(before)
    expect(dialog()!.querySelectorAll('input, textarea, select, a, pre, code, ol')).toHaveLength(0)
    expect([useUI.getState().dialog, document.activeElement === names()[2], clipboard]).toEqual(['extendGuide', true, []])
    await pressName(2)
    expect([names()[2].getAttribute('aria-expanded'), opened(), document.activeElement === names()[2]]).toEqual(['false', [], true])
    await pressName(2)
    await act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect([useUI.getState().dialog, dialog()]).toEqual([null, null])
  })

  it('opens File, Extensions from the row of a kind and Settings at its packs from the row of the pack: the dialog closes first', async () => {
    for (const [way, opens] of [['view', 'extensions'], ['icons', 'extensions'], ['rule', 'extensions'], ['pack', 'settings']] as const) {
      await openIt()
      await press(document.querySelector(`[data-extend-way="${way}"] [data-extend-door]`)!)
      expect(useUI.getState().dialog, way).toBe(opens)
      expect(document.querySelector('[data-extend-guide]'), way).toBeNull()
      await act(async () => useUI.getState().openDialog(null))
    }
    // The manager opens as its row of File opens it: with no file picker asked for.
    expect(useExtendUi.getState().pick).toBe(false)
  })

  it('copies from each row the three lines of that row, made of what the server says of itself: the button says so for a moment and keeps the focus', async () => {
    useConnect.setState({ facts: connectFacts() })
    await openIt()
    expect(copies().map(text)).toEqual(ways().map(() => COPY_PROMPT))
    expect(copies().map((copy) => copy.getAttribute('aria-label'))).toEqual(ways().map((way) => `${COPY_PROMPT}: ${way.name}`))
    for (const [at, way] of ways().entries()) {
      const copy = copies()[at]
      copy.focus()
      await press(copy)
      expect(clipboard[at], way.id).toBe(extendPrompt(way, connectFacts()))
      expect(clipboard[at].split('\n'), way.id).toHaveLength(3)
      // Its own words name it now: no label stands over them.
      expect([text(copy), copy.getAttribute('aria-label'), document.activeElement === copy], way.id).toEqual([COPIED, null, true])
    }
    expect(clipboard.join('\n')).not.toMatch(/--yes|--accept/)
    expect(rows()).toHaveLength(4)
    // The server was known of: nothing was asked.
    expect(connect.look).not.toHaveBeenCalled()
  })

  it('looks once for a server where none is known of, and copies the lines without an address until one answers', async () => {
    await openIt()
    expect(vi.mocked(connect.look).mock.calls).toEqual([[false]])
    await press(copies()[0])
    expect(clipboard).toEqual([extendPrompt(PACK_WAY, null)])
    await act(async () => useConnect.setState({ facts: connectFacts() }))
    await press(copies()[0])
    expect(clipboard[1]).toBe(extendPrompt(PACK_WAY, connectFacts()))
  })

  it('asks a server once where none is known of: no more while it stays open, and none after it is closed', async () => {
    vi.mocked(connect.look).mockRestore()
    const asked: string[] = []
    vi.stubGlobal('fetch', async (input: unknown) => {
      const address = String(input)
      asked.push(address)
      const body = address.startsWith('/api/health') ? { name: TECH.healthName.read[0], workspace: '/srv/diagrams' } : connectFacts()
      return { ok: true, status: 200, json: async () => body } as unknown as Response
    })
    vi.useFakeTimers()
    try {
      opener.focus()
      await act(async () => void runCommand(EXTEND_GUIDE))
      await act(async () => vi.advanceTimersByTimeAsync(0))
      expect(useConnect.getState().facts).toEqual(connectFacts())
      const atOpening = [...asked]
      expect(atOpening.map((address) => address.split('?')[0])).toEqual(['/api/health', '/api/connect'])
      await act(async () => vi.advanceTimersByTimeAsync(9000))
      await act(async () => useUI.getState().openDialog(null))
      await act(async () => vi.advanceTimersByTimeAsync(9000))
      expect(asked).toEqual(atOpening)
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  it('says that nothing was copied on a page that has no clipboard, as one read from another computer', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    await openIt()
    await press(copies()[1])
    expect(text(copies()[1])).toBe(NOT_COPIED.refused)
    expect(copies()[0].getAttribute('aria-label')).toBe(`${COPY_PROMPT}: ${PACK_WAY.name}`)
  })

  it('takes the focus when it opens; Close and Escape close it and give the focus back to where it was', async () => {
    await openIt()
    expect(dialog()!.contains(document.activeElement)).toBe(true)
    expect(text(document.activeElement)).toBe('Close')
    await press(document.activeElement!)
    expect([useUI.getState().dialog, dialog(), document.activeElement === opener]).toEqual([null, null, true])
    await openIt()
    await act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect([useUI.getState().dialog, dialog(), document.activeElement === opener]).toEqual([null, null, true])
  })
})
