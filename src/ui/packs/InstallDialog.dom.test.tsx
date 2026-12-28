// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawableConcepts } from '../../art/grammar'
import { registerBuiltInKinds } from '../../extend/builtInKinds'
import blueprint from '../../extend/icons/examples/blueprint.superglass-ext.json'
import withImage from '../../extend/icons/examples/hostile/image.superglass-ext.json'
import withScript from '../../extend/icons/examples/hostile/script-element.superglass-ext.json'
import { kindOf, registerKind } from '../../extend/kinds'
import { CARD_SAYS } from '../../extend/packs/card'
import { NAME_SHOWS_NOTHING } from '../../extend/packs/whatDraws'
import { kindsWithRow } from '../../extend/ways'
import { useUI } from '../../store/uiStore'
import InstallDialog from './InstallDialog'
import { openInstall, openInstallWith, useInstallOpen } from './installOpen'
import { leave, useInstall } from './installStore'
import { ADDED_AT_ONCE, alsoAdd, MEMBERS, MEMBERS_IN_PACK, MEMBERS_SAY, RULE_CHECKS_ALL, SAME, STANDS_ALREADY } from './installWords'
import { keptInFewWords } from './keptInFewWords'

/**
 * The dialog "Install packs from GitHub" as the app draws it, with the server stood in: what is asked and when,
 * what a list shows and lets a person tick, what an install sends, and what the dialog does with each answer.
 */

vi.mock('../../extend/packs/marked', () => ({ packsAreMarked: () => true }))

/** The look for the workspace's packs that raises the card: its own rows hold what it does. */
const start = vi.hoisted(() => ({ lookAtOnce: vi.fn() }))
vi.mock('../myShapes/start', () => start)
/** The tab’s reading of what the workspace holds of views and rules. */
const shelf = vi.hoisted(() => ({ readTheWorkspace: vi.fn(() => Promise.resolve(true)) }))
vi.mock('../../extend/start', () => shelf)

/**
 * The reader of a pack's picture stood in: it keeps each text that it is handed and how many places of samples
 * the page held then, makes one artwork of its own of every text but one that says "refused" or "breaks", and
 * waits from the picture at `heldFrom` on until a row lets it go.
 */
const importer = vi.hoisted(() => ({ handed: [] as string[], placesThen: [] as number[], heldFrom: Infinity, release: [] as Array<() => void> }))
vi.mock('../../art/importSvg', async (original) => ({
  ...(await original<typeof import('../../art/importSvg')>()),
  importSvgArtwork: async (text: string) => {
    importer.placesThen.push(document.querySelectorAll('.pack-install__sample').length)
    if (importer.handed.push(text) > importer.heldFrom) await new Promise<void>((go) => importer.release.push(go))
    if (text.includes('breaks')) throw new Error('the importer broke')
    return text.includes('refused') ? null : { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#1c7ed6"/></svg>', problems: [] }
  },
}))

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
/** The window laid anew by `open`, at a moment of the page's clock that the row names. */
function laidAt(came: number, open: () => void): void {
  press(button('Not now'))
  const clock = vi.spyOn(performance, 'now').mockReturnValue(came)
  act(open)
  clock.mockRestore()
}
/** A click of the pointer as a browser sends it: its count in its run of clicks, and its time on the page's clock. */
function clicked(el: HTMLElement, count: number, at: number): void {
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, detail: count })
  Object.defineProperty(click, 'timeStamp', { value: at })
  act(() => void el.dispatchEvent(click))
}

function type(text: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), text)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const newLine = (): void => act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
/** The key of a new line as a keyboard sends it again while it is held down, at the element that has the keyboard: so many times, each with its answer awaited. */
async function newLineHeld(times: number): Promise<void> {
  for (let repeats = 0; repeats < times; repeats += 1) {
    act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })))
    await settle()
  }
}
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
  shelf.readTheWorkspace.mockClear()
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
      '“New pack” | 3 pictures, 2 shapes | One picture is left: it is no SVG.',
      '“Old pack” | 3 pictures, 2 shapes | Replaces the pack “old” in packs/. That one is moved to packs/.removed.',
      'Pack “Here pack” | 3 pictures, 2 shapes | Installed already: nothing would change.',
      `Pack “C4” | 3 pictures, 2 shapes | ${OWN}`,
    ])
    expect(ticks().map((tick) => [tick.closest('label')?.textContent, tick.checked])).toEqual([['“New pack”', true], ['“Old pack”', false]])
    expect([...dialog()!.querySelectorAll('.pack-install__says')].map((one) => one.textContent)).toEqual(['One folder is no pack: “notes”.'])
    expect(document.activeElement).toBe(ticks()[0])
  })

  it('says the icon set of a pack last in what the pack brings; and under it, of a pack that an install would write, what the set holds and that it changes no drawing until it is chosen', async () => {
    const SET = '12 pictures of its own, 342 from its grammar.'
    await looked(planOf([card('look', 'Look pack', 'install', { iconSet: SET }), card('plain', 'Plain pack', 'install'), card('here', 'Here pack', 'same', { iconSet: SET })]))
    expect(rows()).toEqual([
      `“Look pack” | 3 pictures, 2 shapes, an icon set | Icon set: ${SET} It changes no drawing until you choose it.`,
      '“Plain pack” | 3 pictures, 2 shapes',
      'Pack “Here pack” | 3 pictures, 2 shapes, an icon set | Installed already: nothing would change.',
    ])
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
    expect([said('status'), rows(), foot(), start.lookAtOnce.mock.calls.length, useUI.getState().dialog]).toEqual([['Replaced the pack “Old pack”. The one that stood is in packs/.removed.'], [], ['Close', 'Look'], 1, 'settings'])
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

  it('counts each install that wrote a pack, for the tab “Packs” to ask for its list again: one that replaced a pack and one that stopped after a pack count one each, one that stopped at its first pack none', async () => {
    const wrote = (): number => useInstallOpen.getState().wrote
    const before = wrote()
    await looked(planOf([card('one', 'One', 'install'), card('two', 'Two', 'install')]))
    answers.push(stoppedAt([], [{ id: 'one', why: DISK_REFUSED }, { id: 'two', why: NOT_TRIED }]))
    press(button('Install'))
    await settle()
    expect(wrote() - before).toBe(0)

    await looked(planOf([card('one', 'One', 'install'), card('two', 'Two', 'install')]))
    answers.push(stoppedAt(['one'], [{ id: 'two', why: DISK_REFUSED }]))
    press(button('Install'))
    await settle()
    expect(wrote() - before).toBe(1)

    await looked(planOf([card('old', 'Old pack', 'replace', { replaces: 'old' })]))
    press(ticks()[0])
    answers.push({ status: 200, body: did(['old'], ['old']) })
    press(button('Install'))
    await settle()
    expect(wrote() - before).toBe(2)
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

  it('shows a sentence of 400 letters whole under the field, and cuts one of 401 at the sign of a cut; the field is not marked', async () => {
    const CUT = String.fromCharCode(0x2026)
    const whole = 'r'.repeat(400)
    await looked(refusal(502, 'no-pack', whole), 'not an address')
    expect([said('alert'), field().getAttribute('aria-invalid') === 'true']).toEqual([[whole], false])
    await looked(refusal(502, 'no-pack', `${whole}s`), 'not an address')
    const [cut] = said('alert')
    expect([cut.length, cut.endsWith(CUT), cut.includes('s'), field().getAttribute('aria-invalid') === 'true']).toEqual([400, true, false, false])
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
    expect([start.lookAtOnce.mock.calls.length, useUI.getState().dialog, useInstall.getState()]).toEqual([1, 'settings', { looking: false, installing: false, refusal: null, plan: null, ticked: new Set(), addsOf: new Set(), outcome: null }])
  })

  it('opened with an address begins with it in its field, the keyboard there and “Look” not greyed, and has asked the server nothing; the key of a new line asks once, for that address', async () => {
    press(button('Not now'))
    act(() => openInstallWith('tidewater-labs/lantern-shapes/sets/harbour@release/2.4'))
    expect([document.activeElement === field(), field().value, foot(), sent.length]).toEqual([true, 'tidewater-labs/lantern-shapes/sets/harbour@release/2.4', ['Not now', 'Look'], 0])
    answers.push(planOf(FOUR))
    newLine()
    await settle()
    expect(sent.map(({ body }) => body)).toEqual([{ address: 'tidewater-labs/lantern-shapes/sets/harbour@release/2.4' }])
  })

  it('looks at nothing while the key of a new line is held down: opened with an address, six repeats of the key ask nothing; the key pressed anew asks once, and six repeats of that press ask nothing more where no row can be ticked', async () => {
    press(button('Not now'))
    act(() => openInstallWith('tidewater-labs/lantern-shapes/sets/harbour@release/2.4'))
    await newLineHeld(6)
    expect(sent).toEqual([])
    answers.push(planOf([FOUR[2], FOUR[3]]))
    newLine()
    await settle()
    expect([sent.length, document.activeElement === field()]).toEqual([1, true])
    await newLineHeld(6)
    expect(sent.length).toBe(1)
  })

  it('looks once for a typed address however long the key is held: with the keyboard back in the field after a refusal, six repeats ask nothing more', async () => {
    await looked(refusal(502, 'no-pack', 'The repository holds no pack.'))
    expect(document.activeElement).toBe(field())
    await newLineHeld(6)
    expect(sent.length).toBe(1)
  })

  it('installs nothing at a held key: the repeats that follow a look land on the first tick box of the list, turn no tick and send no install', async () => {
    await looked(planOf([FOUR[1], FOUR[0]]))
    await newLineHeld(6)
    expect([document.activeElement === ticks()[0], ticks().map((tick) => tick.checked), sent.map(({ body }) => Object.keys(body))]).toEqual([true, [false, true], [['address']]])
  })

  const LANTERN = 'tidewater-labs/lantern-shapes/sets/harbour@release/2.4'
  /** Each click on “Look” as [its count in its run of clicks, milliseconds after the window came]. */
  it.each<[string, Array<[number, number]>, number]>([
    ['the second click of a double click asks nothing', [[2, 90]], 0],
    ['the second click of a double click that comes late asks nothing', [[2, 900]], 0],
    ['the second and the third click of a triple click ask nothing', [[2, 90], [3, 180]], 0],
    ['a first click 120 ms after the window came asks nothing', [[1, 120]], 0],
    ['a first click 500 ms after the window came asks nothing', [[1, 500]], 0],
    ['a first click 501 ms after the window came asks once', [[1, 501]], 1],
    ['a first click 650 ms after the window came asks once', [[1, 650]], 1],
    ['a first click 700 ms after the window came asks once, and the second click of its double click nothing more', [[1, 700], [2, 790]], 1],
  ])('opened with an address, the pointer on “Look”: %s', async (_says, clicks, asks) => {
    laidAt(4_000, () => openInstallWith(LANTERN))
    for (let times = 0; times < asks; times += 1) answers.push(planOf([FOUR[2], FOUR[3]]))
    for (const [count, after] of clicks) {
      clicked(button('Look'), count, 4_000 + after)
      await settle()
    }
    expect([sent.map(({ body }) => body), field().value]).toEqual([Array.from({ length: asks }, () => ({ address: LANTERN })), LANTERN])
  })

  it('opened with an address, the keyboard on “Look” asks at once: a press with no count of clicks, at the moment the window came', async () => {
    laidAt(4_000, () => openInstallWith(LANTERN))
    answers.push(planOf([FOUR[2], FOUR[3]]))
    clicked(button('Look'), 0, 4_000)
    await settle()
    expect(sent.map(({ body }) => body)).toEqual([{ address: LANTERN }])
  })

  it('opened without an address, “Look” takes the pointer the same way: with an address typed, the second click of a double click and a first click in the first half second ask nothing; a first click after it asks once', async () => {
    laidAt(4_000, openInstall)
    type('octo/shapes/sets')
    clicked(button('Look'), 2, 4_090)
    clicked(button('Look'), 1, 4_300)
    expect(sent).toEqual([])
    answers.push(planOf(FOUR))
    clicked(button('Look'), 1, 4_650)
    await settle()
    expect(sent.map(({ body }) => body)).toEqual([{ address: 'octo/shapes/sets' }])
  })

  it('keeps that address only while it stands: left, the state holds none, and opened again without one it is empty', () => {
    press(button('Not now'))
    act(() => openInstallWith('tidewater-labs/lantern-shapes@next'))
    press(button('Not now'))
    expect(useInstallOpen.getState()).toMatchObject({ open: false, address: '' })
    act(() => openInstallWith('tidewater-labs/lantern-shapes@next'))
    act(() => useUI.getState().openDialog(null))
    expect(useInstallOpen.getState()).toMatchObject({ open: false, address: '' })
    act(() => useUI.getState().openDialog('settings'))
    // A button hands its press to the opening: the press is not taken for an address.
    act(() => (openInstall as (press: unknown) => void)({ type: 'click' }))
    expect([field().value, foot()]).toEqual(['', ['Not now', 'Look (greyed)']])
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

describe('the samples of a pack in the list of the dialog', () => {
  const shape = (name: string, fill?: string): string => JSON.stringify({ name, hint: 'A hint', group: 'Architecture', kind: 'cylinder', ...(fill && { style: { fill } }) })
  const QUEUE = { id: 'queue', shape: shape('Queue', '#8e47ff'), picture: 'the picture of queue' }
  const ROUTER = { id: 'router', picture: 'the picture of router' }
  const sampled = (id: string, does: string, sampleFiles: unknown[]) => card(id, `${id} pack`, does, { sampleFiles, ...(does === 'replace' && { replaces: id }) })
  const row = (at: number): Element => dialog()!.querySelectorAll('.pack-install__row')[at]
  const places = (at: number): Element[] => [...row(at).querySelectorAll('.pack-install__sample')]
  const drawn = (at: number): string[] => places(at).map((place) => (place.querySelector('.art-icon') ? 'picture' : place.querySelector('svg') ? 'outline' : 'plain'))
  const aFew = async (): Promise<void> => {
    for (let turn = 0; turn < 5; turn++) await settle()
  }
  /** Lets the importer go on and gives every picture that waits its turn. */
  const allRead = async (): Promise<void> => {
    importer.heldFrom = Infinity
    for (const go of importer.release.splice(0)) go()
    for (let turn = 0; turn < 30; turn++) await settle()
  }
  const nothingDrawnIsKept = async (): Promise<boolean> => (await import('./samplesDrawn')).useSamplesDrawn.getState().drawn.size === 0

  beforeEach(() => {
    Object.assign(importer, { handed: [], placesThen: [], heldFrom: Infinity, release: [] })
  })

  it('draws one line of the samples of a pack after what it brings, in each row that has a tick box, ticked or not: first the outline of each shape, or a plain place where a sample has no shape, then its picture; a row without a tick box draws none whatever the answer holds, and a pack that brings no sample has no line', async () => {
    importer.heldFrom = 0
    await looked(planOf([sampled('new', 'install', [QUEUE, ROUTER]), sampled('old', 'replace', [QUEUE]), sampled('here', 'same', [QUEUE]), card('bare', 'Bare pack', 'install')]))
    await aFew()
    expect([0, 1, 2, 3].map((at) => row(at).querySelectorAll('.pack-install__samples').length)).toEqual([1, 1, 0, 0])
    expect(row(1).querySelector('.pack-install__brings')!.nextElementSibling!.className).toBe('pack-install__samples')
    expect([drawn(0), drawn(1), ticks().map((one) => one.checked)]).toEqual([['outline', 'plain'], ['outline'], [true, false, true]])
    await allRead()
    expect([drawn(0), drawn(1)]).toEqual([['picture', 'picture'], ['picture']])
    expect(importer.handed).toEqual(['the picture of queue', 'the picture of router', 'the picture of queue'])
  })

  it('reads no picture before the rows stand; when the pictures come the words of the rows, the ticks and the keyboard are as they were, and a tick starts no reading and changes no line', async () => {
    importer.heldFrom = 0
    await looked(planOf([sampled('new', 'install', [QUEUE, ROUTER]), sampled('old', 'replace', [QUEUE])]))
    await aFew()
    const stands = () => [rows(), ticks().map((one) => one.checked), document.activeElement === ticks()[0]]
    const before = stands()
    expect(importer.placesThen).toEqual([3])
    await allRead()
    expect(stands()).toEqual(before)
    press(ticks()[1])
    await allRead()
    expect([importer.handed.length, drawn(0), drawn(1), ticks().map((one) => one.checked)]).toEqual([3, ['picture', 'picture'], ['picture'], [true, true]])
  })

  it('draws of each sample what is read of it: its picture where the importer made one; else the outline of its shape, in its colour where its file says one; and a plain place where it has no shape and no picture', async () => {
    const files = [
      { id: 'honest', shape: shape('Honest', '#8e47ff'), picture: 'an honest picture' },
      { id: 'refused', shape: shape('Refused', '#8e47ff'), picture: 'a refused picture' },
      { id: 'breaks', shape: shape('Breaks'), picture: 'a picture that breaks' },
      { id: 'no-picture', shape: shape('No picture') },
      { id: 'not-taken', shape: '{ "kind": "no such kind" }', picture: 'an honest picture beside a file that is not taken' },
      { id: 'alone' },
    ]
    await looked(planOf([sampled('new', 'install', files)]))
    await allRead()
    expect(drawn(0)).toEqual(['picture', 'outline', 'outline', 'outline', 'picture', 'plain'])
    const [, refused, breaks, , , alone] = places(0)
    expect([refused.innerHTML.includes('#8e47ff'), breaks.innerHTML.includes('#8e47ff'), breaks.innerHTML.includes('currentColor'), alone.innerHTML]).toEqual([true, false, true, ''])
  })

  it('names each picture for a listener by what its sample is called, as text: the name of its shape, else its id, cut as the name of a pack is; the line is a group named “Samples”; a sample of whose name nothing shows is hidden from a listener; no picture takes the keyboard', async () => {
    const [less, greater] = [String.fromCodePoint(0x3c), String.fromCodePoint(0x3e)]
    const markup = `${less}img src=x onerror="window.hit=1"${greater}`
    const turned = `${String.fromCodePoint(0x202e)}Turned${String.fromCodePoint(0x2066)}`
    const files = [{ id: 'queue', shape: shape('Queue') }, { id: markup }, { id: 'turned', shape: shape(turned) }, { id: 'n'.repeat(60) }, { id: String.fromCodePoint(0x200b, 0x2800) }]
    await looked(planOf([sampled('new', 'install', files)]))
    await allRead()
    const line = row(0).querySelector('.pack-install__samples')!
    expect([line.getAttribute('role'), line.getAttribute('aria-label')]).toEqual(['group', 'Samples'])
    expect(places(0).map((place) => [place.getAttribute('role'), place.getAttribute('aria-label'), place.getAttribute('aria-hidden')])).toEqual([
      ['img', 'Queue', null],
      ['img', markup, null],
      ['img', 'Turned', null],
      ['img', `${'n'.repeat(39)}…`, null],
      [null, null, 'true'],
    ])
    expect(dialog()!.querySelectorAll('img, image, script, a, iframe, object, embed, link, style, form, foreignObject').length).toBe(0)
    expect((window as { hit?: number }).hit).toBeUndefined()
    expect(line.querySelectorAll('[tabindex], button, input').length).toBe(0)
  })

  it('lets every text that waits go when the dialog is left: no further picture is read, nothing drawn is kept, and the store holds no text of a picture', async () => {
    importer.heldFrom = 1
    await looked(planOf([sampled('new', 'install', [QUEUE, ROUTER, { id: 'third', picture: 'the picture of third' }])]))
    await aFew()
    expect([importer.handed.length, drawn(0), JSON.stringify(useInstall.getState()).includes('the picture of')]).toEqual([2, ['picture', 'plain', 'plain'], false])
    press(button('Not now'))
    await allRead()
    expect([importer.handed.length, await nothingDrawnIsKept()]).toEqual([2, true])
  })

  it('starts anew at a second “Look”: what waited of the first list is let go, and a picture of it that is read late is laid nowhere', async () => {
    importer.heldFrom = 0
    await looked(planOf([sampled('new', 'install', [QUEUE, ROUTER])]))
    await aFew()
    await looked(planOf([sampled('next', 'install', [{ id: 'only', picture: 'the picture of only' }, { id: 'bare' }])]), 'octo/other')
    await aFew()
    await allRead()
    expect([importer.handed, drawn(0)]).toEqual([['the picture of queue', 'the picture of only'], ['picture', 'plain']])
  })

  it('lets them go at “Install”: the pictures that were read stay while it installs, the request that installs holds the word and the ticks alone, and nothing drawn is kept once it has answered', async () => {
    importer.heldFrom = 1
    await looked(planOf([sampled('next', 'install', [QUEUE, ROUTER, { id: 'third', picture: 'the picture of third' }])]))
    await aFew()
    holds = true
    answers.push({ status: 200, body: did(['next']) })
    press(button('Install'))
    await allRead()
    expect([importer.handed.length, drawn(0), sent[1].body]).toEqual([2, ['picture', 'plain', 'plain'], { word: 'the-word-of-this-plan', write: [{ id: 'next', does: 'install' }] }])
    await letGo()
    expect(await nothingDrawnIsKept()).toBe(true)
  })
})

describe('the icon set of a pack in the list of the dialog', () => {
  const SET = '2 pictures of its own, 176 from its grammar.'
  const CATALOGUE = drawableConcepts()
  const BY_HAND = CATALOGUE.filter(({ id }) => Object.hasOwn(blueprint.content.pictures, id)).slice(0, 2)
  const setFiles = (pictures: Record<string, string>, grammar: unknown = blueprint.content.grammar) => ({ grammar: JSON.stringify(grammar), pictures: Object.entries(pictures).map(([name, svg]) => ({ name, svg })) })
  const GOOD = setFiles(Object.fromEntries(BY_HAND.map(({ id }) => [id, (blueprint.content.pictures as Record<string, string>)[id]])))
  const withSet = (id: string, does: string, iconSetFiles: unknown, more: object = {}) => card(id, `${id} pack`, does, { iconSet: SET, iconSetFiles, ...more })
  const row = (at: number): Element => dialog()!.querySelectorAll('.pack-install__row')[at]
  const lines = (at: number): Element[] => [...row(at).querySelectorAll('[role="group"]')]
  const heard = (line: Element): string[] => [...line.querySelectorAll('[role="img"]')].map((one) => one.getAttribute('aria-label') ?? '')
  const setsKept = async (): Promise<number> => (await import('./samplesDrawn')).useSamplesDrawn.getState().sets.size

  it('draws six shapes of the app in the set under what the set holds, in a row that has a tick box: what the set draws by hand first, then what its grammar makes, each heard by the app’s name of the shape; a row without a tick box draws none', async () => {
    await looked(planOf([withSet('new', 'install', GOOD), withSet('old', 'replace', GOOD, { replaces: 'old' }), withSet('here', 'same', GOOD), card('plain', 'Plain pack', 'install')]))
    const made = CATALOGUE.filter((concept) => !BY_HAND.includes(concept)).slice(0, 4)
    const names = [...BY_HAND, ...made].map(({ name }) => name)

    expect([0, 1, 2, 3].map((at) => lines(at).map((line) => line.getAttribute('aria-label')))).toEqual([['Shapes in its icon set'], ['Shapes in its icon set'], [], []])
    expect([heard(lines(0)[0]), heard(lines(1)[0])]).toEqual([names, names])
    expect(lines(0)[0].querySelectorAll('.pack-install__sample .art-icon')).toHaveLength(6)
    expect(lines(0)[0].previousElementSibling!.textContent).toBe(`Icon set: ${SET} It changes no drawing until you choose it.`)
    expect(row(0).querySelectorAll('input, button, a, [tabindex]')).toHaveLength(1)
  })

  it('draws the set after the samples of the pack, each line heard under its own name', async () => {
    await looked(planOf([withSet('new', 'install', GOOD, { sampleFiles: [{ id: 'router' }] })]))
    expect(lines(0).map((line) => line.getAttribute('aria-label'))).toEqual(['Samples', 'Shapes in its icon set'])
    expect(rows()[0].startsWith('“new pack” | 3 pictures, 2 shapes, an icon set |  | Icon set: ')).toBe(true)
  })

  it('draws nothing of a set that the check of a set faults, and makes no element, no attribute and no address of it; what the set holds is still said', async () => {
    const hostile = [withScript, withImage].map(({ content }) => setFiles(content.pictures, undefined))
    const elsewhere = [...Object.values(withImage.content.pictures)].join('').match(/https:[^"]*/)?.[0]
    expect(elsewhere).toBeDefined()
    await looked(planOf([withSet('one', 'install', hostile[0]), withSet('two', 'install', hostile[1]), withSet('three', 'install', { grammar: 'not a grammar', pictures: [] }), withSet('good', 'install', GOOD)]))

    expect([0, 1, 2, 3].map((at) => lines(at).length)).toEqual([0, 0, 0, 1])
    expect(rows()[0]).toBe(`“one pack” | 3 pictures, 2 shapes, an icon set | Icon set: ${SET} It changes no drawing until you choose it.`)
    expect(dialog()!.querySelectorAll('script, image, foreignObject, img, a, use, style').length).toBe(0)
    const attributes = [...dialog()!.querySelectorAll('*')].flatMap((el) => [...el.attributes].map(({ name, value }) => `${name}=${value}`))
    expect(attributes.filter((one) => /^on|script/i.test(one) || one.includes(elsewhere!))).toEqual([])
    expect(JSON.stringify(useInstall.getState())).not.toContain('viewBox')
  })

  it('keeps nothing drawn of a set at a second “Look”, once an install has answered and when the dialog is left; while it installs the row stands as it was', async () => {
    await looked(planOf([withSet('new', 'install', GOOD)]))
    expect(await setsKept()).toBe(1)
    await looked(planOf([card('plain', 'Plain pack', 'install')]))
    expect([await setsKept(), lines(0)]).toEqual([0, []])
    await looked(planOf([withSet('new', 'install', GOOD)]))
    holds = true
    answers.push({ status: 200, body: did(['new']) })
    press(button('Install'))
    expect(await setsKept()).toBe(1)
    await letGo()
    expect(await setsKept()).toBe(0)
    act(openInstall)
    await looked(planOf([withSet('new', 'install', GOOD)]))
    press(button('Not now'))
    expect(await setsKept()).toBe(0)
  })
})

describe('the views and rules that a pack brings, under its row in the list', () => {
  const VIEW_SAYS = 'In this pack, not added. Once you add it: It adds a tab beside Bottleneck. In this workspace today: Nothing is kept under this id.'
  const RULE_SAYS = 'In this pack, not added. Once you add it: It adds a rule to the list of Build. In this workspace today: The same one is added.'
  /** What the buttons of the two lines read: the few words of those two sentences, and of a sentence that is none of the standing ones. */
  const VIEW_KEPT = 'Not in your workspace'
  const RULE_KEPT = 'The same one is added'
  const READ_IT = 'Read what it says'
  const member = (id: string, kind: string, name: string, says: string) => ({ id, kind, name, says })
  const TWO = [member('x-glaze-runs', 'view', 'Glaze runs', VIEW_SAYS), member('x-fired-once', 'rule', 'Fired once', RULE_SAYS)]
  /** Twelve of a pack, each with a sentence of its own. */
  const TWELVE = Array.from({ length: 12 }, (_, at) => member(`x-kiln-${at}`, at % 2 ? 'rule' : 'view', `Kiln ${at}`, `In this pack, not added. Once you add it: It fires kiln ${at}. In this workspace today: Nothing is kept under this id.`))
  const LEFT = 'One picture is left: it is no SVG.'
  const pottery = (extensions?: unknown, does = 'install') => card('pottery', 'Pottery', does, { left: [LEFT], ...(does === 'replace' && { replaces: 'pottery' }), ...(extensions !== undefined && { extensions }) })
  const wheel = (extensions: unknown) => card('wheel', 'Wheel', 'install', { extensions })
  const lines = () => [...dialog()!.querySelectorAll('.pack-install__member')]
  /** The button of each line, in the order of the dialog: what the workspace keeps, in a few words. */
  const kept = () => [...dialog()!.querySelectorAll<HTMLButtonElement>('.pack-install__member button')]
  /** Which lines are unfolded, by their place in the dialog. */
  const unfolded = () => kept().flatMap((one, at) => (one.getAttribute('aria-expanded') === 'true' ? [at] : []))
  /** Of each line the three texts that are a stranger's or the server's: the whole text of its chip, and its id and its sentence as they stand, which a folded line does not hold. */
  const parts = () => lines().map((line) => ['.k-namechip', '.pack-install__member-id', '.pack-install__why'].map((part) => line.querySelector(part)?.textContent))
  /** The lines whose button is a stop of the Tab key, and the line that has the keyboard: each by its place in the dialog. */
  const stops = () => kept().flatMap((one, at) => (one.tabIndex === 0 ? [at] : []))
  const onLine = () => kept().indexOf(document.activeElement as HTMLButtonElement)
  /** A key pressed where the keyboard is: whether the dialog took it. */
  const key = (name: string, held: KeyboardEventInit = {}): boolean => {
    let taken = false
    act(() => void (taken = !document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...held }))))
    return taken
  }
  /** How often a text stands in the dialog. */
  const times = (text: string): number => (dialog()!.textContent ?? '').split(text).length - 1
  /** The buttons and the fields of the dialog, and the stops of the Tab key among them. */
  const controls = () => ({
    buttons: dialog()!.querySelectorAll('button').length,
    fields: dialog()!.querySelectorAll('input, select, textarea').length,
    stops: [...dialog()!.querySelectorAll<HTMLButtonElement>('button, input, select, textarea, a[href], summary, [tabindex], [contenteditable]')].filter((el) => el.tabIndex >= 0 && !el.disabled).length,
  })

  beforeAll(() => {
    registerBuiltInKinds()
    // jsdom lays nothing out and has no way to bring an element into sight.
    Element.prototype.scrollIntoView ??= () => {}
  })

  it('lays one line for each in the order of the answer, after what the pack replaces and before what was left: the word of the app for its kind, its name as the whole text of a chip and one button of a few words; no id and no sentence is in the page', async () => {
    await looked(planOf([pottery(TWO, 'replace')]))
    expect(kindsWithRow().map(({ name }) => name)).toEqual(['View', 'Rule'])
    expect(lines().map((line) => line.textContent)).toEqual([`View “Glaze runs” ${VIEW_KEPT}`, `Rule “Fired once” ${RULE_KEPT}`])
    expect(lines().map((line) => ['.k-namechip', 'button', ':is(input, a, [title], [role="button"], [tabindex]:not(button))'].map((part) => line.querySelectorAll(part).length))).toEqual([[1, 1, 0], [1, 1, 0]])
    expect(parts()).toEqual([['Glaze runs', undefined, undefined], ['Fired once', undefined, undefined]])
    expect(['x-glaze-runs', 'x-fired-once', 'In this workspace today', 'Once you add it'].map(times)).toEqual([0, 0, 0, 0])
    const row = [...dialog()!.querySelector('.pack-install__row')!.children]
    expect(row.slice(-3).map((part) => [part.className, part.textContent?.slice(0, 12)])).toEqual([['pack-install__why', 'Replaces the'], ['pack-install__members', 'Views and ru'], ['pack-install__why', 'One picture ']])
  })

  it('names the lines of one pack as one group to a listener, in a word of the app, with the sentence over the lines first in it', async () => {
    await looked(planOf([pottery(TWO)]))
    const groups = [...dialog()!.querySelectorAll('.pack-install__members')]
    expect(groups.map((group) => [group.getAttribute('role'), group.getAttribute('aria-label'), group.children.length, group.firstElementChild?.textContent])).toEqual([['group', MEMBERS, 3, MEMBERS_SAY]])
  })

  it('says once over the lines of each pack, for one line and for twelve, that they are its views and rules and that an install adds none; and nothing over a pack that has no line', async () => {
    await looked(planOf([pottery([TWO[0]]), wheel(TWELVE), card('slip', 'Slip', 'install', { extensions: [member('x-gauge', 'gauge', 'Gauge', VIEW_SAYS)] }), card('bare', 'Bare', 'install')]))
    const over = [...dialog()!.querySelectorAll('.pack-install__row')].map((row) => [...row.querySelectorAll('.pack-install__members-say')].map((one) => one.textContent))
    expect(over).toEqual([[MEMBERS_SAY], [MEMBERS_SAY], [], []])
    expect([lines().length, times(MEMBERS_SAY)]).toEqual([13, 2])
  })

  it('lays twelve lines for twelve', async () => {
    await looked(planOf([pottery(TWELVE)]))
    expect(lines().length).toBe(12)
  })

  it('lays none under a pack that is installed already or left out, whatever the answer holds', async () => {
    await looked(planOf([pottery(TWO, 'same'), card('c4', 'C4', 'left-out', { why: OWN, extensions: TWO })]))
    expect(lines()).toEqual([])
    expect(rows()).toEqual(['Pack “Pottery” | 3 pictures, 2 shapes | Installed already: nothing would change.', `Pack “C4” | 3 pictures, 2 shapes | ${OWN}`])
  })

  it('lays no line for a kind that has no row among the kinds of the app, and the row of the pack stands: a word of an answer is no word of the app', async () => {
    await looked(planOf([pottery([member('x-gauge', 'gauge', 'Gauge', VIEW_SAYS), member('x-set', 'icons', 'Slip set', VIEW_SAYS), TWO[1]])]))
    expect(lines().map((line) => line.textContent)).toEqual([`Rule “Fired once” ${RULE_KEPT}`])
    await looked(planOf([pottery([member('x-gauge', 'gauge', 'Gauge', VIEW_SAYS)])]))
    expect(rows()).toEqual([`“Pottery” | 3 pictures, 2 shapes | ${LEFT}`])
  })

  it('lays no line and throws nothing where no kind is registered', async () => {
    const back = kindsWithRow().map((row) => registerKind(row, () => Promise.reject(new Error('never asked'))))
    for (const takeBack of back) takeBack()
    try {
      expect(kindsWithRow()).toEqual([])
      await looked(planOf([pottery(TWO)]))
      expect(rows()).toEqual([`“Pottery” | 3 pictures, 2 shapes | ${LEFT}`])
    } finally {
      registerBuiltInKinds()
    }
    expect([kindOf('view')?.name, kindOf('rule')?.name]).toEqual(['View', 'Rule'])
  })

  it('reads to the letter as it does today where a pack brings none', async () => {
    await looked(planOf([pottery(), card('wheel', 'Wheel', 'install', { extensions: [] })]))
    expect(rows()).toEqual([`“Pottery” | 3 pictures, 2 shapes | ${LEFT}`, '“Wheel” | 3 pictures, 2 shapes'])
    expect(dialog()!.querySelectorAll('.pack-install__members').length).toBe(0)
  })

  it('makes of the few words a button that says whether its line is unfolded, with a mark before them that no listener is told of; a press unfolds the id in round marks and the sentence under the line, to the letter, and a second press folds them', async () => {
    await looked(planOf([pottery(TWO)]))
    const said = () => kept().map((one) => [one.type, one.textContent, one.getAttribute('aria-expanded'), one.hasAttribute('aria-controls'), one.hasAttribute('aria-label') || one.hasAttribute('title')])
    expect(said()).toEqual([['button', VIEW_KEPT, 'false', false, false], ['button', RULE_KEPT, 'false', false, false]])
    expect(kept().map((one) => [one.firstElementChild?.getAttribute('aria-hidden'), one.firstElementChild?.textContent, one.children.length])).toEqual([['true', '', 1], ['true', '', 1]])

    press(kept()[1])
    expect(said()).toEqual([['button', VIEW_KEPT, 'false', false, false], ['button', RULE_KEPT, 'true', true, false]])
    expect(parts()).toEqual([['Glaze runs', undefined, undefined], ['Fired once', '(x-fired-once)', RULE_SAYS]])
    const under = document.getElementById(kept()[1].getAttribute('aria-controls')!)
    expect([under?.textContent, lines()[1].contains(under), kept()[1].contains(under)]).toEqual([`(x-fired-once) ${RULE_SAYS}`, true, false])

    press(kept()[1])
    expect(said()).toEqual([['button', VIEW_KEPT, 'false', false, false], ['button', RULE_KEPT, 'false', false, false]])
    expect([times('x-fired-once'), times('In this workspace today')]).toEqual([0, 0])
  })

  it('unfolds one line at a time in the whole dialog: a press on a line of another pack folds the first; a new look brings every line folded, and so does the dialog opened again', async () => {
    const twoPacks = planOf([pottery(TWO), wheel(TWELVE)])
    await looked(twoPacks)
    expect([kept().length, unfolded()]).toEqual([14, []])
    for (const at of [0, 5, 1, 13]) {
      press(kept()[at])
      expect([unfolded(), dialog()!.querySelectorAll('.pack-install__member-id').length]).toEqual([[at], 1])
    }
    await looked(twoPacks)
    expect([kept().length, unfolded(), dialog()!.querySelectorAll('.pack-install__member-id').length]).toEqual([14, [], 0])

    press(kept()[3])
    expect(unfolded()).toEqual([3])
    act(leave)
    act(openInstall)
    await looked(twoPacks)
    expect([kept().length, unfolded()]).toEqual([14, []])
  })

  it('shows, as each of twelve lines is unfolded in turn, its id and its sentence to the letter, once: the fold takes no letter out of reach', async () => {
    await looked(planOf([pottery(TWELVE)]))
    for (const [at, { id, says }] of TWELVE.entries()) {
      press(kept()[at])
      expect([unfolded(), times(`(${id})`), times(says)]).toEqual([[at], 1, 1])
    }
  })

  it.each([
    ['letters that can look like others', CARD_SAYS.lookAlike],
    ['a name that shows nothing', NAME_SHOWS_NOTHING],
  ])('keeps the note about %s in sight under a folded line, and says it once where the line is unfolded', async (_which, note) => {
    const noted = `${VIEW_SAYS} ${note}`
    await looked(planOf([pottery([member('x-noted', 'view', 'Glaze runs', noted), TWO[1]])]))
    expect([kept()[0].textContent, lines()[0].textContent, times(note)]).toEqual([VIEW_KEPT, `View “Glaze runs” ${VIEW_KEPT}${note}`, 1])
    press(kept()[0])
    expect([parts()[0][2], times(note)]).toEqual([noted, 1])
    press(kept()[1])
    expect([unfolded(), times(note), times('In this workspace today')]).toEqual([[1], 1, 1])
  })

  it('brings a line that is unfolded into sight with what stands under it, by the least move; a line that is folded moves nothing', async () => {
    await looked(planOf([pottery(TWO)]))
    const intoSight = vi.spyOn(Element.prototype, 'scrollIntoView')
    try {
      press(kept()[1])
      expect([intoSight.mock.contexts, intoSight.mock.calls]).toEqual([[lines()[1]], [[{ block: 'nearest' }]]])
      press(kept()[1])
      expect(intoSight.mock.calls.length).toBe(1)
      press(kept()[0])
      expect(intoSight.mock.contexts).toEqual([lines()[1], lines()[0]])
    } finally {
      intoSight.mockRestore()
    }
  })

  it('adds one button for each line, one stop of the Tab key for the lines of a pack and no field, keeps the keyboard on the first tick box when the list comes, unfolds at a press while it installs, and sends at “Install” what it sends without the lines', async () => {
    await looked(planOf([pottery()]))
    expect(controls()).toEqual({ buttons: 4, fields: 2, stops: 6 })
    const without = { ticks: ticks().map((tick) => tick.checked), onFirstTick: document.activeElement === ticks()[0], foot: foot() }
    await looked(planOf([pottery(TWELVE)]))
    expect(controls()).toEqual({ buttons: 16, fields: 2, stops: 7 })
    expect({ ticks: ticks().map((tick) => tick.checked), onFirstTick: document.activeElement === ticks()[0], foot: foot() }).toEqual(without)
    expect(dialog()!.querySelectorAll('.pack-install__members :is(input, a, [title], [role="button"], [tabindex]:not(button))').length).toBe(0)
    sent = []
    holds = true
    answers.push({ status: 200, body: did(['pottery']) })
    press(button('Install'))
    press(kept()[2])
    expect([unfolded(), times('(x-kiln-2)')]).toEqual([[2], 1])
    await letGo()
    expect(sent.map(({ body }) => body)).toEqual([{ word: 'the-word-of-this-plan', write: [{ id: 'pottery', does: 'install' }] }])
  })

  it('makes of the lines of each pack one stop of the Tab key, its first line; with a second pack of lines the dialog has one tick box and one stop more', async () => {
    await looked(planOf([pottery(TWO), wheel(TWELVE)]))
    expect(controls()).toEqual({ buttons: 18, fields: 3, stops: 9 })
    expect(stops()).toEqual([0, 2])
  })

  it('moves the keyboard from line to line of a pack by the keys Down and Up, which stop at its ends, and to its first and last line by Home and End; the line that the keyboard left stays the stop of its pack', async () => {
    await looked(planOf([pottery(TWELVE), wheel(TWO)]))
    act(() => kept()[0].focus())
    expect([onLine(), stops()]).toEqual([0, [0, 12]])
    for (let presses = 1; presses <= 11; presses += 1) expect([key('ArrowDown'), onLine()]).toEqual([true, presses])
    expect([key('ArrowDown'), onLine(), stops()]).toEqual([true, 11, [11, 12]])
    expect([key('Home'), onLine(), key('ArrowUp'), onLine()]).toEqual([true, 0, true, 0])
    expect([key('End'), onLine(), key('ArrowUp'), onLine()]).toEqual([true, 11, true, 10])

    // A key that moves no line is left to the browser, and so is one with the key Ctrl or Cmd held.
    expect([key('ArrowRight'), key('ArrowDown', { ctrlKey: true }), key('ArrowDown', { metaKey: true }), onLine()]).toEqual([false, false, false, 10])
    // The keys move no line while the keyboard is elsewhere, and the stop of a pack is where the keyboard left it.
    act(() => ticks()[0].focus())
    expect([key('ArrowDown'), onLine(), stops(), unfolded()]).toEqual([false, -1, [10, 12], []])
    act(() => kept()[13].focus())
    expect([key('ArrowDown'), onLine(), key('Home'), onLine(), stops()]).toEqual([true, 13, true, 12, [10, 12]])
  })

  it('makes the first line of a pack its stop again when a new look brings its list', async () => {
    await looked(planOf([pottery(TWELVE)]))
    act(() => kept()[9].focus())
    expect(stops()).toEqual([9])
    await looked(planOf([pottery(TWO)]))
    expect([kept().length, stops()]).toEqual([2, [0]])
  })

  it('lays a name, an id and a sentence of a stranger as text, folded and unfolded: no element, no attribute and no address is made of one, and a name that reads as a button of the app or as the few words of a line is the whole text of a chip and no button', async () => {
    const [less, greater] = [String.fromCodePoint(0x3c), String.fromCodePoint(0x3e)]
    const markup = `${less}img src=x onerror="window.hit=1"${greater}${less}script${greater}window.hit=1${less}/script${greater}`
    const link = `${less}a href="javascript:window.hit=1"${greater}Restart Superglass now${less}/a${greater}`
    const strangers = [member('x-markup', 'view', markup, link), member('x-link', 'rule', link, markup), member('x-install', 'view', 'Install', 'Restart Superglass now'), member('x-read', 'rule', READ_IT, VIEW_SAYS)]
    const names = [`${markup.slice(0, 23)}${String.fromCodePoint(0x2026)}`, `${link.slice(0, 23)}${String.fromCodePoint(0x2026)}`, 'Install', READ_IT]
    /** What the dialog made of a stranger's text that is no text: the elements, and the attributes of the lines that hold a word of one. */
    const madeOfThem = () => {
      const attributes = [...dialog()!.querySelectorAll('.pack-install__members, .pack-install__members *')].flatMap((el) => [...el.attributes].map(({ value }) => value))
      return [dialog()!.querySelectorAll('img, script, a, iframe, object, embed, link, style, form').length, attributes.filter((value) => /onerror|javascript|Restart|script|x-markup|x-link|x-install|x-read/i.test(value)), (window as { hit?: number }).hit]
    }
    await looked(planOf([pottery()]))
    const buttons = footButtons().length
    await looked(planOf([pottery(strangers)]))
    expect(lines().length).toBe(4)
    expect(madeOfThem()).toEqual([0, [], undefined])
    expect(kept().map((one) => one.textContent)).toEqual([READ_IT, READ_IT, READ_IT, VIEW_KEPT])
    expect(kept().map((one) => one.textContent)).toEqual(strangers.map(({ says }) => keptInFewWords(says)))
    expect(parts().map(([name]) => name)).toEqual(names)
    expect([...dialog()!.querySelectorAll('.pack-install__member .k-namechip')].filter((chip) => chip.closest('button, a, [role="button"]'))).toEqual([])
    for (const [at, { id, says }] of strangers.entries()) {
      press(kept()[at])
      expect(parts()[at]).toEqual([names[at], `(${id})`, says])
      expect(madeOfThem()).toEqual([0, [], undefined])
    }
    expect([footButtons().length, [...dialog()!.querySelectorAll('button')].filter((one) => one.textContent === 'Install').length]).toEqual([buttons, 1])
  })
})

describe('the tick that adds the views and rules of a pack', () => {
  const NEW = 'In this pack, not added. Once you add it: It adds a tab. In this workspace today: Nothing is kept under this id.'
  const STANDS = 'In this pack, not added. Once you add it: It adds a tab. In this workspace today: The same one is added.'
  const of = (id: string, kind: string, name: string, says = NEW) => ({ id, kind, name, says })
  const [GLAZE, FIRED, KILN] = [of('x-glaze-runs', 'view', 'Glaze runs'), of('x-fired-once', 'rule', 'Fired once'), of('x-kiln', 'view', 'Kiln', STANDS)]
  const pottery = card('pottery', 'Pottery', 'install', { extensions: [GLAZE, FIRED, KILN], extensionsToAdd: ['x-glaze-runs', 'x-fired-once'] })
  const wheel = card('wheel', 'Wheel', 'install', { extensions: [KILN] })
  const adds = () => [...dialog()!.querySelectorAll<HTMLInputElement>('.pack-install__adds input[type="checkbox"]')]
  const packTick = (at: number) => [...dialog()!.querySelectorAll<HTMLInputElement>('.pack-install__row > .k-check:not(.pack-install__adds) input')][at]
  const state = () => adds().map(({ checked, disabled }) => [checked, disabled])
  const over = () => [...dialog()!.querySelectorAll('.pack-install__members-say')].map((one) => one.textContent)
  const outcome = () => [...dialog()!.querySelectorAll('[role="status"] .pack-install__member')].map((line) => line.textContent)
  const ADDED = 'Added "Glaze runs". It shows in the app now; File, Extensions switches it off or takes it out.'
  const TAKEN = 'One of this id was taken out and can still be put back: adding this one would end that.'
  const became = (member: object, says: string, pack = 'pottery') => ({ ...member, pack, says })

  beforeAll(() => {
    registerBuiltInKinds()
    Element.prototype.scrollIntoView ??= () => {}
  })

  it('stands under the lines of a pack that has some to add, with their count and what follows, never ticked by itself; a pack that has none to add has no such tick and says that an install adds none', async () => {
    await looked(planOf([pottery, wheel]))
    expect(state()).toEqual([[false, false]])
    expect(adds()[0].closest('label')!.textContent).toBe(`${alsoAdd(2)}${ADDED_AT_ONCE} ${RULE_CHECKS_ALL}`)
    expect(over()).toEqual([MEMBERS_IN_PACK, MEMBERS_SAY])
    expect(dialog()!.querySelectorAll('.pack-install__row')[0].children[2].className).toBe('pack-install__members')
    expect(document.activeElement).toBe(packTick(0))
  })

  it('says that a rule checks every drawing only where one of those to add is a rule', async () => {
    await looked(planOf([{ ...pottery, extensionsToAdd: ['x-glaze-runs'] }]))
    expect(adds()[0].closest('label')!.textContent).toBe(`${alsoAdd(1)}${ADDED_AT_ONCE}`)
  })

  it('counts and shows by its id one whose name draws nothing, and says that a rule is among them', async () => {
    await looked(planOf([{ ...pottery, extensions: [GLAZE, { ...FIRED, name: String.fromCodePoint(0x2800) }] }]))
    expect([...dialog()!.querySelectorAll('.pack-install__member')].map((line) => line.textContent)).toEqual([expect.stringMatching(/^View “Glaze runs” /), expect.stringMatching(/^Rule “x-fired-once” /)])
    expect(adds()[0].closest('label')!.textContent).toBe(`${alsoAdd(2)}${ADDED_AT_ONCE} ${RULE_CHECKS_ALL}`)
  })

  it('is not there where the list has no line for one that it would add, as for a kind that this app has no row for', async () => {
    await looked(planOf([{ ...pottery, extensions: [GLAZE, { ...FIRED, kind: 'gauge-2' }] }]))
    expect(adds()).toEqual([])
    expect(over()).toEqual([MEMBERS_SAY])
  })

  it('is grey while its pack is not ticked and loses its tick with it: ticking the pack again does not tick it', async () => {
    await looked(planOf([pottery]))
    press(adds()[0])
    expect(state()).toEqual([[true, false]])
    press(packTick(0))
    expect(state()).toEqual([[false, true]])
    press(packTick(0))
    expect(state()).toEqual([[false, false]])
  })

  it('is forgotten when another list comes', async () => {
    await looked(planOf([pottery]))
    press(adds()[0])
    await looked(planOf([pottery]))
    expect(state()).toEqual([[false, false]])
  })

  it('is sent for the pack that it is ticked on and for no other, and cannot be turned while it installs', async () => {
    await looked(planOf([pottery, { ...pottery, id: 'other', name: 'Other' }]))
    press(adds()[1])
    sent = []
    holds = true
    answers.push({ status: 200, body: did(['pottery', 'other'], [], { added: [], notAdded: [] }) })
    press(button('Install'))
    expect(state()).toEqual([[false, true], [true, true]])
    await letGo()
    expect(sent[0].body.write).toEqual([{ id: 'pottery', does: 'install' }, { id: 'other', does: 'install', extensions: true }])
  })

  it('after the install the window stays and says of each what became of it in a few words, the whole sentence at a press', async () => {
    await looked(planOf([pottery]))
    press(adds()[0])
    answers.push({ status: 200, body: did(['pottery'], [], { added: [became(GLAZE, ADDED)], notAdded: [became(FIRED, TAKEN)] }) })
    press(button('Install'))
    await settle()
    expect([said('status'), rows(), foot(), start.lookAtOnce.mock.calls.length, useUI.getState().dialog]).toEqual([['Installed: “Pottery”.'], [], ['Close', 'Look'], 1, 'settings'])
    expect(over()).toEqual(['Views and rules of “Pottery”:'])
    expect(outcome()).toEqual(['View “Glaze runs” Added', 'Rule “Fired once” Not added: one was taken out'])
    press(dialog()!.querySelectorAll<HTMLButtonElement>('.pack-install__member button')[1])
    expect(outcome()[1]).toBe(`Rule “Fired once” Not added: one was taken out(x-fired-once) ${TAKEN}`)
  })

  it('after an install that replaced one pack and brought a new one names each under what became of it', async () => {
    await looked(planOf([pottery, card('old', 'Old pack', 'replace', { replaces: 'old' })]))
    press(adds()[0])
    press(packTick(1))
    answers.push({ status: 200, body: did(['pottery', 'old'], ['old'], { added: [became(GLAZE, ADDED)], notAdded: [] }) })
    press(button('Install'))
    await settle()
    expect(said('status')).toEqual(['Installed: “Pottery”.', 'Replaced the pack “Old pack”. The one that stood is in packs/.removed.'])
  })

  it('after an install that stopped says those of the packs that stand and of those that do not', async () => {
    await looked(planOf([pottery, { ...pottery, id: 'other', name: 'Other' }]))
    press(adds()[0])
    press(adds()[1])
    const { body } = stoppedAt(['pottery'], [{ id: 'other', why: DISK_REFUSED }])
    answers.push({ status: 409, body: { ...body, added: [became(GLAZE, ADDED)], notAdded: [became(FIRED, 'Its pack was not installed, so this was not tried.', 'other')] } })
    press(button('Install'))
    await settle()
    expect([over(), outcome()]).toEqual([['Views and rules of “Pottery”:', 'Views and rules of “Other”:'], ['View “Glaze runs” Added', 'Rule “Fired once” Not added: its pack was not installed']])
  })

  it('stands alone on a pack that is installed already and has some to add: it can be ticked, the pack cannot, and it is sent as a pack that stands', async () => {
    await looked(planOf([{ ...pottery, does: 'same' }, { ...wheel, does: 'same' }]))
    expect([ticks().length, state(), foot(), over()]).toEqual([1, [[false, false]], ['Not now', 'Look', 'Install (greyed)'], [MEMBERS_IN_PACK]])
    expect(rows().map((row) => [row.includes(STANDS_ALREADY), row.includes(SAME)])).toEqual([[true, false], [false, true]])
    expect(document.activeElement).toBe(adds()[0])
    press(adds()[0])
    expect([state(), foot()[2]]).toEqual([[[true, false]], 'Install'])
    sent = []
    answers.push({ status: 200, body: did([], [], { added: [became(GLAZE, ADDED)], notAdded: [] }) })
    press(button('Install'))
    await settle()
    expect(sent[0].body.write).toEqual([{ id: 'pottery', does: 'same', extensions: true }])
    expect([said('status'), over(), outcome(), start.lookAtOnce.mock.calls.length]).toEqual([[], ['Views and rules of “Pottery”:'], ['View “Glaze runs” Added'], 0])
  })

  it('has this tab read what the workspace holds once an answer comes to a request that adds some, whatever it is, and not after any other', async () => {
    const reads: number[] = []
    for (const [adding, answer] of [[true, { status: 200, body: did(['pottery'], [], { added: [became(GLAZE, ADDED)], notAdded: [] }) }], [true, { status: 502, body: 'no json' }], [false, { status: 200, body: did(['pottery']) }]] as const) {
      await looked(planOf([pottery]))
      if (adding) press(adds()[0])
      answers.push(answer)
      press(button('Install'))
      expect(shelf.readTheWorkspace.mock.calls.length).toBe(reads.at(-1) ?? 0)
      await settle()
      reads.push(shelf.readTheWorkspace.mock.calls.length)
    }
    expect(reads).toEqual([1, 2, 2])
  })

  it('lays what a stranger wrote as text after an install too', async () => {
    await looked(planOf([pottery]))
    press(adds()[0])
    const [less, greater] = [0x3c, 0x3e].map((point) => String.fromCodePoint(point))
    answers.push({ status: 200, body: did(['pottery'], [], { added: [became({ ...GLAZE, name: `${less}img src=x${greater}` }, `${less}script${greater}`)], notAdded: [] }) })
    press(button('Install'))
    await settle()
    press(dialog()!.querySelector<HTMLButtonElement>('.pack-install__member button')!)
    expect([dialog()!.querySelectorAll('img, script').length, outcome()]).toEqual([0, [`View “${less}img src=x${greater}” Added(x-glaze-runs) ${less}script${greater}`]])
  })
})
