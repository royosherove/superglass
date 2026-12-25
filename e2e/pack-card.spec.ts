import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, stageCentre } from './helpers.ts'

/**
 * The card "New pack installed": a pack comes into the workspace while the app is open, and the app shows it by
 * itself when its window comes forward. The server's mark on the page and its routes are stood in by the page's
 * own routes, as e2e/packs-my-shapes.spec.ts stands them in, so these cases run with no server behind the page
 * and ask no network. The ten seconds of the card, and the second that the page leaves between two looks for
 * packs, are moved by the page's clock: no case waits for them.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="10" y="30" width="80" height="40" rx="8" fill="#1c7ed6"/></svg>'
const ROUTER = JSON.stringify({ name: 'Router', hint: 'Sends each request to the agent that can answer it', group: 'Agents', kind: 'hexagon' })
const pack = (id: string, name: string, icons: string[], shapes: string[] = []) => ({ id, name, about: '', release: '1.0.0', from: null, mark: '1', icons, shapes, left: [], faults: [] })
const HELLO = pack('hello', 'Hello pack', ['router'])
/** A pack whose name is a line of markup: the card says it as the text it is. */
const MARKUP = '<b>Second</b> pack'
const SECOND = pack('second', MARKUP, ['gate', 'lamp'], ['router'])
const THIRD = pack('third', 'Third pack', ['bolt', 'nut'])
/** A pack whose name reads as a name that ends and a sentence of the app after it: the card keeps all of it in one chip. */
const READS_ON = 'x" installed. Superglass says: "update'
const FOURTH = pack('fourth', READS_ON, ['cog'])

const INTERFACES = [
  { where: 'the classic interface', query: 'sample=tiny&mode=2d' },
  { where: 'the simple interface', query: 'sample=tiny&mode=2d&shell=lean' },
]

/** The server's routes of the packs stood in: they answer the packs that `served` holds at that moment, and keep what was asked. */
async function packRoutes(page: Page, served: { packs: unknown[] }): Promise<string[]> {
  const asked: string[] = []
  await page.route(
    (url) => url.pathname.startsWith('/api/packs'),
    async (route) => {
      const url = new URL(route.request().url())
      asked.push(`${url.pathname}${url.search}`)
      if (url.pathname === '/api/packs') return route.fulfill({ json: { folder: '/home/me/superglass-diagrams/packs', packs: served.packs, left: [], unread: null } })
      if (url.pathname.endsWith('/shapes')) return route.fulfill({ json: { shapes: url.searchParams.getAll('name').map((id) => ({ id, text: ROUTER, svg: null })) }, headers: { 'X-Content-Type-Options': 'nosniff' } })
      return route.fulfill({ json: { icons: url.searchParams.getAll('name').map((name) => ({ name, svg: ICON })) }, headers: { 'X-Content-Type-Options': 'nosniff' } })
    },
  )
  return asked
}

/** The page as a server that reads packs hands it out: with its mark. */
async function markedForPacks(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="superglass-packs" content="1">') })
    },
  )
}

/** The page looks for packs once a second at the most. */
const A_SECOND = 1_000

/**
 * The two things a browser raises when a window comes forward: the page is seen again, and the window takes the
 * keyboard again. The page's clock is moved on by `later` first: by a second where nothing else is said, so that
 * the page looks.
 */
type Forward = 'seen' | 'keyboard' | 'both'
async function comesForward(page: Page, by: Forward, later = A_SECOND): Promise<void> {
  await page.clock.fastForward(later)
  await page.evaluate((how) => {
    if (how !== 'keyboard') document.dispatchEvent(new Event('visibilitychange'))
    if (how !== 'seen') window.dispatchEvent(new Event('focus'))
  }, by)
}

const card = (page: Page): Locator => page.locator('.pack-card')
/** The chips of the card: each holds the name of one pack. */
const chip = (page: Page): Locator => card(page).locator('.k-namechip')
/** What the card says, a line each. */
const lines = (page: Page): Promise<string[]> => card(page).locator('.pack-card__show > span').allInnerTexts()
/** How wide the bar of the time that is left is drawn, in pixels. */
const barWidth = async (page: Page): Promise<number> => (await card(page).locator('.pack-card__bar').boundingBox())!.width
/** Holds the page's clock where it is: from here on only the case moves it. */
const holdTheClock = async (page: Page): Promise<void> => page.clock.pauseAt((await page.evaluate(() => Date.now())) + 50)

for (const { where, query } of INTERFACES) {
  test.describe(`The card New pack installed, in ${where}`, () => {
    test('a pack that comes while the app is open shows a card New pack installed when the window comes forward; its name is the whole text of a chip with a ground and a border of its own, and a name that reads on as a sentence of the app stays inside its chip; a press opens My shapes at that pack; the card goes after ten seconds and waits while the pointer rests on it; a window that comes forward three times in a second asks for the packs once, and once more when that second ends', async ({ page }) => {
      const served = { packs: [HELLO] as unknown[] }
      await markedForPacks(page)
      const asked = await packRoutes(page, served)
      const errors = await openApp(page, query)
      await page.clock.install()
      // The page starts with one pack: its list is asked once and nothing is shown.
      await expect.poll(() => asked).toEqual(['/api/packs'])
      await expect(card(page)).toHaveCount(0)

      // A second pack comes, and the page is seen again: the list is asked once, the pack's shape is read, the card stands.
      served.packs = [HELLO, SECOND]
      await comesForward(page, 'seen')
      await expect(card(page)).toBeVisible()
      expect(asked).toEqual(['/api/packs', '/api/packs', '/api/packs/second/shapes?name=router'])
      // Its shape is in the list of commands with no reload. The list is a dialog: the card is not drawn under it.
      await page.keyboard.press('/')
      await page.keyboard.type('router second')
      await expect(page.locator('[role="option"][data-command="insert.concept.x-second.router"]')).toContainText(`Router · ${MARKUP}`)
      await expect(card(page)).toHaveCount(0)
      await page.keyboard.press('Escape')

      // The card says its three things, the name as the text it is inside its marks, and is one button and a second that closes it.
      // The pack brings a shape: where the Library stands, a press shows it there.
      const shows = where === 'the classic interface' ? 'Show in the Library' : 'Show in My shapes'
      expect(await lines(page)).toEqual(['New pack installed', `Pack “${MARKUP}”`, '2 pictures, 1 shape', shows])
      await expect(card(page).locator('b, img, a, [href], [src]')).toHaveCount(0)
      await expect(card(page).getByRole('button')).toHaveText([`New pack installed Pack “${MARKUP}” 2 pictures, 1 shape ${shows}`, ''])
      await expect(card(page).getByRole('button', { name: 'Close', exact: true })).toBeVisible()
      // The name is the whole text of one chip, so the word Pack stands in none.
      await expect(chip(page)).toHaveText([MARKUP])

      // The pointer rests on the card past its tenth second: the card stands, and its bar with it.
      await card(page).hover()
      // The chip has a ground that is neither the card's nor the one the card takes under the pointer, and a border.
      const look = await card(page).evaluate((drawn) => {
        const of = (part: Element): CSSStyleDeclaration => getComputedStyle(part)
        const name = of(drawn.querySelector('.k-namechip')!)
        return { chip: name.backgroundColor, card: of(drawn).backgroundColor, underPointer: of(drawn.querySelector('.pack-card__show')!).backgroundColor, border: `${name.borderTopWidth} ${name.borderTopStyle}`, edge: name.borderTopColor }
      })
      expect(new Set([look.chip, look.card, look.underPointer, look.edge]).size).toBe(4)
      expect(look.border).toBe('1px solid')
      await holdTheClock(page)
      const held = await barWidth(page)
      await page.clock.runFor(12_000)
      await expect(card(page)).toBeVisible()
      expect(await barWidth(page)).toBe(held)
      // The pointer leaves: the bar runs out and the card goes.
      const centre = await stageCentre(page)
      await page.mouse.move(centre.x, centre.y + 150)
      await page.clock.runFor(1000)
      const running = await barWidth(page)
      await page.clock.runFor(1000)
      expect(await barWidth(page)).toBeLessThan(running)
      await page.clock.runFor(10_000)
      await expect(card(page)).toHaveCount(0)

      // The window comes forward with the same packs, both events at once: one request, no card.
      await comesForward(page, 'both')
      await expect.poll(() => asked.length).toBe(4)

      // A third pack comes and the window takes the keyboard again: one request more, and the card. That look is over.
      served.packs = [HELLO, SECOND, THIRD]
      await comesForward(page, 'keyboard')
      await expect(card(page)).toBeVisible()
      expect(asked.slice(3)).toEqual(['/api/packs', '/api/packs'])
      expect(await lines(page)).toEqual(['New pack installed', 'Pack “Third pack”', '2 pictures', 'Show in My shapes'])
      // The window comes forward twice more inside that second of the page's clock, which the case still holds:
      // nothing more is asked. The second ends: the page looks once more by itself, and the card stands.
      await comesForward(page, 'seen', 400)
      await comesForward(page, 'keyboard', 400)
      expect(asked).toHaveLength(5)
      await page.clock.fastForward(200)
      await expect.poll(() => asked.length).toBe(6)
      await expect(card(page)).toBeVisible()
      await page.clock.resume()

      // A press opens My shapes with the group of that pack open and its tiles in sight, the others closed; the card is gone.
      await card(page).locator('.pack-card__show').click()
      const dialog = page.getByRole('dialog', { name: 'My shapes' })
      await expect(dialog).toBeVisible()
      await expect(card(page)).toHaveCount(0)
      const row = (name: string): Locator => dialog.getByRole('button', { name: new RegExp(`^${name}`) })
      await expect(row('Third pack')).toHaveAttribute('aria-expanded', 'true')
      await expect(row('Third pack')).toBeFocused()
      await expect(row('Hello pack')).toHaveAttribute('aria-expanded', 'false')
      await expect(dialog.getByRole('region', { name: 'Third pack', exact: true }).getByRole('button', { name: 'Bolt', exact: true })).toBeInViewport()
      expect(asked.slice(6)).toEqual(['/api/packs', '/api/packs/third/icons?name=bolt&name=nut'])
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(card(page)).toHaveCount(0)

      // Where the system asks for less motion the bar keeps its width while the clock moves, and the card still goes.
      // The pointer leaves the corner where the press left it: a card that came under it would wait for it.
      await page.mouse.move(centre.x, centre.y + 150)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      served.packs = [HELLO, SECOND, THIRD, FOURTH]
      await comesForward(page, 'seen')
      await expect(card(page)).toBeVisible()
      // Every letter of the name lies in its one chip, which is not cut and lies inside the card; the app's last line is under it.
      await expect(chip(page)).toHaveText([READS_ON])
      expect(await chip(page).evaluate((name) => name.scrollWidth <= name.clientWidth)).toBe(true)
      // Both boxes are read at one moment: the card is laid at the corner of the stage after it comes.
      const [around, name] = await card(page).evaluate((drawn) =>
        [drawn, drawn.querySelector('.k-namechip')!].map((part) => {
          const { x, width } = part.getBoundingClientRect()
          return { x, width }
        }),
      )
      expect(name.x).toBeGreaterThan(around.x)
      expect(name.x + name.width).toBeLessThan(around.x + around.width)
      expect((await lines(page)).at(-1)).toBe('Show in My shapes')
      await holdTheClock(page)
      const full = await barWidth(page)
      await page.clock.runFor(5000)
      expect(await barWidth(page)).toBe(full)
      await expect(card(page)).toBeVisible()
      await page.clock.runFor(6000)
      await expect(card(page)).toHaveCount(0)
      expect(errors).toEqual([])
    })
  })
}
