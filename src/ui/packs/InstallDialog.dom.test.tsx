// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import InstallDialog from './InstallDialog'
import { openInstall, useInstallOpen } from './installOpen'
import { leave, useInstall } from './installStore'

/**
 * The dialog "Install packs from GitHub" as the app draws it, with the server stood in: what is asked and when,
 * what a list shows and lets a person tick, what an install sends, and what the dialog does with each answer.
 */

vi.mock('../../extend/packs/marked', () => ({ packsAreMarked: () => true }))

/** The look for the workspace's packs that raises the card: its own rows hold what it does. */
const start = vi.hoisted(() => ({ lookAtOnce: vi.fn() }))
vi.mock('../myShapes/start', () => start)

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

interface Sent {
  body: Record<string, unknown>
  signal: AbortSignal | null | undefined
}
let sent: Sent[] = []
/** What the stood-in server answers, in turn: a status and a body, a body that is no JSON, or nothing until `letGo`. */
type Answer = { status: number; body: unknown } | 'no json'
let answers: Answer[] = []
let held: Array<() => void> = []
let holds = false

let host: HTMLDivElement
let root: Root

/** The dialog where the tab draws it: while it stands. */
function Door() {
  return useInstallOpen((s) => s.open) ? <InstallDialog /> : null
}

const dialog = () => document.querySelector<HTMLElement>('.k-dialog.pack-install')
const field = () => dialog()!.querySelector<HTMLInputElement>('input[type="text"]')!
const footButtons = () => [...dialog()!.querySelectorAll<HTMLButtonElement>('.k-dialog__foot button')]
const foot = () => footButtons().map((one) => `${one.textContent}${one.getAttribute('aria-disabled') === 'true' ? ' (greyed)' : ''}`)
const button = (name: string) => footButtons().find((one) => one.textContent === name)!
const ticks = () => [...dialog()!.querySelectorAll<HTMLInputElement>('.pack-install__row input[type="checkbox"]')]
const rows = () => [...dialog()!.querySelectorAll('.pack-install__row')].map((row) => [...row.children].map((part) => part.textContent).join(' | '))
const said = (role: 'alert' | 'status') => [...dialog()!.querySelectorAll(`[role="${role}"] p`)].map((one) => one.textContent)
const chips = () => [...dialog()!.querySelectorAll('.k-namechip')].map((chip) => chip.textContent)
const settle = (): Promise<void> => act(async () => void (await new Promise((turn) => setTimeout(turn))))
const press = (el: HTMLElement): void => act(() => el.click())

function type(text: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), text)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const newLine = (): void => act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
/** Types an address and looks, and waits for what the server answers. */
async function looked(answer: Answer, address = 'octo/shapes/sets'): Promise<void> {
  answers.push(answer)
  type(address)
  newLine()
  await settle()
}
const letGo = async (): Promise<void> => {
  for (const go of held.splice(0)) go()
  await settle()
}

const card = (id: string, name: string, does: string, more: object = {}) => ({ id, name, about: '', release: '1.0.0', shapes: 2, icons: 3, samples: [], left: [], notes: [], faults: [], does, ...more })
const OWN = 'Superglass comes with a pack "c4" of its own, so this one is left out here.'
const FOUR = [card('new', 'New pack', 'install', { left: ['One picture is left: it is no SVG.'] }), card('old', 'Old pack', 'replace', { replaces: 'old' }), card('here', 'Here pack', 'same'), card('c4', 'C4', 'left-out', { why: OWN })]
const planOf = (packs: unknown[], said: string[] = []) => ({ status: 200, body: { from: 'github.com/octo/shapes@main', folder: 'sets', commit: 'c'.repeat(40), into: '/w/packs', said, notLookedAt: 0, packs, word: 'the-word-of-this-plan' } })
const did = (installed: string[], replaced: string[] = [], more: object = {}) => ({ from: 'github.com/octo/shapes@main', folder: 'sets', commit: 'c'.repeat(40), into: '/w/packs', installed, replaced: replaced.map((id) => ({ id, to: `/w/packs/.removed/${id}` })), notInstalled: [], ...more })
const refusal = (status: number, code: string, error: string) => ({ status, body: { error, code } })
/** What the route says of the pack that an install stopped at, here of a disk that refuses, and of each pack after it. */
const DISK_REFUSED = 'The disk refused to write it (EACCES).'
const NOT_TRIED = 'Not tried: the pack before it was not installed.'
const stoppedAt = (installed: string[], notInstalled: unknown[], error: unknown = DISK_REFUSED) => ({ status: 409, body: did(installed, [], { error, code: 'not-written', notInstalled }) })

beforeEach(() => {
  sent = []
  answers = []
  held = []
  holds = false
  start.lookAtOnce.mockClear()
  vi.stubGlobal('fetch', (_address: string, init: RequestInit = {}) => {
    sent.push({ body: JSON.parse(String(init.body)), signal: init.signal })
    const answer = answers.shift()
    if (answer === undefined) return Promise.reject(new TypeError('Failed to fetch'))
    const came = { status: answer === 'no json' ? 200 : answer.status, json: async () => (answer === 'no json' ? JSON.parse('<html>') : answer.body) }
    if (!holds) return Promise.resolve(came)
    return new Promise((resolve, refuse) => {
      held.push(() => resolve(came))
      init.signal?.addEventListener('abort', () => refuse(init.signal?.reason))
    })
  })
  useUI.setState({ dialog: 'settings' })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Door />))
  act(openInstall)
})

afterEach(async () => {
  // An install that a row left under way is answered here, so that no row begins inside the request of another.
  await letGo()
  act(leave)
  act(() => useInstall.setState(useInstall.getInitialState()))
  act(() => root.unmount())
  host.remove()
  useUI.setState({ dialog: null })
  vi.unstubAllGlobals()
})

describe('the dialog “Install packs from GitHub”', () => {
  it('opens empty with the keyboard in its field, one sentence under it and “Look” greyed until something is typed', () => {
    expect([document.activeElement === field(), field().value, dialog()!.querySelector('.pack-install__hint')?.textContent, foot()]).toEqual([true, '', 'Write owner/repo, or owner/repo/folder for one folder, or paste the address that GitHub shows.', ['Not now', 'Look (greyed)']])
    expect(field().getAttribute('aria-describedby')).toBe(dialog()!.querySelector('.pack-install__hint')?.id)
  })

  it('asks the server nothing while a person types, when the field is left and for a field of blanks; the key of a new line asks once, with the text less the blanks at its ends', async () => {
    press(button('Look'))
    type('   ')
    newLine()
    type('  octo/shapes/sets@main  ')
    act(() => button('Not now').focus())
    act(() => field().focus())
    expect(sent).toEqual([])
    holds = true
    answers.push(planOf([]))
    newLine()
    expect(sent.map(({ body }) => body)).toEqual([{ address: 'octo/shapes/sets@main' }])
  })

  it('says while the server looks that it looks and how long that can take; “Look” reads “Looking”, greyed and not switched off, and a second press asks nothing', async () => {
    holds = true
    answers.push(planOf(FOUR))
    type('octo/shapes/sets')
    press(button('Look'))
    expect([said('status'), foot(), button('Looking').disabled]).toEqual([['Looking on GitHub. This can take up to a minute.'], ['Not now', 'Looking (greyed)'], false])
    press(button('Looking'))
    newLine()
    expect(sent).toHaveLength(1)
    await letGo()
    expect([said('status'), foot()]).toEqual([[], ['Not now', 'Look', 'Install']])
  })

  it('names the repository alone over the list where the answer names no folder: the packs of a whole repository', async () => {
    const whole = planOf(FOUR)
    await looked({ ...whole, body: { ...whole.body, folder: '' } })
    expect([dialog()!.querySelector('.pack-install__from')?.textContent, dialog()!.querySelector('.pack-install__from code'), rows().length]).toEqual(['From github.com/octo/shapes@main:', null, FOUR.length])
  })

  it('lists a row for each pack in the order of the answer: one that would be installed is ticked, one that would replace a pack is not, and one that is installed already or left out has no tick box and says why', async () => {
    await looked(planOf(FOUR, ['One folder is no pack: “notes”.']))
    expect(dialog()!.querySelector('.pack-install__from')?.textContent).toBe('From github.com/octo/shapes@main, folder sets:')
    expect(rows()).toEqual([
      '“New pack” | 3 icons, 2 shapes | One picture is left: it is no SVG.',
      '“Old pack” | 3 icons, 2 shapes | Replaces the pack “old” in packs/. That one is moved to packs/.removed.',
      'Pack “Here pack” | 3 icons, 2 shapes | Installed already: nothing would change.',
      `Pack “C4” | 3 icons, 2 shapes | ${OWN}`,
    ])
    expect(ticks().map((tick) => [tick.closest('label')?.textContent, tick.checked])).toEqual([['“New pack”', true], ['“Old pack”', false]])
    expect([...dialog()!.querySelectorAll('.pack-install__says')].map((one) => one.textContent)).toEqual(['One folder is no pack: “notes”.'])
    expect(document.activeElement).toBe(ticks()[0])
  })

  it('puts the keyboard in the field where no row of the list can be ticked, and offers no “Install”', async () => {
    await looked(planOf([FOUR[2], FOUR[3]]))
    expect([document.activeElement === field(), foot()]).toEqual([true, ['Not now', 'Look']])
  })

  it('turns no tick at the key of a new line on a tick box, the key that looked: a pack that would replace one stays unticked and one that would be installed stays ticked; the blank key is left to the browser, which ticks with it', async () => {
    await looked(planOf([FOUR[1], FOUR[0]]))
    expect(document.activeElement).toBe(ticks()[0])
    /** A key pressed on an element; whether the browser may still do with it what it does by itself. */
    const key = (on: HTMLElement, name: string): boolean => {
      let left = true
      act(() => void (left = on.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))))
      return left
    }
    for (const tick of ticks()) key(tick, 'Enter')
    expect(ticks().map((tick) => tick.checked)).toEqual([false, true])
    expect([key(ticks()[0], ' '), sent.length, document.activeElement === ticks()[0]]).toEqual([true, 1, true])
  })

  it('sends at “Install” the word of the answer and the ticked packs as the answer said them, once; a replace only after a person ticked it, and nothing while no pack is ticked', async () => {
    await looked(planOf(FOUR))
    press(ticks()[0])
    expect(foot()).toEqual(['Not now', 'Look', 'Install (greyed)'])
    press(button('Install'))
    expect(sent).toHaveLength(1)
    press(ticks()[0])
    press(ticks()[1])
    holds = true
    answers.push({ status: 200, body: did(['new', 'old'], ['old']) })
    press(button('Install'))
    expect([said('status'), foot(), ticks().map((tick) => tick.disabled)]).toEqual([['Installing. This goes on if you close the dialog.'], ['Not now', 'Look (greyed)', 'Installing (greyed)'], [true, true]])
    press(button('Installing'))
    expect(sent.slice(1)).toEqual([{ body: { word: 'the-word-of-this-plan', write: [{ id: 'new', does: 'install' }, { id: 'old', does: 'replace' }] }, signal: undefined }])
  })

  it('after an install of a pack that is new looks at the workspace’s packs at once, and leaves: the dialog, then Settings', async () => {
    await looked(planOf(FOUR))
    answers.push({ status: 200, body: did(['new']) })
    press(button('Install'))
    await settle()
    expect([start.lookAtOnce.mock.calls.length, dialog(), useInstallOpen.getState().open, useUI.getState().dialog, useInstall.getState().plan]).toEqual([1, null, false, null, null])
  })

  it('after an install that only replaced packs stays, takes the list away and names the packs that were replaced; the workspace’s packs are looked at all the same', async () => {
    await looked(planOf([FOUR[1]]))
    press(ticks()[0])
    answers.push({ status: 200, body: did(['old'], ['old']) })
    press(button('Install'))
    await settle()
    expect([said('status'), rows(), foot(), start.lookAtOnce.mock.calls.length, useUI.getState().dialog]).toEqual([['Replaced the pack “Old pack”. The one that stood is in packs/.removed.'], [], ['Not now', 'Look'], 1, 'settings'])
  })

  it('after an install that stopped at a pack stays and says in its own sentence that it stopped and how many packs were installed and were not, then which, with the server’s sentence once, under the pack it is about', async () => {
    await looked(planOf([FOUR[0], card('two', 'Two', 'install'), card('three', 'Three', 'install')]))
    answers.push(stoppedAt(['new'], [{ id: 'two', why: DISK_REFUSED }, { id: 'three', why: NOT_TRIED }]))
    press(button('Install'))
    await settle()
    expect([said('alert'), said('status'), rows(), start.lookAtOnce.mock.calls.length]).toEqual([
      ['The install stopped: 1 pack was installed and 2 were not.'],
      ['Installed: “New pack”.', `Not installed: “Two”${DISK_REFUSED}`, `Not installed: “Three”${NOT_TRIED}`],
      [],
      1,
    ])
    expect(dialog()!.textContent!.split(DISK_REFUSED)).toHaveLength(2)
    expect(document.activeElement).toBe(field())
  })

  it('after an install that stopped at its first pack says that none was installed, and looks at no packs', async () => {
    await looked(planOf([card('one', 'One', 'install'), card('three', 'Three', 'install'), card('two', 'Two', 'left-out', { why: 'packs/ holds a file, a link or several folders under this name. Take them out of "packs" first.' })]))
    answers.push(stoppedAt([], [{ id: 'one', why: DISK_REFUSED }, { id: 'three', why: NOT_TRIED }]))
    press(button('Install'))
    await settle()
    expect([said('alert'), said('status'), start.lookAtOnce.mock.calls.length]).toEqual([['The install stopped: none of the 2 packs was installed.'], [`Not installed: “One”${DISK_REFUSED}`, `Not installed: “Three”${NOT_TRIED}`], 0])
    expect(dialog()!.textContent!.split(DISK_REFUSED)).toHaveLength(2)
  })

  it('after an install that stopped with a sentence that is no text leaves no empty paragraph and no empty line under a pack', async () => {
    await looked(planOf([card('two', 'Two', 'install')]))
    answers.push(stoppedAt([], [{ id: 'two', why: 7 }], { no: 'text' }))
    press(button('Install'))
    await settle()
    expect([said('alert'), said('status')]).toEqual([['The install stopped: the pack was not installed.'], ['Not installed: “Two”']])
    expect([...dialog()!.querySelectorAll('p, .pack-install__why')].filter((one) => one.textContent === '')).toEqual([])
  })

  it('is fed in these rows the sentences that the server says of an install that stopped', () => {
    expect(readFileSync('server/packInstall/write.ts', 'utf8')).toContain('const refusedByDisk = (what: string, code: string): string => `The disk refused to ${what} it (${code}).`')
    expect(readFileSync('server/packInstall/lookAddress.ts', 'utf8')).toContain(`export const NOT_TRIED = '${NOT_TRIED}'`)
  })

  it.each([
    ['not-shown', 'The list is no longer good. Look at the address again.'],
    ['not-as-shown', 'What an install would do has changed. Look at the address again.'],
  ])('after a %s says the server’s sentence, takes the list away and asks nothing by itself; “Look” asks again', async (code, error) => {
    await looked(planOf(FOUR))
    answers.push(refusal(409, code, error))
    press(button('Install'))
    await settle()
    expect([said('alert'), rows(), foot(), sent.length, start.lookAtOnce.mock.calls.length, field().value]).toEqual([[error], [], ['Not now', 'Look'], 2, 0, 'octo/shapes/sets'])
    answers.push(planOf([FOUR[0]]))
    press(button('Look'))
    await settle()
    expect([said('alert'), rows().length, sent[2].body]).toEqual([[], 1, { address: 'octo/shapes/sets' }])
  })

  it('after an install that was never answered says so, and how to see what was installed', async () => {
    await looked(planOf(FOUR))
    press(button('Install'))
    await settle()
    expect(said('alert')).toEqual(['The server did not answer. Try again.', 'Look at the address again to see what was installed.'])
  })

  it.each<[string, Answer, string, boolean]>([
    ['a text that is no address of a folder on GitHub marks the field', refusal(422, 'refused-address', 'This is not the address of a folder on GitHub.'), 'This is not the address of a folder on GitHub.', true],
    ['a repository that holds no pack marks nothing', refusal(502, 'no-pack', 'The repository holds no pack.'), 'The repository holds no pack.', false],
    ['another look under way marks nothing', refusal(409, 'busy', 'Another address is being looked at.'), 'Another address is being looked at.', false],
    ['too many looks mark nothing', refusal(429, 'too-many', 'That is 6 looks in a minute. Wait a little.'), 'That is 6 looks in a minute. Wait a little.', false],
    ['GitHub not reached marks nothing', refusal(502, 'not-reached', 'GitHub could not be reached.'), 'GitHub could not be reached.', false],
    ['an answer that is not the server’s is said in the page’s own sentence', 'no json', 'The server did not answer. Try again.', false],
  ])('says a refusal in the server’s own sentence under the field, which keeps what was typed and the keyboard: %s', async (_, answer, sentence, marked) => {
    await looked(answer, 'not an address')
    expect([said('alert'), field().value, field().getAttribute('aria-invalid') === 'true', document.activeElement === field(), rows()]).toEqual([[sentence], 'not an address', marked, true, []])
  })

  it('can be left while the server looks: the request is ended, what comes later changes nothing, and the dialog opened again is empty', async () => {
    holds = true
    answers.push(planOf(FOUR))
    type('octo/shapes/sets')
    newLine()
    press(button('Not now'))
    expect([dialog(), sent[0].signal?.aborted, useUI.getState().dialog]).toEqual([null, true, 'settings'])
    await letGo()
    act(openInstall)
    expect([field().value, said('status'), said('alert'), rows(), foot()]).toEqual(['', [], [], [], ['Not now', 'Look (greyed)']])
  })

  it('can be left while it installs: the install is not ended, the packs are looked at when it has answered, and Settings stays under the person’s hand', async () => {
    await looked(planOf(FOUR))
    holds = true
    answers.push({ status: 200, body: did(['new']) })
    press(button('Install'))
    press(button('Not now'))
    expect([dialog(), sent[1].signal]).toEqual([null, undefined])
    await letGo()
    expect([start.lookAtOnce.mock.calls.length, useUI.getState().dialog, useInstall.getState()]).toEqual([1, 'settings', { looking: false, installing: false, refusal: null, plan: null, ticked: new Set(), outcome: null }])
  })

  it('is left when Settings closes under it', () => {
    act(() => useUI.getState().openDialog(null))
    expect(useInstallOpen.getState().open).toBe(false)
  })

  it('lays a name, an id and every sentence of a stranger’s pack as text: no element, no attribute and no address is made of one, and each name is the whole text of one chip', async () => {
    const [less, greater] = [String.fromCodePoint(0x3c), String.fromCodePoint(0x3e)]
    const markup = `${less}img src=x onerror="window.hit=1"${greater}${less}script${greater}window.hit=1${less}/script${greater}`
    const link = `${less}a href="javascript:window.hit=1"${greater}Restart Superglass now${less}/a${greater}`
    const before = dialog()!.querySelectorAll('*').length
    const hostile = [card(link, markup, 'install', { left: [markup], about: markup }), card('old', link, 'replace', { replaces: markup }), card('here', 'Restart Superglass now', 'same'), card('out', markup, 'left-out', { why: link })]
    await looked({ status: 200, body: { ...planOf(hostile, [markup]).body, from: markup, folder: link } })
    const all = [...dialog()!.querySelectorAll('*')]
    expect(all.length).toBeGreaterThan(before)
    expect(dialog()!.querySelectorAll('img, script, a, iframe, object, embed, link, style, form').length).toBe(0)
    const attributes = all.flatMap((el) => [...el.attributes].map(({ value }) => value))
    expect(attributes.filter((value) => /onerror|javascript|Restart|script/i.test(value))).toEqual([])
    expect((window as { hit?: number }).hit).toBeUndefined()
    // A name of more than 40 characters is cut as My shapes cuts it; the one that reads as an order of the app stands whole in its chip.
    expect(chips().every((name) => name.length <= 40)).toBe(true)
    expect(chips()).toContain('Restart Superglass now')
    expect(dialog()!.textContent).toContain(markup)
  })
})
