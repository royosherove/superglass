import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { mcpEntry } from '../src/api/connect.ts'
import type { ConnectFacts } from '../src/api/connect.ts'
import { healthNameWritten, pageMarkNames } from '../src/api/wire.mjs'
import type { PageMark } from '../src/api/wire.mjs'
import { NAME } from '../src/name.mjs'
import { openApp, toSettingsTab } from './helpers.ts'

/**
 * The tab "Packs" of the dialog "Settings": what comes with the app, the packs of the workspace and the
 * icon sets that a person added, each by name and where it lies, and how to add more. A person opens the dialog with its key in a window of 1280 x 720, in the
 * classic and in the simple interface, and reaches, reads and uses the tab by real keys alone. The server that
 * reads packs is stood in: the page's mark and the list it answers, and its own facts where a case reads the
 * home folder.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { classic: 'sample=tiny&mode=2d', simple: 'sample=tiny&mode=2d&shell=lean' }
const PACKS = 'Packs'

const dialog = (page: Page): Locator => page.locator('.k-dialog.settings')
/** The tab's rows: the panel that shows, which is the list that scrolls. */
const list = (page: Page): Locator => dialog(page).locator('[role="tabpanel"]:visible')
/** The line that folds the packs of shapes. */
const fold = (page: Page): Locator => list(page).getByRole('button', { name: /shapes? in \d+ packs?$/ })
/** The folders' lines of the tab, in its order: what each draws. */
const folderLines = (page: Page): Locator => list(page).locator('.k-copyline__text')
/** The group of what comes with the app: the tab's first. */
const comesWith = (page: Page): Locator => list(page).locator('.settings-packs__block').first()
/** The rows of a list as they read: the words of each, one space between them. */
const rowsOf = (rows: Locator): Promise<string[]> => rows.locator('.settings-packs__row').evaluateAll((all) => all.map((row) => [...row.children].map((cell) => cell.textContent).join(' ')))
const scrolled = (page: Page): Promise<number> => list(page).evaluate((panel) => panel.scrollTop)

/** Every request for the packs that the page makes from now on. */
function packRequests(page: Page): string[] {
  const asked: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (pathname.startsWith('/api/packs')) asked.push(pathname)
  })
  return asked
}

const FOLDER = '/home/me/diagrams/packs'
/** The two other folders that a server of today names: the app's own, and the workspace's extensions. */
const FOLDERS = { shipped: '/home/me/app/builtin', extensions: '/home/me/diagrams/extensions' }
/** An icon set as a person has one in a file: the example that the app ships of the kind. */
const BLUEPRINT = fileURLToPath(new URL('../src/extend/icons/examples/blueprint.superglass-ext.json', import.meta.url))
const SCRIPT = '/home/me/app/cli/bin.js'
/** What the stood-in server says of itself: these cases read the home folder of it. */
const FACTS: ConnectFacts = { address: 'http://127.0.0.1:4317', reach: 'this-computer', workspace: '/home/me/diagrams', home: '/home/me', command: { script: SCRIPT, built: true }, entry: mcpEntry(SCRIPT), skill: { folder: '/home/me/app/skills' }, open: [] }
const HELLO = { id: 'hello', name: 'Hello pack', about: '', release: '1.0.0', from: null, mark: '1', icons: ['router', 'trap', 'gate'], shapes: [], left: [], faults: [] }
/** Where a pack was installed from, as the server says it of a row: a repository, a folder, a commit and a day of this file's own. */
const QUAY_FROM = { host: 'github.com', owner: 'harborworks', repo: 'crane-shapes', folder: 'kits/quay', asked: null, commit: 'c0de9a71'.repeat(5), at: '2026-11-03T09:30:00.000Z' }
const QUAY = { ...HELLO, id: 'quay', name: 'Quay pack', from: QUAY_FROM }
/** The longest address that the server can say: 300 letters. */
const FAR_FROM = { ...QUAY_FROM, owner: 'h'.repeat(39), repo: 'c'.repeat(100), folder: `${'q'.repeat(79)}/${'y'.repeat(79)}` }
const FAR = { ...HELLO, id: 'far', name: 'Far pack', from: FAR_FROM }
/** Two packs that came from addresses of their own: one from a folder at a tag, one from a repository alone. */
const LANTERN_FROM = { host: 'github.com', owner: 'tidewater-labs', repo: 'lantern-shapes', folder: 'sets/harbour', asked: 'release/2.4', commit: '5eed0fab'.repeat(5), at: '2026-12-18T06:45:00.000Z' }
const LANTERN = { ...HELLO, id: 'lantern', name: 'Lantern pack', from: LANTERN_FROM }
const LANTERN_ADDRESS = 'tidewater-labs/lantern-shapes/sets/harbour@release/2.4'
const BEACON = { ...HELLO, id: 'beacon', name: 'Beacon pack', from: { ...LANTERN_FROM, repo: 'beacon-shapes', folder: '', asked: null } }

/**
 * The page as a server that reads packs hands it out, with that server's mark (server/static.ts), or as plain
 * files give it: without. `of` names the marks: the packs', and the server's own too where a case has the
 * server say its facts, which a page asks for by itself only where it is marked.
 */
async function pageMarked(page: Page, marked: boolean, of: PageMark[] = ['packs']): Promise<void> {
  const marks = of.flatMap((mark) => pageMarkNames(mark)).map((name) => `<meta name="${name}" content="1">`)
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      const plain = marks.reduce((body, mark) => body.replaceAll(mark, ''), await response.text())
      await route.fulfill({ response, body: marked ? plain.replace('<head>', `<head>${marks.join('')}`) : plain })
    },
  )
}

/** What the stood-in server lists at this moment, and what it waits for before it answers. */
interface Listed {
  packs: unknown[]
  /** The two other folders, where the server is one that names them. */
  folders?: typeof FOLDERS
  wait?: Promise<void>
}

/** The server's list of packs stood in: each request is answered with what `listed` holds when its wait is over. */
async function packsAnswered(page: Page, listed: Listed): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/packs',
    async (route) => {
      await listed.wait
      await route.fulfill({ json: { folder: FOLDER, ...listed.folders, packs: listed.packs, left: [], unread: null } })
    },
  )
}

/**
 * The server's facts stood in, so that the page knows the home folder: every address under /api/ is answered,
 * the health, the facts, and nothing for the rest. Laid before `packsAnswered`, whose route then answers for the packs.
 */
async function factsAnswered(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      if (pathname === '/api/health') return route.fulfill({ json: { ok: true, name: healthNameWritten(), api: 1 } })
      if (pathname === '/api/connect') return route.fulfill({ json: FACTS })
      return route.fulfill({ status: 204, body: '' })
    },
  )
}

async function showSettings(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+Comma')
  await expect(dialog(page)).toBeVisible()
}

async function openSettings(page: Page, query: string): Promise<void> {
  await openApp(page, query)
  await showSettings(page)
}

/** Settings open at "Packs" on a page with a server that reads packs behind it, once the tab has its answer. `asked` holds the requests so far. */
async function openPacksOf(page: Page, query: string, listed: Listed): Promise<string[]> {
  await pageMarked(page, true)
  await packsAnswered(page, listed)
  const asked = packRequests(page)
  // The app asks once as it starts; opening Settings asks nothing more.
  await openApp(page, query)
  await expect.poll(() => asked).toEqual(['/api/packs'])
  await showSettings(page)
  await expect(dialog(page).locator('[data-settings-part="textSize"] [role="radio"][aria-checked="true"]')).toBeFocused()
  expect(asked).toEqual(['/api/packs'])
  await toSettingsTab(page, PACKS)
  await expect(list(page).locator('.k-copyline__text')).toHaveText(FOLDER)
  expect(asked).toEqual(['/api/packs', '/api/packs'])
  return asked
}


/** The dialog "Install packs from GitHub", which stands over Settings, its one field and a button of its foot by its whole name. */
const installer = (page: Page): Locator => page.locator('.k-dialog.pack-install')
const addressField = (page: Page): Locator => installer(page).getByRole('textbox', { name: 'Address on GitHub', exact: true })
const footButton = (page: Page, name: string): Locator => installer(page).locator('.k-dialog__foot').getByRole('button', { name, exact: true })
const ticks = (page: Page): Locator => installer(page).getByRole('checkbox')
/** The rows of the list as they read: the parts of each, a bar between them. */
const planRows = (page: Page): Promise<string[]> => installer(page).locator('.pack-install__row').evaluateAll((all) => all.map((row) => [...row.children].map((part) => part.textContent).join(' | ')))
const saidAs = (page: Page, role: 'alert' | 'status'): Locator => installer(page).locator(`[role="${role}"] p`)
const theCard = (page: Page): Locator => page.locator('.pack-card')

/** What a place of the page holds beside text: how many elements a stranger could have made, and every attribute that holds a letter of theirs. */
const made = (place: Locator): Promise<[number, string[]]> =>
  place.evaluate((root) => {
    const all = [...root.querySelectorAll('*')]
    const theirs = all.flatMap((one) => [...one.attributes].map(({ value }) => value)).filter((value) => /hit\(|onerror|javascript|Restart/i.test(value))
    return [root.querySelectorAll('img, script, a, iframe, object, embed, form, style, link').length, theirs]
  })

/** What the stood-in route of installs answers, in turn, every body that the page sent to it, and how many of its requests the page ended. */
interface Installs {
  answers: Array<{ status: number; json?: unknown; wait?: Promise<void> }>
  sent: unknown[]
  ended: number
}
const installsOf = (...answers: Installs['answers']): Installs => ({ answers, sent: [], ended: 0 })

/** The route that installs packs stood in: no request of these cases reaches a server that could ask GitHub. An answer with no JSON is a page of markup, as a door before the server gives. */
async function installsAnswered(page: Page, installs: Installs): Promise<void> {
  page.on('requestfailed', (request) => {
    if (new URL(request.url()).pathname === '/api/pack-install') installs.ended++
  })
  await page.route(
    (url) => url.pathname === '/api/pack-install',
    async (route) => {
      installs.sent.push(route.request().postDataJSON())
      const answer = installs.answers.shift() ?? { status: 500 }
      await answer.wait
      // A request that the page ended has nobody to answer.
      await route.fulfill(answer.json === undefined ? { status: answer.status, contentType: 'text/html', body: '<html><body>Not here</body></html>' } : { status: answer.status, json: answer.json }).catch(() => undefined)
    },
  )
}

const WORD = 'the-word-of-this-plan0'
const planned = (id: string, name: string, does: string, more: object = {}) => ({ id, name, about: '', release: '1.0.0', shapes: 0, icons: 3, samples: [], left: [], notes: [], faults: [], does, ...more })
const answerOf = (more: object) => ({ from: 'github.com/octo/shapes@main', folder: 'sets', commit: '0123456789abcdef0123456789abcdef01234567', into: FOLDER, ...more })
const planOf = (packs: unknown[], said: string[] = []) => ({ status: 200, json: answerOf({ said, notLookedAt: 0, packs, word: WORD }) })
const didOf = (installed: string[], replaced: string[] = [], notInstalled: unknown[] = []) => answerOf({ installed, replaced: replaced.map((id) => ({ id, to: `${FOLDER}/.removed/${id}` })), notInstalled })
const refused = (status: number, code: string, error: string) => ({ status, json: { error, code } })
const OWN_C4 = `${NAME.display} comes with a pack "c4" of its own, so this one is left out here. The command ${NAME.command} pack install installs it beside that one.`
/** A plan with a pack of each kind: one that would be installed, one that would replace a pack, one that is installed already and one under an id of the app. */
const FOUR = [planned('new', 'New pack', 'install'), planned('old', 'Old pack', 'replace', { replaces: 'old' }), planned('here', 'Here pack', 'same'), planned('c4', 'C4 model', 'left-out', { why: OWN_C4 })]
const inWorkspace = (id: string, name: string) => ({ ...HELLO, id, name })

/**
 * Settings at "Packs" with the install route stood in, and the dialog opened from the tab by keys: the keyboard is in
 * its field and the dialog has ended opening. While it opens it is scaled, and so is every box that a case reads inside it.
 */
async function openInstaller(page: Page, query: string, listed: Listed, installs: Installs): Promise<void> {
  await installsAnswered(page, installs)
  await openPacksOf(page, query, listed)
  // Tab: the list, the fold, the copy button, “My shapes…” where a pack is listed, then the button that installs from an address.
  for (let stop = 0; stop < (listed.packs.length > 0 ? 5 : 4); stop++) await page.keyboard.press('Tab')
  await expect(list(page).getByRole('button', { name: 'Install from an address…', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(addressField(page)).toBeFocused()
  await installer(page).evaluate((opening) => Promise.all(opening.getAnimations().map((one) => one.finished)))
}

/** Types an address into the field and looks by the key of a new line. */
async function lookAt(page: Page, address: string): Promise<void> {
  await addressField(page).fill('')
  await page.keyboard.type(address)
  await page.keyboard.press('Enter')
}

/** Fourteen packs that came from one address: more rows than the tab shows at once, so a person scrolls the list. */
const MOORINGS = Array.from({ length: 14 }, (_, at) => ({ ...LANTERN, id: `mooring-${at + 1}`, name: `Mooring ${at + 1}` }))
type Box = { x: number; y: number; width: number; height: number }

/**
 * The tab with the list scrolled so that “Update…” of the fifth row lies where “Look” of the install window comes:
 * the place of “Look” is read from the window once, opened and left by keys. Answers a point that lies on both
 * buttons; from then on the page keeps each click that it sees.
 */
async function underLook(page: Page, query: string, installs: Installs): Promise<{ x: number; y: number }> {
  await installsAnswered(page, installs)
  await openPacksOf(page, query, { packs: MOORINGS })
  const update = list(page).getByRole('button', { name: 'Update… Mooring 5', exact: true })
  await update.focus()
  await page.keyboard.press('Enter')
  await expect(addressField(page)).toBeFocused()
  await installer(page).evaluate((opening) => Promise.all(opening.getAnimations().map((one) => one.finished)))
  const look = (await footButton(page, 'Look').boundingBox())!
  await page.keyboard.press('Escape')
  await expect(installer(page)).toBeHidden()
  const before = (await update.boundingBox())!
  await list(page).evaluate((panel, by) => void (panel.scrollTop += by), before.y + before.height / 2 - (look.y + look.height / 2))
  const button = (await update.boundingBox())!
  const shared = (from: (box: Box) => [number, number]): [number, number] => [Math.max(from(button)[0], from(look)[0]), Math.min(from(button)[1], from(look)[1])]
  const [left, right] = shared((box) => [box.x, box.x + box.width])
  const [top, bottom] = shared((box) => [box.y, box.y + box.height])
  expect([right - left > 12, bottom - top > 12]).toEqual([true, true])
  await page.evaluate(() => {
    const kept: Array<[number, string]> = []
    ;(window as unknown as { clicksKept: typeof kept }).clicksKept = kept
    window.addEventListener('click', (click) => kept.push([click.detail, (click.target as Element).closest('button')?.textContent ?? '']), true)
  })
  return { x: (left + right) / 2, y: (top + bottom) / 2 }
}

/** The clicks that the page saw since they were last read: each as its count in its run of clicks and the words of the button it fell on. */
const clicksSeen = (page: Page): Promise<Array<[number, string]>> => page.evaluate(() => (window as unknown as { clicksKept: Array<[number, string]> }).clicksKept.splice(0))

/** The install window left by its key, after it stood with the address of the row in its field. */
async function leftWithAddress(page: Page): Promise<void> {
  await expect(addressField(page)).toHaveValue(LANTERN_ADDRESS)
  await page.keyboard.press('Escape')
  await expect(installer(page)).toBeHidden()
}

/** What the maker of a card says of a view of a pack, up to the words after which it says what the workspace keeps: to the letter. */
const MEMBER_FIRST = 'In this pack, not added. Once you add it: It adds a tab beside Bottleneck. It reads your run and changes nothing in your drawing. In this workspace today:'
/** Two of the standing sentences of what a workspace keeps, each after those words: the line of the first reads “Not in your workspace”, and the line of the second the longest few words that a line has. */
const KEPT_NOTHING = `${MEMBER_FIRST} Nothing is kept under this id.`
const KEPT_UNDER_A_DRAWN_NAME = `${MEMBER_FIRST} Its name reads as the name of one that the app ships, written in other letters, and a pack adds nothing under such a name.`
const LONGEST_FEW_WORDS = 'Reads as a name of the app'
/** The note that ends the sentence of a member whose name has letters that can look like others: to the letter. */
const LOOK_ALIKE = 'The name or the author has letters that can look like other letters. Check where the pack comes from.'
/** The sentences of three of the twelve below, by their place: the longest few words, the note of the card at the end, and one word of the most letters that the page takes of a sentence. */
const TWELVE_SAY: Readonly<Record<number, string>> = { 0: KEPT_UNDER_A_DRAWN_NAME, 1: `${KEPT_NOTHING} ${LOOK_ALIKE}`, 11: 'm'.repeat(500) }
/** Twelve views and rules of a pack, as many as a pack brings: each with a name and an id of the most letters that one has. */
const TWELVE_MEMBERS = Array.from({ length: 12 }, (_, at) => ({
  id: `x-${`kiln-yard-firing-${at}-`.padEnd(30, 'z')}`,
  kind: at % 2 === 0 ? 'view' : 'rule',
  name: `${'W'.repeat(22)}${String(at).padStart(2, '0')}`,
  says: TWELVE_SAY[at] ?? KEPT_NOTHING,
}))
/** A view and a rule with names as a person gives them. */
const TWO_MEMBERS = [
  { id: 'x-salt-kiln', kind: 'view', name: 'Salt kiln', says: KEPT_NOTHING },
  { id: 'x-cooled-first', kind: 'rule', name: 'Cooled first', says: KEPT_UNDER_A_DRAWN_NAME },
]
const KILN_YARD = (extensions?: unknown[]) => planned('kiln-yard', 'Kiln yard', 'install', extensions ? { extensions } : {})

/**
 * How the lines of the views and rules of a pack lie in the dialog: how far the widest line, chip, button, id or
 * sentence reaches past the right edge of the body, in px; how much wider the body is inside than it shows; how
 * many lines of text the tallest button of a few words is high; and whether every button of the foot is whole in
 * the window.
 */
const memberLinesFit = (page: Page) =>
  installer(page).evaluate((root) => {
    const body = root.querySelector('.k-dialog__body')!
    const parts = [...root.querySelectorAll('.pack-install__members-say, .pack-install__member, .pack-install__member .k-namechip, .pack-install__member-kept, .pack-install__member-id, .pack-install__member .pack-install__why')]
    const foot = [...root.querySelectorAll('.k-dialog__foot button')].map((button) => button.getBoundingClientRect())
    const few = [...root.querySelectorAll('.pack-install__member-kept')]
    return {
      lines: root.querySelectorAll('.pack-install__member').length,
      pastTheEdge: Math.max(0, Math.round(Math.max(...parts.map((part) => part.getBoundingClientRect().right)) - body.getBoundingClientRect().right)),
      widerInside: body.scrollWidth - body.clientWidth,
      fewWordsLinesHigh: Math.max(...few.map((button) => Math.round(button.getBoundingClientRect().height / parseFloat(getComputedStyle(button).lineHeight)))),
      footInWindow: foot.length === 3 && foot.every((box) => box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight),
    }
  })
const LINES_FIT = { lines: 12, pastTheEdge: 0, widerInside: 0, fewWordsLinesHigh: 1, footInWindow: true }
/** On how many lines of text the word of the kind, the chip and the few words of each line stand: one where they stand side by side. */
const memberLinesHigh = (page: Page): Promise<number[]> =>
  installer(page)
    .locator('.pack-install__member')
    .evaluateAll((all) =>
      all.map((line) => {
        const word = document.createRange()
        word.selectNodeContents(line.firstChild!)
        const middles = [word, line.querySelector('.k-namechip')!, line.querySelector('.pack-install__member-kept')!].map((part) => part.getBoundingClientRect()).map((box) => (box.top + box.bottom) / 2)
        const half = parseFloat(getComputedStyle(line).lineHeight) / 2
        return middles.filter((middle, at) => at === 0 || middle - middles[at - 1] > half).length
      }),
    )
/** How high the dialog's body is inside, with all that scrolls in it, in px. */
const bodyInside = (page: Page): Promise<number> => installer(page).evaluate((root) => root.querySelector('.k-dialog__body')!.scrollHeight)
/** The most that the body holds inside over twelve folded lines of the longest names, in px, by the width of the window: at the usual and at the largest text. */
const FOLDED_AT_MOST = { usual: { 1280: 520, 360: 1020 }, largest: { 1280: 1040, 360: 1580 } } as const
/**
 * How a line of a view or a rule lies in the part of the body that shows, with what stands under it: whole; or,
 * where it is higher than that part, from its top, so that the sentence runs on under the line that was pressed.
 */
const liesInBody = (line: Locator): Promise<'whole' | 'from its top' | 'cut'> =>
  line.evaluate((member) => {
    const [box, body] = [member.getBoundingClientRect(), member.closest('.k-dialog__body')!.getBoundingClientRect()]
    if (box.top >= body.top - 1 && box.bottom <= body.bottom + 1) return 'whole'
    return box.height > body.height && Math.abs(box.top - body.top) <= 1 ? 'from its top' : 'cut'
  })
/** On how many lines of text a folded line of the longest name stands, by the width of the window: at the usual and at the largest text. */
const LONGEST_ON_LINES = { usual: { 1280: 1, 360: 3 }, largest: { 1280: 2, 360: 3 } } as const
/** Which lines of the views and rules are unfolded, in their order. */
const unfoldedLines = (page: Page): Promise<boolean[]> =>
  installer(page)
    .locator('.pack-install__member-kept')
    .evaluateAll((all) => all.map((button) => button.getAttribute('aria-expanded') === 'true'))

/** Where the keyboard stands in the dialog: the name of a button, of a tick box or of the field; “a line” inside the lines of the views and rules of a pack. */
const stopOf = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const at = document.activeElement
    if (at?.closest('.pack-install__members')) return 'a line'
    return at?.closest('.k-dialog.pack-install') ? `${at.tagName.toLowerCase()} ${at.getAttribute('aria-label') ?? at.closest('label')?.textContent ?? at.textContent}` : 'outside the dialog'
  })
for (const [name, query] of Object.entries(INTERFACES)) {
  test.describe(`in the ${name} interface`, () => {
    test('by keys alone to “Packs”: the icon sets that come with the app, each by its name and its folder’s name, “Done” alone in the foot, and no request for the packs; the last line of “Add more” leads to the dialog that says how the app is extended', async ({ page }) => {
      await pageMarked(page, false)
      const asked = packRequests(page)
      await openSettings(page, query)
      await toSettingsTab(page, PACKS)

      await expect(list(page).getByRole('heading', { name: `Comes with ${NAME.display}`, exact: true })).toBeVisible()
      expect(await rowsOf(list(page).getByRole('list', { name: 'Icon sets', exact: true }))).toEqual([
        'Icon tiles tiles/',
        'Notation notation/',
        'Schematic schematic/',
        'Slate slate/',
        'Pictograms pictograms/',
        'Factory floor factory-floor/',
        'Silhouettes silhouettes/',
        'Hand-drawn hand-drawn/',
      ])
      await expect(dialog(page).locator('.k-dialog__foot button')).toHaveText(['Done'])
      expect(asked).toEqual([])

      // Its button is named as its command, read and never typed. By keys: that dialog stands in place of Settings, and Escape leaves none.
      const guide = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'help.extend')!.title)
      await expect(list(page).locator('.settings-packs__step').last()).toHaveText(`Make your own:${guide}`)
      await list(page).getByRole('button', { name: guide, exact: true }).focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('[data-extend-guide]')).toBeVisible()
      await expect(dialog(page)).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(asked).toEqual([])
    })

    test('Tab from the strip is on the list and the next Tab on the fold; Enter opens it to a row for each pack and Space closes it; while it is open, Down and Up scroll the list', async ({ page }) => {
      await openSettings(page, query)
      await toSettingsTab(page, PACKS)
      await page.keyboard.press('Tab')
      await expect(list(page)).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(fold(page)).toBeFocused()
      await expect(fold(page)).toHaveAttribute('aria-expanded', 'false')
      const behind = page.locator(`[id="${await fold(page).getAttribute('aria-controls')}"]`)
      await expect(behind).toBeHidden()

      await page.keyboard.press('Enter')
      await expect(fold(page)).toHaveAttribute('aria-expanded', 'true')
      await expect(behind).toBeVisible()
      // The line's own count is what its rows hold: as many rows as packs, and their shapes sum to its shapes.
      const [, shapes, packs] = /^([\d,]+) shapes in (\d+) packs$/.exec((await fold(page).textContent()) ?? '')?.map((count) => count.replace(',', '')) ?? []
      const rows = await rowsOf(behind)
      expect(rows).toContain('Kiro 9 shapes kiro/')
      expect(rows).toHaveLength(Number(packs))
      expect(rows.reduce((sum, row) => sum + Number(/ (\d+) shapes? /.exec(row)?.[1]), 0)).toBe(Number(shapes))

      // The open fold is longer than the dialog: the list scrolls by the keys once the keyboard is on it.
      await page.keyboard.press('Shift+Tab')
      await expect(list(page)).toBeFocused()
      expect(await scrolled(page)).toBe(0)
      for (let down = 0; down < 3; down++) await page.keyboard.press('ArrowDown')
      await expect.poll(() => scrolled(page)).toBeGreaterThan(0)
      for (let up = 0; up < 3; up++) await page.keyboard.press('ArrowUp')
      await expect.poll(() => scrolled(page)).toBe(0)

      await page.keyboard.press('Tab')
      await expect(fold(page)).toBeFocused()
      await page.keyboard.press('Space')
      await expect(fold(page)).toHaveAttribute('aria-expanded', 'false')
      await expect(behind).toBeHidden()
    })

    test('a pack whose icon set was taken says “an icon set” after what else it brings, and at the largest text its name still has room beside it', async ({ page }) => {
      await page.addInitScript(() => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step: '150' })))
      await pageMarked(page, true)
      await packsAnswered(page, { packs: [{ ...HELLO, id: 'look', name: 'Look pack', shapes: ['crate', 'lambda'], iconSet: '12 pictures of its own, 178 from its grammar.' }] })
      // The page asks for the files of the shapes and of the set that a row says: this stood-in server has none.
      await page.route(
        (url) => url.pathname.startsWith('/api/packs/look/'),
        (route) => route.fulfill({ status: 404, json: {} }),
      )
      await openApp(page, query)
      await showSettings(page)
      await toSettingsTab(page, PACKS)
      const yours = list(page).getByRole('list', { name: 'Your packs', exact: true })
      await expect(yours.locator('.settings-packs__row')).toHaveCount(1)
      expect(await rowsOf(yours)).toEqual(['Look pack 3 pictures, 2 shapes, an icon set look/'])
      // The name is not laid under the words after it, and no word of the row leaves the tab.
      const [name, holds, panel] = await Promise.all([yours.locator('.settings-packs__name').boundingBox(), yours.locator('.settings-packs__holds').boundingBox(), list(page).boundingBox()])
      expect(await yours.locator('.settings-packs__name').evaluate((cell) => cell.scrollWidth <= cell.clientWidth)).toBe(true)
      expect(name && holds && panel && name.x + name.width <= holds.x && holds.x + holds.width <= panel.x + panel.width).toBe(true)
    })

    test('a pack that was installed from an address says where it is from in one line under its row, with one chip that is cut inside itself, at the usual text and at the largest; a part that looks like markup leaves the line out', async ({ page }) => {
      const [less, greater] = [String.fromCodePoint(0x3c), String.fromCodePoint(0x3e)]
      const picture = `${less}img src=x onerror=hit()${greater}`
      await page.addInitScript(() => {
        Object.assign(window, { hits: 0, hit: () => (window as unknown as { hits: number }).hits++ })
      })
      await openPacksOf(page, query, { packs: [QUAY, FAR, { ...HELLO, id: 'odd', name: 'Odd pack', from: { ...QUAY_FROM, folder: picture } }, HELLO] })
      const yours = list(page).getByRole('list', { name: 'Your packs', exact: true })
      const far = `${FAR_FROM.owner}/${FAR_FROM.repo}/${FAR_FROM.folder}`
      const looked = async (): Promise<void> => {
        await expect(yours.locator('[data-pack-from]')).toHaveCount(2)
        expect(await yours.locator('[data-pack-from]').allTextContents()).toEqual(['From “harborworks/crane-shapes/kits/quay”, commit c0de9a7, installed on 2026-11-03.', `From “${far}”, commit c0de9a7, installed on 2026-11-03.`])
        expect(await yours.locator('.k-namechip').allTextContents()).toEqual(['harborworks/crane-shapes/kits/quay', far])
        // A pack whose parts are not as the app writes them is the row that a pack with no note is.
        expect((await rowsOf(yours)).slice(2)).toEqual(['Odd pack 3 pictures odd/', 'Hello pack 3 pictures hello/'])
        // The long address is cut inside its chip; no word leaves the tab, and each name keeps its room.
        expect(await yours.locator('.k-namechip').evaluateAll((chips) => chips.map((chip) => chip.scrollWidth > chip.clientWidth))).toEqual([false, true])
        expect(await list(page).evaluate((panel) => panel.scrollWidth <= panel.clientWidth)).toBe(true)
        const panel = (await list(page).boundingBox())!
        for (const line of await yours.locator('[data-pack-from], .k-namechip').all()) {
          const box = (await line.boundingBox())!
          expect(box.x >= panel.x && box.x + box.width <= panel.x + panel.width).toBe(true)
        }
        expect(await yours.locator('.settings-packs__name').evaluateAll((names) => names.every((name) => name.scrollWidth <= name.clientWidth))).toBe(true)
        // The line holds nothing to press and nothing that a stranger made.
        await expect(yours.locator('[data-pack-from]').locator('a, button, [tabindex], [title], [aria-label], [href]')).toHaveCount(0)
        expect(await made(yours)).toEqual([0, []])
      }
      await looked()

      await page.evaluate(() => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step: '150' })))
      await openApp(page, query)
      await showSettings(page)
      await toSettingsTab(page, PACKS)
      await looked()
      expect(await page.evaluate(() => (window as unknown as { hits: number }).hits)).toBe(0)
    })

    test('by keys alone to “Update…” on the row of a pack that came from an address: Enter opens the install window with that address in its field and sends nothing; Enter asks once, for exactly that address; a tick and Install, and the row says the new commit and day after one more request of the tab for its list; at the largest text the button stays inside the tab and every name keeps its room', async ({ page }) => {
      const listed: Listed = { packs: [LANTERN, BEACON, HELLO] }
      const installs = installsOf(planOf([planned('lantern', 'Lantern pack', 'replace', { replaces: 'lantern' })]), { status: 200, json: didOf(['lantern'], ['lantern']) })
      await installsAnswered(page, installs)
      const asked = await openPacksOf(page, query, listed)
      const yours = list(page).getByRole('list', { name: 'Your packs', exact: true })
      const update = (pack: string): Locator => yours.getByRole('button', { name: `Update… ${pack}`, exact: true })
      await expect(yours.getByRole('button')).toHaveText(['Update…', 'Update…'])
      // Tab: the list, the fold, the copy button, then the button of the first row; the next stop is the second row's.
      for (let stop = 0; stop < 4; stop++) await page.keyboard.press('Tab')
      await expect(update('Lantern pack')).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(update('Beacon pack')).toBeFocused()
      await page.keyboard.press('Shift+Tab')

      await page.keyboard.press('Enter')
      await expect(addressField(page)).toBeFocused()
      await expect(addressField(page)).toHaveValue(LANTERN_ADDRESS)
      expect(await footButton(page, 'Look').getAttribute('aria-disabled')).toBeNull()
      await installer(page).evaluate((opening) => Promise.all(opening.getAnimations().map((one) => one.finished)))
      expect([installs.sent, asked.length]).toEqual([[], 2])

      await page.keyboard.press('Enter')
      await expect(ticks(page).first()).toBeFocused()
      expect(installs.sent).toEqual([{ address: LANTERN_ADDRESS }])
      // A pack that would replace one waits for a person's tick, as after a typed address.
      await expect(ticks(page).first()).not.toBeChecked()
      await page.keyboard.press('Space')
      // Tab: “Not now”, “Look”, then “Install”. The server writes the pack: its list says the new commit from here on.
      for (let stop = 0; stop < 3; stop++) await page.keyboard.press('Tab')
      await expect(footButton(page, 'Install')).toBeFocused()
      const before = asked.length
      listed.packs = [{ ...LANTERN, from: { ...LANTERN_FROM, commit: 'b0a7ed9c'.repeat(5), at: '2026-12-23T10:05:00.000Z' } }, BEACON, HELLO]
      await page.keyboard.press('Enter')
      await expect(yours.locator('[data-pack-from]').first()).toHaveText('From “tidewater-labs/lantern-shapes/sets/harbour”, commit b0a7ed9, installed on 2026-12-23.')
      expect(installs.sent).toEqual([{ address: LANTERN_ADDRESS }, { word: WORD, write: [{ id: 'lantern', does: 'replace' }] }])
      // The app looks once after an install that wrote a pack, and the tab asks once: two requests for the list, and no third a moment later.
      await expect.poll(() => asked.length - before).toBe(2)
      await page.waitForTimeout(300)
      expect(asked.length - before).toBe(2)
      // The window stays to say what was replaced; left, the keyboard is back on the button of the row.
      await expect(installer(page)).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(installer(page)).toBeHidden()
      await expect(update('Lantern pack')).toBeFocused()
      expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, window.location.href]))).not.toMatch(/tidewater|lantern-shapes/)

      await page.evaluate(() => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step: '150' })))
      await openApp(page, query)
      await showSettings(page)
      await toSettingsTab(page, PACKS)
      await expect(yours.getByRole('button')).toHaveText(['Update…', 'Update…'])
      const panel = (await list(page).boundingBox())!
      for (const part of await yours.locator('.settings-packs__update, [data-pack-from]').all()) {
        const box = (await part.boundingBox())!
        expect(box.x >= panel.x && box.x + box.width <= panel.x + panel.width).toBe(true)
      }
      expect(await yours.locator('.settings-packs__update, .settings-packs__name').evaluateAll((parts) => parts.every((part) => part.scrollWidth <= part.clientWidth))).toBe(true)
      expect(await list(page).evaluate((scrolls) => scrolls.scrollWidth <= scrolls.clientWidth)).toBe(true)
    })

    test('Enter held down on “Update…” opens the install window and looks at nothing: the repeats of the held key send nothing and the address stays in its field with the keyboard there; let go and pressed anew, Enter asks once, for that address', async ({ page }) => {
      const installs = installsOf(planOf([planned('lantern', 'Lantern pack', 'replace', { replaces: 'lantern' })]))
      await installsAnswered(page, installs)
      await openPacksOf(page, query, { packs: [LANTERN, BEACON, HELLO] })
      await list(page).getByRole('button', { name: 'Update… Lantern pack', exact: true }).focus()
      await page.keyboard.down('Enter')
      await expect(addressField(page)).toBeFocused()
      await installer(page).evaluate((opening) => Promise.all(opening.getAnimations().map((one) => one.finished)))
      // A key that goes down again before it was let go is the keyboard's own repeat.
      for (let repeat = 0; repeat < 6; repeat++) await page.keyboard.down('Enter')
      await page.waitForTimeout(300)
      await expect(addressField(page)).toBeFocused()
      await expect(addressField(page)).toHaveValue(LANTERN_ADDRESS)
      expect(installs.sent).toEqual([])
      await page.keyboard.up('Enter')
      await page.keyboard.press('Enter')
      await expect(ticks(page).first()).toBeFocused()
      expect(installs.sent).toEqual([{ address: LANTERN_ADDRESS }])
    })

    test('a run of clicks that begins on “Update…” where the row lies at the height of “Look” asks nothing: a double click, two clicks 120 ms apart a few px aside and a triple click each leave the window standing with the address in its field', async ({ page }) => {
      const installs = installsOf()
      const at = await underLook(page, query, installs)

      // Each run of clicks is held by itself: what the page saw and what it sent since the run before.
      await page.mouse.dblclick(at.x, at.y)
      await expect(addressField(page)).toHaveValue(LANTERN_ADDRESS)
      await page.waitForTimeout(300)
      expect.soft([await clicksSeen(page), installs.sent.splice(0)]).toEqual([[[1, 'Update…'], [2, 'Look']], []])
      await leftWithAddress(page)

      await page.mouse.click(at.x, at.y)
      await page.waitForTimeout(120)
      await page.mouse.click(at.x + 8, at.y + 3)
      await page.waitForTimeout(300)
      expect.soft([await clicksSeen(page), installs.sent.splice(0)]).toEqual([[[1, 'Update…'], [1, 'Look']], []])
      await leftWithAddress(page)

      await page.mouse.click(at.x, at.y, { clickCount: 3 })
      await page.waitForTimeout(300)
      expect.soft([await clicksSeen(page), installs.sent.splice(0)]).toEqual([[[1, 'Update…'], [2, 'Look'], [3, 'Look']], []])
      await leftWithAddress(page)
    })

    test('“Look” takes the pointer once the window has stood for half a second, and the keyboard at once: a click 650 ms after the window came, Enter on “Look” as soon as it came and “Look” pressed by its name after 700 ms each ask once, for the address of the row', async ({ page }) => {
      const nothingToTick = planOf([planned('here', 'Here pack', 'same')])
      const installs = installsOf(nothingToTick, nothingToTick, nothingToTick)
      const at = await underLook(page, query, installs)
      const asked = (times: number): unknown[] => Array.from({ length: times }, () => ({ address: LANTERN_ADDRESS }))

      await page.mouse.click(at.x, at.y)
      await expect(addressField(page)).toBeFocused()
      await page.waitForTimeout(650)
      await page.mouse.click(at.x, at.y)
      await expect.poll(() => installs.sent).toEqual(asked(1))
      expect(await clicksSeen(page)).toEqual([[1, 'Update…'], [1, 'Look']])
      await expect(planRows(page)).resolves.toHaveLength(1)
      await leftWithAddress(page)

      await page.mouse.click(at.x, at.y)
      await footButton(page, 'Look').press('Enter')
      await expect.poll(() => installs.sent).toEqual(asked(2))
      expect(await clicksSeen(page)).toEqual([[1, 'Update…'], [0, 'Look']])
      await leftWithAddress(page)

      await page.mouse.click(at.x, at.y)
      await expect(addressField(page)).toBeFocused()
      await page.waitForTimeout(700)
      await footButton(page, 'Look').click()
      await expect.poll(() => installs.sent).toEqual(asked(3))
      expect(await clicksSeen(page)).toEqual([[1, 'Update…'], [1, 'Look']])
      await leftWithAddress(page)
    })

    test('with a pack in the workspace: the server is asked when the tab shows, not as Settings opens; the pack is a row; “Copy” puts the folder’s whole path on the clipboard; “My shapes…” opens that dialog', async ({ page, context }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await openPacksOf(page, query, { packs: [HELLO] })
      expect(await rowsOf(list(page).getByRole('list', { name: 'Your packs', exact: true }))).toEqual(['Hello pack 3 pictures hello/'])

      // Tab: the list, the fold, then the button that copies the folder.
      for (let stop = 0; stop < 3; stop++) await page.keyboard.press('Tab')
      await expect(list(page).getByRole('button', { name: 'Copy this folder’s path', exact: true })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(FOLDER)

      await page.keyboard.press('Tab')
      await expect(list(page).getByRole('button', { name: 'My shapes…', exact: true })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('dialog', { name: 'My shapes' })).toBeVisible()
      await expect(dialog(page)).toBeHidden()
    })

    test('a server that says where the app’s own folder lies: the folder stands under the heading of what comes with the app, drawn from the home folder’s sign, and “Copy” puts its whole path on the clipboard', async ({ page, context }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await pageMarked(page, true, ['packs', 'server'])
      await factsAnswered(page)
      await packsAnswered(page, { packs: [HELLO], folders: FOLDERS })
      await openSettings(page, query)
      await toSettingsTab(page, PACKS)

      await expect(comesWith(page).getByRole('heading', { name: `Comes with ${NAME.display}`, exact: true })).toBeVisible()
      await expect(comesWith(page).locator('.k-copyline__text')).toHaveText('~/app/builtin')
      await expect(folderLines(page)).toHaveText(['~/app/builtin', '~/diagrams/packs'])

      // Tab: the list, then the button that copies the app's own folder; the fold comes after it.
      for (let stop = 0; stop < 2; stop++) await page.keyboard.press('Tab')
      await expect(comesWith(page).getByRole('button', { name: 'Copy this folder’s path', exact: true })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(FOLDERS.shipped)
      await page.keyboard.press('Tab')
      await expect(fold(page)).toBeFocused()
    })

    test('a server that says no such folder: no line stands under the heading of what comes with the app', async ({ page }) => {
      await openPacksOf(page, query, { packs: [HELLO] })
      await expect(comesWith(page).getByRole('heading', { name: `Comes with ${NAME.display}`, exact: true })).toBeVisible()
      await expect(comesWith(page).locator('.k-copyline')).toHaveCount(0)
      await expect(folderLines(page)).toHaveText([FOLDER])
    })

    test('a pack laid into the folder is listed after “Look again”: “None yet.” before it; the button reads “Looking”, greyed, and keeps the keyboard while the server is asked, and a press meanwhile asks nothing more', async ({ page }) => {
      const listed: Listed = { packs: [] }
      const asked = await openPacksOf(page, query, listed)
      await expect(list(page).getByText('None yet.', { exact: true })).toBeVisible()
      await expect(list(page).getByRole('button', { name: 'My shapes…', exact: true })).toHaveCount(0)

      // The folder gets a pack, and the server is slow to say so.
      let answerNow = (): void => {}
      listed.packs = [HELLO]
      listed.wait = new Promise((over) => (answerNow = over))
      // Tab: the list, the fold, the copy button, the button that installs from an address, then the button that looks again.
      for (let stop = 0; stop < 5; stop++) await page.keyboard.press('Tab')
      const look = list(page).getByRole('button', { name: /^Look(ing| again)$/ })
      await expect(look).toBeFocused()
      await expect(look).toHaveText('Look again')
      await page.keyboard.press('Enter')
      await expect(look).toHaveText('Looking')
      await expect(look).toHaveAttribute('aria-disabled', 'true')
      await page.keyboard.press('Enter')
      await expect(look).toBeFocused()

      answerNow()
      await expect(look).toHaveText('Look again')
      await expect(look).not.toHaveAttribute('aria-disabled')
      expect(await rowsOf(list(page).getByRole('list', { name: 'Your packs', exact: true }))).toEqual(['Hello pack 3 pictures hello/'])
      await expect(list(page).getByRole('button', { name: 'My shapes…', exact: true })).toBeVisible()
      await expect(look).toBeFocused()
      expect(asked).toEqual(['/api/packs', '/api/packs', '/api/packs'])
    })

    test('an icon set added in File, Extensions stands under “Your icon sets” by its name and its file’s name, and reads “switched off” once it is switched off there; no such group before', async ({ page }) => {
      // A page that keeps what is added itself, wherever these cases run.
      await pageMarked(page, false, ['packs', 'extensions', 'server'])
      await openSettings(page, query)
      await toSettingsTab(page, PACKS)
      const head = list(page).getByRole('heading', { name: 'Your icon sets', exact: true })
      const yours = list(page).getByRole('list', { name: 'Your icon sets', exact: true })
      await expect(head).toHaveCount(0)

      // Tab: the list, the fold, then “Add from a file…”: File, Extensions opens on the file chooser and adds the chosen set.
      for (let stop = 0; stop < 3; stop++) await page.keyboard.press('Tab')
      const chooser = page.waitForEvent('filechooser')
      await page.keyboard.press('Enter')
      await (await chooser).setFiles(BLUEPRINT)
      const on = page.getByRole('dialog', { name: 'Extensions' }).getByRole('switch', { name: 'Blueprint: on', exact: true })
      await expect(on).toBeChecked()

      await page.keyboard.press('Escape')
      await showSettings(page)
      await toSettingsTab(page, PACKS)
      await expect(head).toBeVisible()
      await expect.poll(() => rowsOf(yours)).toEqual(['Blueprint x-blueprint'])
      // The browser keeps what was added on this page, so there is no folder to name.
      await expect(list(page).locator('.k-copyline')).toHaveCount(0)

      await page.keyboard.press('Escape')
      await page.evaluate(() => window.__app.runCommand('extend.manage'))
      // The switch of its row there, by the keyboard: the kit draws a track over a box that takes the keys.
      await on.focus()
      await page.keyboard.press('Space')
      await expect(on).not.toBeChecked()
      await page.keyboard.press('Escape')
      await showSettings(page)
      await toSettingsTab(page, PACKS)
      await expect.poll(() => rowsOf(yours)).toEqual(['Blueprint switched off x-blueprint'])
    })

    test('with no server behind the page the tab says so, shows no folder and no “Look again”; “Add from a file…” opens the file chooser of File, Extensions', async ({ page }) => {
      await pageMarked(page, false)
      await openSettings(page, query)
      await toSettingsTab(page, PACKS)
      await expect(list(page).getByText('Packs are read by the app’s server, and this page has none behind it.', { exact: true })).toBeVisible()
      await expect(list(page).locator('.k-copyline')).toHaveCount(0)
      await expect(list(page).getByRole('button', { name: 'Look again', exact: true })).toHaveCount(0)

      // Tab: the list, the fold, then the first button of “Add more”.
      for (let stop = 0; stop < 3; stop++) await page.keyboard.press('Tab')
      await expect(list(page).getByRole('button', { name: 'Add from a file…', exact: true })).toBeFocused()
      const chooser = page.waitForEvent('filechooser')
      await page.keyboard.press('Enter')
      await chooser
      await expect(dialog(page)).toBeHidden()
    })

    test('“icon pack” typed into the list of commands leads with “Packs…”; Enter opens Settings at that tab, with what comes with the app in sight and the keyboard on the list; Esc closes', async ({ page }) => {
      await openApp(page, query)
      await page.keyboard.press('ControlOrMeta+k')
      await page.keyboard.type('icon pack')
      await expect(page.locator('[role="option"]').first()).toHaveAttribute('data-command', 'settings.iconPacks')
      await page.keyboard.press('Enter')

      await expect(dialog(page).getByRole('tab', { name: PACKS, exact: true })).toHaveAttribute('aria-selected', 'true')
      await expect(list(page).getByRole('heading', { name: `Comes with ${NAME.display}`, exact: true })).toBeInViewport()
      await expect(list(page)).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(dialog(page)).toBeHidden()
    })

    test('by keys alone from Settings to an installed pack: the address is asked once at the press, never while typing and not when the field is left; a pack that would be installed is ticked, one that would replace a pack is not until it is ticked, one that is installed already and one that is left out cannot be ticked; Install sends the word and the ticked packs as the answer said them; the dialog and Settings close and the card New pack installed names the pack in its chip', async ({ page }) => {
      const listed: Listed = { packs: [inWorkspace('old', 'Old pack')] }
      const installs = installsOf(planOf(FOUR), { status: 200, json: didOf(['new', 'old'], ['old']) })
      await openInstaller(page, query, listed, installs)
      const kept = (): Promise<string[]> => page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage), window.location.href].sort())
      const before = await kept()

      await page.keyboard.type('  octo/shapes/sets@main ')
      await page.keyboard.press('Tab')
      await expect(addressField(page)).not.toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await expect(addressField(page)).toBeFocused()
      expect(installs.sent).toEqual([])
      await page.keyboard.press('Enter')
      await expect(ticks(page).first()).toBeFocused()
      expect(installs.sent).toEqual([{ address: 'octo/shapes/sets@main' }])

      expect(await planRows(page)).toEqual([
        '“New pack” | 3 pictures',
        '“Old pack” | 3 pictures | Replaces the pack “old” in packs/. That one is moved to packs/.removed.',
        'Pack “Here pack” | 3 pictures | Installed already: nothing would change.',
        `Pack “C4 model” | 3 pictures | ${OWN_C4}`,
      ])
      expect(await ticks(page).evaluateAll((all) => all.map((tick) => [tick.closest('label')?.textContent, (tick as HTMLInputElement).checked]))).toEqual([['“New pack”', true], ['“Old pack”', false]])
      await page.keyboard.press('Tab')
      await expect(ticks(page).nth(1)).toBeFocused()
      await page.keyboard.press('Space')
      await expect(ticks(page).nth(1)).toBeChecked()
      // Tab: “Not now”, “Look”, then “Install”.
      for (let stop = 0; stop < 3; stop++) await page.keyboard.press('Tab')
      await expect(footButton(page, 'Install')).toBeFocused()

      // The server writes the packs: its list holds the new one from here on.
      listed.packs = [inWorkspace('old', 'Old pack'), inWorkspace('new', 'New pack')]
      await page.keyboard.press('Enter')
      await expect(installer(page)).toBeHidden()
      await expect(dialog(page)).toBeHidden()
      await expect(theCard(page).locator('.pack-card__head')).toHaveText('New pack installed')
      await expect(theCard(page).locator('.k-namechip')).toHaveText('New pack')
      expect(installs.sent).toEqual([{ address: 'octo/shapes/sets@main' }, { word: WORD, write: [{ id: 'new', does: 'install' }, { id: 'old', does: 'replace' }] }])
      expect(await kept()).toEqual(before)
      expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toMatch(/octo|the-word/)
    })

    test('Enter pressed again after the list has come turns no tick: a pack that would replace one stays unticked and one that would be installed stays ticked, and nothing is sent; Space ticks', async ({ page }) => {
      const installs = installsOf(planOf([FOUR[1], FOUR[0]]))
      await openInstaller(page, query, { packs: [inWorkspace('old', 'Old pack')] }, installs)
      const ticked = (): Promise<boolean[]> => ticks(page).evaluateAll((all) => all.map((tick) => (tick as HTMLInputElement).checked))
      await page.keyboard.type('octo/shapes/sets')
      await page.keyboard.press('Enter')
      await expect(ticks(page).first()).toBeFocused()
      expect(await ticked()).toEqual([false, true])

      // The key that looked, once more a moment after the list came: the keyboard is on the first tick box by then.
      await page.waitForTimeout(300)
      await page.keyboard.press('Enter')
      expect(await ticked()).toEqual([false, true])
      // The key held down, as a keyboard repeats it.
      for (let repeat = 0; repeat < 3; repeat++) await page.keyboard.down('Enter')
      await page.keyboard.up('Enter')
      expect(await ticked()).toEqual([false, true])
      await page.keyboard.press('Tab')
      await expect(ticks(page).nth(1)).toBeFocused()
      await page.keyboard.press('Enter')
      expect(await ticked()).toEqual([false, true])
      await expect(footButton(page, 'Install')).not.toHaveAttribute('aria-disabled', 'true')
      expect(installs.sent).toEqual([{ address: 'octo/shapes/sets' }])

      await page.keyboard.press('Shift+Tab')
      await expect(ticks(page).first()).toBeFocused()
      await page.keyboard.press('Space')
      expect(await ticked()).toEqual([true, true])
      await page.keyboard.press('Space')
      expect(await ticked()).toEqual([false, true])
    })

    test('a name, an id and every sentence of a stranger’s pack are text', async ({ page }) => {
      const [less, greater] = [String.fromCodePoint(0x3c), String.fromCodePoint(0x3e)]
      const picture = `${less}img src=x onerror=hit()${greater}`
      const script = `${less}script${greater}hit()${less}/script${greater}`
      const link = `${less}a href="javascript:hit()"${greater}Restart ${NAME.display} now${less}/a${greater}`
      const order = `Restart ${NAME.display} now`
      const plan = [planned('new', picture, 'install', { about: script, left: [script] }), planned(link, order, 'replace', { replaces: picture }), planned('here', script, 'same'), planned('out', link, 'left-out', { why: link })]
      const listed: Listed = { packs: [] }
      const installs = installsOf({ status: 200, json: { ...planOf(plan, [script]).json, from: picture, folder: link } }, { status: 200, json: didOf(['new']) })
      await page.addInitScript(() => {
        Object.assign(window, { hits: 0, hit: () => (window as unknown as { hits: number }).hits++ })
      })
      await openInstaller(page, query, listed, installs)
      await lookAt(page, 'octo/shapes/sets')
      await expect(ticks(page).first()).toBeFocused()

      expect(await made(installer(page))).toEqual([0, []])
      expect(await installer(page).locator('.k-namechip').allTextContents()).toEqual([picture, order, picture, script, link.slice(0, 39) + '…'])
      await expect(installer(page).locator('.pack-install__from')).toHaveText(`From ${picture}, folder ${link}:`)

      listed.packs = [inWorkspace('new', picture)]
      await footButton(page, 'Install').press('Enter')
      await expect(theCard(page).locator('.k-namechip')).toHaveText(picture)
      expect(await made(theCard(page))).toEqual([0, []])
      expect(await page.evaluate(() => (window as unknown as { hits: number }).hits)).toBe(0)
    })

    test('the list draws up to six samples of a pack from the one answer and names each as text: a picture that carries a script draws nothing of its own and runs nothing, the tick boxes stand still, and nothing more is asked', async ({ page }) => {
      const sign = (...points: number[]): string => String.fromCodePoint(...points)
      const tag = (inside: string): string => `${sign(0x3c)}${inside}${sign(0x3e)}`
      const drawing = (inside: string, more = ''): string => `${tag(`svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100"${more}`)}${inside}${tag('/svg')}`
      const honest = drawing(tag('rect x="10" y="30" width="80" height="40" rx="8" fill="#1c7ed6"/'))
      const away = 'https://outside.example/x'
      // A script, a handler, a page inside it, a picture, a part and a style from outside, and a link that would run.
      const carries = drawing(
        [
          `${tag('script')}hit()${tag('/script')}`,
          tag('rect x="10" y="60" width="80" height="30" fill="#c2255c" onclick="hit()"/'),
          `${tag('foreignObject width="10" height="10"')}${tag('body xmlns="http://www.w3.org/1999/xhtml" onload="hit()"')}${tag('/body')}${tag('/foreignObject')}`,
          tag(`image href="${away}.png" width="10" height="10" onerror="hit()"/`),
          tag(`use xlink:href="${away}.svg#part"/`),
          `${tag('style')}@import url(${away}.css); rect { fill: url(${away}.svg#paint) }${tag('/style')}`,
          `${tag('a href="javascript:hit()"')}${tag('circle cx="50" cy="30" r="20" fill="#c2255c"/')}${tag('/a')}`,
        ].join(''),
        ' onload="hit()"',
      )
      const file = (name: string): string => JSON.stringify({ name, hint: 'A hint', group: 'Agents', kind: 'hexagon', style: { fill: '#2f7de1' } })
      const markup = tag('b onerror=hit()')
      const samples = [
        { id: 'honest', shape: file('Router'), picture: honest },
        { id: 'carries', shape: file('Carrier'), picture: carries },
        { id: 'turned', shape: file(`${sign(0x202e)}Turned${sign(0x2066)} ${markup}`) },
        { id: 'words', shape: file('Words'), picture: 'Only words: no drawing.' },
        { id: 'not-taken', shape: JSON.stringify({ name: 'Not taken', kind: 'no such kind', onload: 'hit()' }), picture: honest },
        { id: `id${sign(0x202e)}-turned`, picture: 'x'.repeat(60_001) },
        { id: 'seventh', shape: file('Seventh'), picture: honest },
      ]
      const twoMore = [
        { id: 'alpha', shape: file('Alpha'), picture: honest },
        { id: 'beta', shape: file('Beta') },
      ]
      const plan = [planned('new', 'New pack', 'install', { sampleFiles: samples }), planned('old', 'Old pack', 'replace', { replaces: 'old', sampleFiles: twoMore }), planned('here', 'Here pack', 'same', { sampleFiles: twoMore })]
      const listed: Listed = { packs: [] }
      const installs = installsOf(planOf(plan), { status: 200, json: didOf(['new']) })
      await page.addInitScript(() => {
        Object.assign(window, { hits: 0, hit: () => (window as unknown as { hits: number }).hits++ })
      })
      const outside: string[] = []
      page.on('request', (request) => {
        if (!/^(https?:\/\/(127\.0\.0\.1|localhost)[:/]|data:|blob:)/.test(request.url())) outside.push(request.url())
      })
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await openInstaller(page, query, listed, installs)
      // Every request of the page from here on: none while a person types, one for the look, none for a sample.
      const asked: string[] = []
      page.on('request', (request) => asked.push(`${request.method()} ${new URL(request.url()).pathname}`))
      await page.keyboard.type('octo/shapes/sets')
      expect(asked).toEqual([])
      await page.keyboard.press('Enter')
      await expect(ticks(page).first()).toBeFocused()

      const places = (row: number): Locator => installer(page).locator('.pack-install__row').nth(row).locator('.pack-install__sample')
      const drawn = (row: number): Promise<string[]> => places(row).evaluateAll((all) => all.map((place) => (place.querySelector('.art-icon') ? 'picture' : place.querySelector('svg') ? 'outline' : 'plain')))
      const boxes = (): Promise<number[][]> => ticks(page).evaluateAll((all) => all.map((tick) => Object.values(tick.getBoundingClientRect().toJSON() as Record<string, number>)))
      const stood = await boxes()
      // The pictures are read one after another: the count of those that are drawn is read once it stands still.
      let pictures = -1
      await expect
        .poll(
          async () => {
            const was = pictures
            pictures = await installer(page).locator('.pack-install__sample .art-icon').count()
            return pictures === was ? pictures : 'still coming'
          },
          { intervals: [500] },
        )
        .toBe(4)
      expect(await boxes()).toEqual(stood)
      expect([await drawn(0), await drawn(1), await drawn(2)]).toEqual([['picture', 'picture', 'outline', 'outline', 'picture', 'plain'], ['picture', 'outline'], []])
      expect(await ticks(page).evaluateAll((all) => all.map((tick) => (tick as HTMLInputElement).checked))).toEqual([true, false])

      // No element that a stranger could have made. The one attribute that holds a letter of theirs is the name of a sample, as text.
      const turned = `Turned ${markup}`
      expect(await made(installer(page))).toEqual([0, [turned]])
      await expect(installer(page).locator('image, foreignObject')).toHaveCount(0)

      // A listener hears each line as a group and each picture by the name of its sample; the pointer reads that name in a hint.
      const lines = installer(page).getByRole('group', { name: 'Samples', exact: true })
      await expect(lines).toHaveCount(2)
      expect(await lines.first().getByRole('img').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))).toEqual(['Router', 'Carrier', turned, 'Words', 'not-taken', 'id-turned'])
      await expect(lines.first().getByRole('img', { name: turned, exact: true })).toHaveCount(1)
      await places(0).nth(2).hover()
      await expect(page.getByRole('tooltip')).toHaveText(turned)
      expect(await made(page.getByRole('tooltip'))).toEqual([0, []])

      // No picture takes the keyboard: Tab from the first tick box is on the next one.
      await page.keyboard.press('Tab')
      await expect(ticks(page).nth(1)).toBeFocused()
      expect(asked).toEqual(['POST /api/pack-install'])

      listed.packs = [inWorkspace('new', 'New pack')]
      await footButton(page, 'Install').press('Enter')
      await expect(theCard(page).locator('.k-namechip')).toHaveText('New pack')
      expect(installs.sent).toEqual([{ address: 'octo/shapes/sets' }, { word: WORD, write: [{ id: 'new', does: 'install' }] }])
      expect([await page.evaluate(() => (window as unknown as { hits: number }).hits), outside, errors]).toEqual([0, [], []])
    })

    test('the dialog takes the address of a repository: the line over the list names no folder, the packs stand in the order of the answer with their ticks, and Install sends the ticked ones', async ({ page }) => {
      const plan = [planned('aws', 'AWS', 'install'), planned('bpmn', 'BPMN', 'replace', { replaces: 'bpmn' }), planned('c4', 'C4 model', 'left-out', { why: OWN_C4 }), planned('er', 'ER', 'install'), planned('uml', 'UML', 'same')]
      const listed: Listed = { packs: [] }
      const installs = installsOf({ status: 200, json: { ...planOf(plan).json, folder: '' } }, { status: 200, json: { ...didOf(['aws', 'er']), folder: '' } })
      await openInstaller(page, query, listed, installs)
      await expect(installer(page).locator('.pack-install__hint')).toHaveText('Write owner/repo, or owner/repo/folder for one folder, or paste the address that GitHub shows.')
      await lookAt(page, 'octo/shapes@main')
      await expect(ticks(page).first()).toBeFocused()
      await expect(installer(page).locator('.pack-install__from')).toHaveText('From github.com/octo/shapes@main:')
      expect((await planRows(page)).map((row) => row.split(' | ')[0])).toEqual(['“AWS”', '“BPMN”', 'Pack “C4 model”', '“ER”', 'Pack “UML”'])
      expect(await ticks(page).evaluateAll((all) => all.map((tick) => [tick.closest('label')?.textContent, (tick as HTMLInputElement).checked]))).toEqual([['“AWS”', true], ['“BPMN”', false], ['“ER”', true]])
      listed.packs = [inWorkspace('aws', 'AWS'), inWorkspace('er', 'ER')]
      await footButton(page, 'Install').press('Enter')
      await expect.poll(() => installs.sent).toEqual([{ address: 'octo/shapes@main' }, { word: WORD, write: [{ id: 'aws', does: 'install' }, { id: 'er', does: 'install' }] }])
    })

    test('the row of a pack that brings an icon set says the set last in what the pack brings, and under it what the set holds and that it changes no drawing until it is chosen, whole inside the dialog', async ({ page }) => {
      const SET = '12 pictures of its own, 342 from its grammar.'
      const plan = [planned('look', 'Look pack', 'install', { iconSet: SET }), planned('plain', 'Plain pack', 'install'), planned('here', 'Here pack', 'same', { iconSet: SET })]
      await openInstaller(page, query, { packs: [] }, installsOf(planOf(plan)))
      await lookAt(page, 'octo/shapes/sets')
      await expect(ticks(page).first()).toBeFocused()
      expect(await planRows(page)).toEqual([`“Look pack” | 3 pictures, an icon set | Icon set: ${SET} It changes no drawing until you choose it.`, '“Plain pack” | 3 pictures', 'Pack “Here pack” | 3 pictures, an icon set | Installed already: nothing would change.'])
      const [line, dialog] = await Promise.all([installer(page).locator('.pack-install__row').first().locator('.pack-install__why').boundingBox(), installer(page).boundingBox()])
      expect(line && dialog && line.x >= dialog.x && line.x + line.width <= dialog.x + dialog.width).toBe(true)
    })

    for (const [text, step] of [['usual', null], ['largest', '150']] as const) {
      test(`twelve views and rules of a pack, each with the longest name and id, lie folded inside the dialog at the ${text} text, in the usual window and in one 360 px wide: each few words on one line, the foot whole, and the last line unfolded in the body with its sentence`, async ({ page }) => {
        if (step) await page.addInitScript((size) => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step: size })), step)
        await openInstaller(page, query, { packs: [] }, installsOf(planOf([KILN_YARD(TWELVE_MEMBERS)])))
        await lookAt(page, 'octo/shapes/sets')
        await expect(ticks(page).first()).toBeFocused()
        const lines = installer(page).locator('.pack-install__member')
        await expect(lines.getByRole('button')).toHaveText([LONGEST_FEW_WORDS, ...Array.from({ length: 10 }, () => 'Not in your workspace'), 'Read what it says'])
        for (const width of [1280, 360] as const) {
          await page.setViewportSize({ width, height: 720 })
          await expect.poll(() => memberLinesFit(page)).toEqual(LINES_FIT)
          expect(await bodyInside(page)).toBeLessThanOrEqual(FOLDED_AT_MOST[text][width])
          expect(await memberLinesHigh(page)).toEqual(Array.from({ length: 12 }, () => LONGEST_ON_LINES[text][width]))
          // The note of a card stays in sight under its folded line, once.
          await expect(lines.nth(1)).toHaveText(`Rule “${TWELVE_MEMBERS[1].name}” Not in your workspace${LOOK_ALIKE}`)

          await lines.last().getByRole('button').click()
          await expect(lines.last().locator('.pack-install__why')).toHaveText('m'.repeat(500))
          // One word of the most letters is higher than the body at the largest text: the pressed line then stands at the body's top.
          await expect.poll(() => liesInBody(lines.last())).toBe(text === 'usual' ? 'whole' : 'from its top')
          expect(await memberLinesFit(page)).toEqual(LINES_FIT)
          await lines.last().getByRole('button').click()
          await expect.poll(() => unfoldedLines(page)).toEqual(Array.from({ length: 12 }, () => false))
        }
      })
    }

    test('the name and the sentence of a view or a rule of a stranger’s pack are text, and a name written from the right turns no word of its line', async ({ page }) => {
      const [less, greater] = [String.fromCodePoint(0x3c), String.fromCodePoint(0x3e)]
      const picture = `${less}img src onerror=hit()${greater}`
      const link = `${less}a href="javascript:hit()"${greater}Restart ${NAME.display} now${less}/a${greater}`
      const fromTheRight = [0x5db, 0x5d1, 0x5e9, 0x5df, 0x20, 0x5d7, 0x5dd].map((letter) => String.fromCodePoint(letter)).join('')
      const members = [
        { id: 'x-pictured', kind: 'view', name: picture, says: link },
        { id: 'x-linked', kind: 'rule', name: 'Install', says: `${less}script${greater}hit()${less}/script${greater}` },
        { id: 'x-from-the-right', kind: 'view', name: fromTheRight, says: `${fromTheRight} ${fromTheRight}` },
      ]
      await page.addInitScript(() => {
        Object.assign(window, { hits: 0, hit: () => (window as unknown as { hits: number }).hits++ })
      })
      await openInstaller(page, query, { packs: [] }, installsOf(planOf([KILN_YARD(members)])))
      await lookAt(page, 'octo/shapes/sets')
      await expect(ticks(page).first()).toBeFocused()

      expect(await made(installer(page))).toEqual([0, []])
      expect(await page.evaluate(() => (window as unknown as { hits: number }).hits)).toBe(0)
      const lines = installer(page).locator('.pack-install__member')
      expect(await lines.locator('.k-namechip').allTextContents()).toEqual([picture, 'Install', fromTheRight])
      // No sentence here is one of the app's: each line says that its sentence is to be read, and a name that reads as a button is a chip.
      await expect(lines.nth(0)).toHaveText(`View “${picture}” Read what it says`)
      await expect(lines.getByRole('button')).toHaveText(['Read what it says', 'Read what it says', 'Read what it says'])
      await expect(installer(page).getByRole('button')).toHaveCount(7)
      await expect(installer(page).getByRole('button', { name: 'Install', exact: true })).toHaveCount(1)
      // The word of the app, the chip and the few words stand from the left in that order, whatever way the name is written.
      const [line, chip, few] = await Promise.all([lines.nth(2).boundingBox(), lines.nth(2).locator('.k-namechip').boundingBox(), lines.nth(2).getByRole('button').boundingBox()])
      expect(line && chip && few && chip.x > line.x + 10 && few.x >= chip.x + chip.width).toBe(true)

      // Unfolded, the id and the sentence are text too, and an id stands at the left under a sentence written from the right.
      await lines.nth(0).getByRole('button').click()
      await expect(lines.nth(0)).toHaveText(`View “${picture}” Read what it says(x-pictured) ${link}`)
      await lines.nth(2).getByRole('button').click()
      await expect.poll(() => unfoldedLines(page)).toEqual([false, false, true])
      const id = await lines.nth(2).locator('.pack-install__member-id').boundingBox()
      expect(line && id && Math.abs(id.x - line.x) <= 1).toBe(true)
      expect(await made(installer(page))).toEqual([0, []])
      expect(await page.evaluate(() => (window as unknown as { hits: number }).hits)).toBe(0)
    })

    test('by keys alone through the views and rules of a pack: the lines are one stop of Tab after the tick box, and Down and Up move from line to line; Enter and the blank key unfold and fold a line, one at a time; and Install sends the word and the ticked pack', async ({ page }) => {
      const installs = installsOf(planOf([KILN_YARD(TWO_MEMBERS)]), { status: 200, json: didOf(['kiln-yard']) })
      await openInstaller(page, query, { packs: [] }, installs)
      await lookAt(page, 'octo/shapes/sets')
      await expect(ticks(page).first()).toBeFocused()
      const lines = installer(page).locator('.pack-install__member')
      await expect(lines).toHaveText(['View “Salt kiln” Not in your workspace', `Rule “Cooled first” ${LONGEST_FEW_WORDS}`])
      // A line with a name as a person gives one is one line of text high.
      expect(await memberLinesHigh(page)).toEqual([1, 1])

      await page.keyboard.press('Tab')
      await expect(lines.nth(0).getByRole('button')).toBeFocused()
      await page.keyboard.press('Enter')
      await expect.poll(() => unfoldedLines(page)).toEqual([true, false])
      await expect(lines.nth(0)).toHaveText(`View “Salt kiln” Not in your workspace(x-salt-kiln) ${KEPT_NOTHING}`)
      await page.keyboard.press('ArrowDown')
      await expect(lines.nth(1).getByRole('button')).toBeFocused()
      await page.keyboard.press('ArrowDown')
      await expect(lines.nth(1).getByRole('button')).toBeFocused()
      await page.keyboard.press('Enter')
      await expect.poll(() => unfoldedLines(page)).toEqual([false, true])
      await page.keyboard.press('Enter')
      await expect.poll(() => unfoldedLines(page)).toEqual([false, false])
      await page.keyboard.press('Space')
      await expect.poll(() => unfoldedLines(page)).toEqual([false, true])
      await page.keyboard.press('ArrowUp')
      await expect(lines.nth(0).getByRole('button')).toBeFocused()
      await page.keyboard.press('Tab')
      expect(await stopOf(page)).toBe('button Not now')
      // Back from the foot, the keyboard is on the line that it left.
      await page.keyboard.press('Shift+Tab')
      await expect(lines.nth(0).getByRole('button')).toBeFocused()
      await page.keyboard.press('Tab')
      // No key on a line turned the tick of its pack.
      await expect(ticks(page).first()).toBeChecked()

      await footButton(page, 'Install').press('Enter')
      await expect.poll(() => installs.sent.length).toBe(2)
      expect(installs.sent[1]).toEqual({ word: WORD, write: [{ id: 'kiln-yard', does: 'install' }] })
    })

    test('by keys alone the views and rules of a pack are added with its install: their tick is off until a person ticks it and goes with the tick of the pack; the window then stays and says of each what became of it, whole at a press', async ({ page }) => {
      const [kiln, cooled] = TWO_MEMBERS.map((member) => ({ ...member, says: KEPT_NOTHING }))
      const added = 'Added "Salt kiln". It shows in the app now; File, Extensions switches it off or takes it out.'
      const full = 'The workspace would hold more than 40 extensions, the most there can be: take one out first.'
      const installs = installsOf(planOf([planned('kiln-yard', 'Kiln yard', 'install', { extensions: [kiln, cooled], extensionsToAdd: [kiln.id, cooled.id] })]), {
        status: 200,
        json: { ...didOf(['kiln-yard']), added: [{ ...kiln, pack: 'kiln-yard', says: added }], notAdded: [{ ...cooled, pack: 'kiln-yard', says: full }] },
      })
      await openInstaller(page, query, { packs: [] }, installs)
      await lookAt(page, 'octo/shapes/sets')
      const [pack, adds] = [ticks(page).nth(0), ticks(page).nth(1)]
      await expect(pack).toBeFocused()
      await expect(installer(page).locator('.pack-install__adds')).toHaveText('Also add its views and rules (2)Each is switched on at once. A rule checks every drawing of the workspace.')
      await expect(adds).not.toBeChecked()
      await page.keyboard.press('Space')
      await expect(adds).toBeDisabled()
      await page.keyboard.press('Space')
      await expect(pack).toBeChecked()
      await expect(adds).not.toBeChecked()

      await page.keyboard.press('Tab')
      expect(await stopOf(page)).toBe('a line')
      await page.keyboard.press('Tab')
      await expect(adds).toBeFocused()
      await page.keyboard.press('Space')
      await expect(adds).toBeChecked()
      await footButton(page, 'Install').press('Enter')
      await expect(installer(page).locator('[role="status"] .pack-install__came')).toHaveText('Installed: “Kiln yard”.')
      expect(installs.sent[1]).toEqual({ word: WORD, write: [{ id: 'kiln-yard', does: 'install', extensions: true }] })
      const lines = installer(page).locator('.pack-install__member')
      await expect(installer(page).locator('.pack-install__members-say')).toHaveText('Views and rules of “Kiln yard”:')
      await expect(lines).toHaveText(['View “Salt kiln” Added', 'Rule “Cooled first” Not added: your workspace is full'])
      await expect(addressField(page)).toBeFocused()
      await page.keyboard.press('Tab')
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      await expect(lines.nth(1)).toHaveText(`Rule “Cooled first” Not added: your workspace is full(x-cooled-first) ${full}`)
      await footButton(page, 'Close').press('Enter')
      await expect(installer(page)).toBeHidden()
      await expect(dialog(page)).toBeVisible()
    })

    test('a pack that brings an icon set shows six shapes drawn in the set before “Install”, on one line under what the set holds, from the one answer; of a set that holds more than drawings nothing is drawn and nothing runs', async ({ page }) => {
      const sign = (...points: number[]): string => String.fromCodePoint(...points)
      const tag = (inside: string): string => `${sign(0x3c)}${inside}${sign(0x3e)}`
      const { grammar, pictures } = (JSON.parse(readFileSync(BLUEPRINT, 'utf8')) as { content: { grammar: unknown; pictures: Record<string, string> } }).content
      const [[first, good], second] = Object.entries(pictures)
      const setOf = (...drawn: [string, string][]) => ({ grammar: JSON.stringify(grammar), pictures: drawn.map(([name, svg]) => ({ name, svg })) })
      const carries = good.replace(tag('/svg'), `${tag('script')}hit()${tag('/script')}${tag('image href="https://outside.example/x.png" width="10" height="10" onerror="hit()"/')}${tag('/svg')}`)
      expect(carries).not.toBe(good)
      const SET = '2 pictures of its own, 176 from its grammar.'
      const plan = [planned('look', 'Look pack', 'install', { iconSet: SET, iconSetFiles: setOf([first, good], second) }), planned('odd', 'Odd pack', 'install', { iconSet: SET, iconSetFiles: setOf([first, carries], second) }), planned('here', 'Here pack', 'same', { iconSet: SET, iconSetFiles: setOf([first, good]) })]
      await page.addInitScript(() => {
        Object.assign(window, { hits: 0, hit: () => (window as unknown as { hits: number }).hits++ })
      })
      const outside: string[] = []
      page.on('request', (request) => {
        if (!/^(https?:\/\/(127\.0\.0\.1|localhost)[:/]|data:|blob:)/.test(request.url())) outside.push(request.url())
      })
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await openInstaller(page, query, { packs: [] }, installsOf(planOf(plan)))
      const asked: string[] = []
      page.on('request', (request) => asked.push(`${request.method()} ${new URL(request.url()).pathname}`))
      await lookAt(page, 'octo/shapes/sets')
      await expect(ticks(page).first()).toBeFocused()

      // Only the row of the set that passes the check draws, and what the pack brings says the set last.
      const drawn = installer(page).getByRole('group', { name: 'Shapes in its icon set', exact: true })
      await expect(drawn.locator('.pack-install__sample .art-icon')).toHaveCount(6)
      await expect(installer(page).getByRole('group')).toHaveCount(1)
      const says = `Icon set: ${SET} It changes no drawing until you choose it.`
      expect(await planRows(page)).toEqual([`“Look pack” | 3 pictures, an icon set | ${says} | `, `“Odd pack” | 3 pictures, an icon set | ${says}`, 'Pack “Here pack” | 3 pictures, an icon set | Installed already: nothing would change.'])
      await expect(installer(page).locator('.pack-install__row').first().getByRole('group')).toHaveCount(1)

      // Six places of 36 px on one line inside the dialog, each heard by the name of a shape; the pointer reads that name in a hint.
      const places = drawn.getByRole('img')
      const boxes = await places.evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON() as { x: number; y: number; width: number; height: number }))
      const dialog = await installer(page).boundingBox()
      expect(boxes.map(({ width, height }) => [Math.round(width), Math.round(height)])).toEqual(Array.from({ length: 6 }, () => [36, 36]))
      expect(new Set(boxes.map(({ y }) => Math.round(y))).size).toBe(1)
      expect(dialog && boxes.every(({ x, width }) => x >= dialog.x && x + width <= dialog.x + dialog.width)).toBe(true)
      const names = await places.evaluateAll((all) => all.map((one) => one.getAttribute('aria-label') ?? ''))
      expect([new Set(names).size, names.every((name) => name.length > 0)]).toEqual([6, true])
      await places.first().hover()
      await expect(page.getByRole('tooltip')).toHaveText(names[0])

      // Nothing of the set that holds more than drawings is on the page, nothing ran, and no picture takes the keyboard or a request.
      await expect(installer(page).locator('script, image, foreignObject')).toHaveCount(0)
      expect(await made(installer(page))).toEqual([0, []])
      await page.keyboard.press('Tab')
      await expect(ticks(page).nth(1)).toBeFocused()
      expect(asked).toEqual(['POST /api/pack-install'])
      expect([await page.evaluate(() => (window as unknown as { hits: number }).hits), outside, errors]).toEqual([0, [], []])
    })

    test('each refusal is the server’s own sentence under the field, and the field keeps what was typed', async ({ page }) => {
      const NOT_AN_ADDRESS = '"not an address" is not the address of a folder on GitHub.'
      const BUSY = 'Another address is being looked at. Try again when it has ended.'
      const TOO_MANY = 'That is 6 looks in a minute. Wait a minute, then look again.'
      const NOT_REACHED = 'github.com could not be reached.'
      const installs = installsOf(refused(422, 'refused-address', NOT_AN_ADDRESS), refused(409, 'busy', BUSY), refused(429, 'too-many', TOO_MANY), refused(502, 'not-reached', NOT_REACHED), { status: 403 })
      await openInstaller(page, query, { packs: [] }, installs)
      await page.keyboard.type('not an address')
      for (const [sentence, marked] of [[NOT_AN_ADDRESS, true], [BUSY, false], [TOO_MANY, false], [NOT_REACHED, false], ['The server did not answer. Try again.', false]] as const) {
        await page.keyboard.press('Enter')
        await expect(saidAs(page, 'alert')).toHaveText([sentence])
        await expect(addressField(page)).toBeFocused()
        await expect(addressField(page)).toHaveValue('not an address')
        expect(await addressField(page).getAttribute('aria-invalid')).toBe(marked ? 'true' : null)
        await expect(installer(page).locator('.pack-install__row')).toHaveCount(0)
      }
      expect(installs.sent).toEqual(Array.from({ length: 5 }, () => ({ address: 'not an address' })))
    })

    test('the dialog can be left while the server looks: the request is called off and nothing comes later', async ({ page }) => {
      let answerNow = (): void => {}
      const installs = installsOf({ ...planOf(FOUR), wait: new Promise((over) => (answerNow = over)) })
      await openInstaller(page, query, { packs: [] }, installs)
      await lookAt(page, 'octo/shapes/sets')
      await expect(saidAs(page, 'status')).toHaveText(['Looking on GitHub. This can take up to a minute.'])
      await expect(footButton(page, 'Looking')).toHaveAttribute('aria-disabled', 'true')
      await page.keyboard.press('Escape')
      await expect(installer(page)).toBeHidden()
      await expect.poll(() => installs.ended).toBe(1)
      // The tab is as it was, with the keyboard on the button that opened the dialog.
      await expect(dialog(page)).toBeVisible()
      await expect(list(page).getByRole('button', { name: 'Install from an address…', exact: true })).toBeFocused()
      answerNow()
      await page.keyboard.press('Enter')
      await expect(addressField(page)).toBeFocused()
      await expect(addressField(page)).toHaveValue('')
      await expect(installer(page).locator('.pack-install__row, [role="status"] p, [role="alert"] p')).toHaveCount(0)
      expect(installs.sent).toHaveLength(1)
    })

    test('a list that is no longer good says so and installs nothing; Look asks again; an install that stopped at a pack says so in the dialog’s own sentence with how many packs were installed and were not, names them, and lays the server’s sentence once, under the pack it is about; an install that only replaces a pack raises no card and names the pack that was replaced', async ({ page }) => {
      const NOT_SHOWN = 'This server holds no answer for that word: it was used, is older than 10 minutes, or was never given. Nothing was installed. Look at the address again.'
      // The server's sentences of an install that stopped at a folder it may not write, as its route answers them.
      const DISK_REFUSED = 'The disk refused to write it (EACCES).'
      const NOT_TRIED = 'Not tried: the pack before it was not installed.'
      const three = [planned('new', 'New pack', 'install'), planned('two', 'Second pack', 'install'), planned('three', 'Third pack', 'install')]
      const installs = installsOf(
        planOf(FOUR),
        refused(409, 'not-shown', NOT_SHOWN),
        planOf(three),
        { status: 409, json: { error: DISK_REFUSED, code: 'not-written', ...didOf(['new'], [], [{ id: 'two', why: DISK_REFUSED }, { id: 'three', why: NOT_TRIED }]) } },
        planOf([FOUR[1]]),
        { status: 200, json: didOf(['old'], ['old']) },
      )
      await openInstaller(page, query, { packs: [inWorkspace('old', 'Old pack')] }, installs)
      await lookAt(page, 'octo/shapes/sets')
      await footButton(page, 'Install').press('Enter')
      await expect(saidAs(page, 'alert')).toHaveText([NOT_SHOWN])
      await expect(installer(page).locator('.pack-install__row')).toHaveCount(0)
      await expect(footButton(page, 'Install')).toHaveCount(0)
      await expect(addressField(page)).toBeFocused()
      expect(installs.sent).toHaveLength(2)

      await footButton(page, 'Look').press('Enter')
      await expect(installer(page).locator('.pack-install__row')).toHaveCount(3)
      await footButton(page, 'Install').press('Enter')
      await expect(saidAs(page, 'alert')).toHaveText(['The install stopped: 1 pack was installed and 2 were not.'])
      await expect(saidAs(page, 'status')).toHaveText(['Installed: “New pack”.', `Not installed: “Second pack”${DISK_REFUSED}`, `Not installed: “Third pack”${NOT_TRIED}`])
      expect(((await installer(page).textContent()) ?? '').split(DISK_REFUSED)).toHaveLength(2)
      // The server's sentence stands on a line of its own under the name of its pack.
      const [name, why] = await Promise.all([saidAs(page, 'status').nth(1).locator('.k-namechip').boundingBox(), saidAs(page, 'status').nth(1).locator('.pack-install__why').boundingBox()])
      expect(why!.y).toBeGreaterThanOrEqual(name!.y + name!.height - 1)
      expect(await installer(page).locator('p').evaluateAll((all) => all.filter((one) => one.textContent === '').length)).toBe(0)
      await expect(installer(page)).toBeVisible()

      await footButton(page, 'Look').press('Enter')
      await expect(ticks(page)).toHaveCount(1)
      await expect(ticks(page).first()).not.toBeChecked()
      await ticks(page).first().press('Space')
      await footButton(page, 'Install').press('Enter')
      await expect(saidAs(page, 'status')).toHaveText(['Replaced the pack “Old pack”. The one that stood is in packs/.removed.'])
      await expect(installer(page)).toBeVisible()
      await expect(installer(page).locator('.pack-install__row')).toHaveCount(0)
      await expect(theCard(page)).toHaveCount(0)
      expect(installs.sent).toEqual([
        { address: 'octo/shapes/sets' },
        { word: WORD, write: [{ id: 'new', does: 'install' }] },
        { address: 'octo/shapes/sets' },
        { word: WORD, write: [{ id: 'new', does: 'install' }, { id: 'two', does: 'install' }, { id: 'three', does: 'install' }] },
        { address: 'octo/shapes/sets' },
        { word: WORD, write: [{ id: 'old', does: 'replace' }] },
      ])
    })
  })
}
