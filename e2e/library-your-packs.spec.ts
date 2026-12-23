import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { nodeCount, openApp, packSentence, stageCentre } from './helpers.ts'

/**
 * The packs that a person installed, in the Library: by pack each is a section after the sections of the app,
 * under the words "Your packs", and its shapes are dragged onto the drawing from there; the card "New pack
 * installed" opens the Library at the pack. The server's mark on the page and its routes are stood in by the
 * page's own routes, as e2e/pack-card.spec.ts stands them in: no server is behind the page and no network is asked.
 * Every name and every picture of a pack is a stranger's: one name here is a line of markup, one is "AWS", and
 * the picture is hostile.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** A drawing that tries to run a script, to load a picture from outside and to lead away. */
const HOSTILE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" onload="window.__hit=1"><script>window.__hit=2</script><rect x="10" y="60" width="100" height="40" fill="#c2255c"/><image href="https://example.invalid/x.png" width="10" height="10"/><a href="javascript:window.__hit=3"><circle cx="60" cy="30" r="20" fill="#1c7ed6"/></a></svg>'
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="10" y="30" width="80" height="40" rx="8" fill="#1c7ed6"/></svg>'

/** The files of the shapes, by their names: the router has a picture of its own, and "Queue" is named as a shape of the app. */
const SHAPE_FILES: Record<string, string> = {
  router: JSON.stringify({ name: 'Router', hint: 'Sends each request to the agent that can answer it', group: 'Agents', kind: 'hexagon', style: { fill: '#2f7de1' } }),
  gate: JSON.stringify({ name: 'Gate', hint: 'Lets work through when it is ready', group: 'Tools', kind: 'diamond' }),
  queue: JSON.stringify({ name: 'Queue', hint: 'Where my own work waits', group: 'Tools', kind: 'box' }),
}

/** The isolate in which the app lays the sentence of an installed pack, inside its quotation marks: its first sign and its last. */
const [ISOLATED, RELEASED] = [0x2068, 0x2069].map((sign) => String.fromCodePoint(sign))

const pack = (id: string, name: string, icons: string[], shapes: string[] = [], about = '') => ({ id, name, about, release: '1.0.0', from: null, mark: '1', icons, shapes, left: [], faults: [] })
const MARKUP = '<b>Second</b> pack'
const SECOND = pack('second', MARKUP, [], ['router', 'gate'])
const NAMED_AWS = pack('mine', 'AWS', [], ['queue'])
const ICONS_ALONE = pack('icons', 'Icons alone', ['bolt', 'nut'])

/** The server's routes of the packs stood in: they answer the packs that `served` holds at that moment, and keep what was asked. A picture is handed only where it is asked for. */
async function packRoutes(page: Page, served: { packs: unknown[] }): Promise<string[]> {
  const asked: string[] = []
  await page.route(
    (url) => url.pathname.startsWith('/api/packs'),
    async (route) => {
      const url = new URL(route.request().url())
      asked.push(`${url.pathname}${url.search}`)
      if (url.pathname === '/api/packs') return route.fulfill({ json: { folder: '/home/me/superglass-diagrams/packs', packs: served.packs, left: [], unread: null } })
      if (url.pathname.endsWith('/shapes')) {
        const withPictures = url.searchParams.has('svg')
        const shapes = url.searchParams.getAll('name').map((id) => ({ id, text: SHAPE_FILES[id], picture: id === 'router', svg: withPictures && id === 'router' ? HOSTILE : null }))
        return route.fulfill({ json: { shapes }, headers: { 'X-Content-Type-Options': 'nosniff' } })
      }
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

const library = (page: Page): Locator => page.locator('.rail-library')
const openLibrary = async (page: Page): Promise<void> => {
  await page.locator('[data-rail="library"]').click()
  await expect(library(page)).toBeVisible()
}
/** The words that stand over the areas of the index, in order. */
const areas = (page: Page): Promise<string[]> => library(page).locator('.rail-library__area').allInnerTexts()
/** The names of the index, in order. */
const names = (page: Page): Promise<string[]> => library(page).locator('[data-section-jump] .rail-library__name').allInnerTexts()
const nameOf = (page: Page, section: string): Locator => library(page).locator(`[data-section-jump="${section}"]`)
const row = (page: Page, concept: string): Locator => library(page).locator(`[data-pick="${concept}"]`)
/** The shape that is lit in the list. */
const lit = (page: Page): Promise<string | null> => library(page).locator('[data-pick][data-active]').first().getAttribute('data-pick')
/** What is in the hand: the concept that the next press on the drawing lays. */
const inHand = (page: Page): Promise<string | null> =>
  page.evaluate(() => {
    const { tool, placing } = window.__app.useUI.getState() as { tool: string; placing: { concept?: string; own?: { concept: string } } | null }
    return tool === 'place' ? (placing?.concept ?? placing?.own?.concept ?? null) : null
  })

test.describe('The packs of the workspace in the Library', () => {
  test('the packs of the workspace are sections of the Library by pack, after the sections of the app and under the words Your packs; a row dragged onto the drawing lays the shape with its own picture; by category and with no pack the Library is as it was', async ({ page }) => {
    const served = { packs: [SECOND, NAMED_AWS] as unknown[] }
    await markedForPacks(page)
    const asked = await packRoutes(page, served)
    const errors = await openApp(page)
    // The page starts with two packs: their list and their shapes are asked once, and no picture.
    await expect.poll(() => asked).toEqual(['/api/packs', '/api/packs/second/shapes?name=router&name=gate', '/api/packs/mine/shapes?name=queue'])

    // The Library by its button: the index ends with the cloud services and then the two packs, from A to Z, under their own words.
    await openLibrary(page)
    expect(await areas(page)).toEqual(['Cloud services', 'Your packs'])
    expect((await names(page)).slice(-2)).toEqual(['AWS', MARKUP])
    const firstOfTheirs = await nameOf(page, 'packs/mine').evaluate((name) => [...name.parentElement!.querySelectorAll('[data-section-jump], .rail-library__area')].indexOf(name))
    const yourPacks = await library(page).locator('.rail-library__area', { hasText: 'Your packs' }).evaluate((area) => [...area.parentElement!.querySelectorAll('[data-section-jump], .rail-library__area')].indexOf(area))
    expect(firstOfTheirs).toBe(yourPacks + 1)
    // A name is the text that it is, and the opening asked the server nothing.
    await expect(library(page).locator('b, img, a, [href], [src]')).toHaveCount(0)
    expect(asked).toHaveLength(3)

    // The pack named AWS: a press on its name rolls the list to its own row and opens no door.
    await nameOf(page, 'packs/mine').click()
    await expect(row(page, 'x-mine.queue')).toBeInViewport()
    await expect(row(page, 'x-mine.queue')).toHaveAttribute('data-active', 'true')
    await expect(nameOf(page, 'packs/mine')).toHaveAttribute('aria-current', 'true')
    await expect(library(page)).toBeVisible()
    await expect(row(page, 'x-mine.queue')).toContainText('Queue · AWS')

    // A row of a shape with a picture of its own is pressed, dragged out of the Library and let go on the drawing.
    await nameOf(page, 'packs/second').click()
    const router = row(page, 'x-second.router')
    await expect(router).toBeInViewport()
    await expect(router).toContainText(`Router · ${MARKUP}`)
    const before = await nodeCount(page)
    const from = (await router.boundingBox())!
    // The Library lies over a part of the drawing: the drag ends beside it, on the drawing.
    const flyout = (await page.locator('.rail-flyout--library').boundingBox())!
    const to = { x: flyout.x + flyout.width + 150, y: (await stageCentre(page)).y + 120 }
    expect(to.x).toBeLessThan(1280)
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    // The press asks for the one picture; the shape is in the hand once the picture is in.
    await expect.poll(() => inHand(page)).toBe('x-second.router')
    for (const part of [0.25, 0.5, 0.75, 1]) await page.mouse.move(from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part)
    await expect(library(page)).toHaveCount(0)
    await page.mouse.up()
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
    const laid = await page.evaluate(() => {
      const node = Object.values(window.__app.useDoc.getState().doc.nodes).find((one) => (one as { concept?: string }).concept === 'x-second.router') as { label: string; artSvg?: string } | undefined
      return node ? { label: node.label, artSvg: node.artSvg ?? '' } : null
    })
    expect(laid?.label).toBe('Router')
    // The picture is what the importer rebuilt: its shapes, and nothing that runs, loads or leads away.
    expect(laid?.artSvg).toContain('<rect')
    expect(laid?.artSvg).not.toMatch(/script|onload|href|javascript|example\.invalid/)
    expect(await page.evaluate(() => (window as { __hit?: number }).__hit)).toBeUndefined()
    expect(asked.slice(3)).toEqual(['/api/packs/second/shapes?name=router&svg=1'])
    await page.keyboard.press('Escape')

    // A word that names a shape of the app and a shape of a pack lights the shape of the app; the pack's row follows the app's.
    await openLibrary(page)
    await page.keyboard.type('queue')
    await expect(row(page, 'x-mine.queue')).toHaveCount(1)
    expect(await lit(page)).not.toBe('x-mine.queue')
    expect((await lit(page))?.startsWith('x-')).toBe(false)
    expect(await library(page).locator('[data-section]').last().getAttribute('data-section')).toBe('packs/mine')

    // By category: no installed pack is named, and the index ends as it did.
    await page.keyboard.press('Escape')
    await page.getByRole('radio', { name: 'By category' }).click()
    expect(await areas(page)).toEqual(['Cloud services'])
    await expect(library(page).locator('[data-section^="packs/"], [data-section-jump^="packs/"]')).toHaveCount(0)
    await page.getByRole('radio', { name: 'By pack' }).click()
    expect(await areas(page)).toEqual(['Cloud services', 'Your packs'])

    // A page with no pack: the Library by pack says nothing of packs.
    served.packs = []
    await page.reload()
    await expect.poll(() => asked.at(-1)).toBe('/api/packs')
    await openLibrary(page)
    expect(await areas(page)).toEqual(['Cloud services'])
    await expect(library(page).locator('[data-section-jump^="packs/"]')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('a click on the card New pack installed of a pack that brings shapes opens the Library at that pack; a pack of pictures alone opens My shapes', async ({ page }) => {
    const served = { packs: [NAMED_AWS] as unknown[] }
    await markedForPacks(page)
    const asked = await packRoutes(page, served)
    const errors = await openApp(page)
    await page.clock.install()
    await expect.poll(() => asked).toEqual(['/api/packs', '/api/packs/mine/shapes?name=queue'])
    const card = page.locator('.pack-card')
    const comesForward = async (): Promise<void> => {
      await page.clock.fastForward(1_000)
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    }

    // A pack with shapes comes while the page is open, and the window comes forward: the card says where a press shows it.
    served.packs = [NAMED_AWS, SECOND]
    await comesForward()
    await expect(card).toBeVisible()
    expect((await card.locator('.pack-card__show > span').allInnerTexts()).at(-1)).toBe('Show in the Library')

    // A press: the card is gone and the Library is open by pack, at that pack.
    await card.locator('.pack-card__show').click()
    await expect(card).toHaveCount(0)
    await expect(library(page)).toBeVisible()
    await expect(page.getByRole('radio', { name: 'By pack' })).toHaveAttribute('aria-checked', 'true')
    await expect(row(page, 'x-second.router')).toHaveAttribute('data-active', 'true')
    await expect(row(page, 'x-second.router')).toBeInViewport()
    await expect(nameOf(page, 'packs/second')).toHaveAttribute('aria-current', 'true')
    await expect(page.getByRole('combobox', { name: 'Search concepts' })).toBeFocused()
    await expect(page.getByRole('dialog', { name: 'My shapes' })).toHaveCount(0)
    // Enter takes that row in hand, once its picture is in.
    await page.keyboard.press('Enter')
    await expect.poll(() => inHand(page)).toBe('x-second.router')
    await expect(library(page)).toHaveCount(0)
    await page.keyboard.press('Escape')
    // Nothing of it is kept by the browser but the shape that was picked.
    expect(await page.evaluate(() => Object.entries(localStorage).filter(([key, value]) => /shapeGrouping|barPacks/.test(key) || /second|Second/.test(`${value}`.replace('x-second.router', ''))))).toEqual([])

    // A pack of pictures alone comes: its card opens My shapes, as it did.
    served.packs = [NAMED_AWS, SECOND, ICONS_ALONE]
    await comesForward()
    await expect(card).toBeVisible()
    expect((await card.locator('.pack-card__show > span').allInnerTexts()).at(-1)).toBe('Show in My shapes')
    await card.locator('.pack-card__show').click()
    await expect(page.getByRole('dialog', { name: 'My shapes' })).toBeVisible()
    await expect(library(page)).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('a pack of the workspace says what it is in the Library: a pointer at rest on its name or on its title is told that it is one of your packs, with the sentence of the pack in quotation marks and its count; a click on the title opens the page of that pack, a pack named as a pack of the app opens its own, and nothing is asked of the server', async ({ page }) => {
    // Three packs: one whose sentence reads as markup, one named as a pack of the app, one that says nothing of itself.
    const FIRST = pack('first', 'First pack', [], ['router', 'gate'], `A ${MARKUP} to copy.`)
    const NAMED_KIRO = pack('mykiro', 'Kiro', [], ['queue'], 'My own Kiro shapes.')
    const QUIET = pack('quiet', 'Quiet pack', [], ['gate'])
    const inMarks = (sentence: string): string => `One of your packs. It says: “${ISOLATED}${sentence}${RELEASED}”`
    const saysFirst = inMarks(`A ${MARKUP} to copy.`)
    await markedForPacks(page)
    const asked = await packRoutes(page, { packs: [FIRST, NAMED_KIRO, QUIET] })
    const errors = await openApp(page)
    await expect.poll(() => asked).toEqual(['/api/packs', '/api/packs/first/shapes?name=router&name=gate', '/api/packs/mykiro/shapes?name=queue', '/api/packs/quiet/shapes?name=gate'])
    const told = page.getByRole('tooltip')
    const title = (section: string): Locator => library(page).locator(`[data-section="${section}"] .picks__title span`)
    const aboutTheirs = (name: string): Locator => library(page).getByRole('button', { name: `About your pack ${name}`, exact: true })
    const packPage = library(page).locator('[data-pack-page]')
    const list = library(page).locator('.rail-flyout__list')
    /** How far the list of shapes is rolled, once it stands still. */
    const rolled = async (): Promise<number> => {
      let last = -1
      await expect
        .poll(async () => {
          const was = last
          last = await list.evaluate((shapes) => shapes.scrollTop)
          return last === was
        })
        .toBe(true)
      return last
    }

    // A pointer at rest on the name of a pack in the index, and then on its title over its shapes.
    await openLibrary(page)
    await nameOf(page, 'packs/first').hover()
    await expect(told).toHaveText(`${saysFirst} 2 shapes.`)
    await title('packs/first').hover()
    await expect(told).toHaveText(`${saysFirst} 2 shapes.`)
    // The sentence is the letters that it is.
    await expect(page.locator('[role="tooltip"] b, .rail-library b')).toHaveCount(0)
    // A pack that says nothing of itself, with its one shape.
    await nameOf(page, 'packs/quiet').hover()
    await expect(told).toHaveText('One of your packs. 1 shape.')

    // A click on the title: the page of the pack stands in place of the list.
    await aboutTheirs('First pack').click()
    await expect(packPage.getByRole('heading', { level: 3 })).toHaveText('First pack')
    await expect(packPage.locator('p')).toHaveText([saysFirst])
    await expect(packPage.getByRole('heading', { level: 4 })).toHaveText(['2 shapes'])
    await expect(packPage.locator('.pick__name')).toHaveText(['Router · First pack', 'Gate · First pack'])
    await expect(packPage.locator('.pick__hint')).toHaveText(['Sends each request to the agent that can answer it', 'Lets work through when it is ready'])
    await expect(packPage.locator('b')).toHaveCount(0)
    await expect(list).toHaveCount(0)
    await expect(nameOf(page, 'packs/first')).toHaveAttribute('aria-current', 'true')
    // A press on a row takes that shape in hand.
    await packPage.locator('[data-pick="x-first.gate"]').click()
    await expect.poll(() => inHand(page)).toBe('x-first.gate')
    await expect(library(page)).toHaveCount(0)
    await page.keyboard.press('Escape')

    // The Library again, the page again: "Back to all shapes" brings the list back where it stood.
    await openLibrary(page)
    await nameOf(page, 'packs/first').click()
    const stood = await rolled()
    expect(stood).toBeGreaterThan(0)
    await aboutTheirs('First pack').click()
    await expect(packPage).toBeVisible()
    await packPage.getByRole('button', { name: 'Back to all shapes' }).click()
    await expect(packPage).toHaveCount(0)
    expect(await rolled()).toBe(stood)

    // The Right arrow on the name of the pack that is named as a pack of the app: its own page, with its own sentence and its one shape.
    await nameOf(page, 'packs/mykiro').focus()
    await page.keyboard.press('ArrowRight')
    await expect(packPage.getByRole('heading', { level: 3 })).toHaveText('Kiro')
    await expect(packPage.locator('p')).toHaveText([inMarks('My own Kiro shapes.')])
    await expect(packPage.locator('[data-pick]')).toHaveCount(1)
    await expect(packPage.locator('[data-pick="x-mykiro.queue"]')).toHaveCount(1)
    await expect(nameOf(page, 'packs/mykiro')).toHaveAttribute('aria-current', 'true')
    await page.keyboard.press('Escape')
    await expect(packPage).toHaveCount(0)
    // The pack of the app of that name says and opens what it did.
    await library(page).getByRole('button', { name: 'About Kiro', exact: true }).click()
    await expect(packPage.getByRole('heading', { level: 3 })).toHaveText('Kiro')
    await expect(packPage.locator('p').first()).toHaveText(packSentence('kiro'))
    await expect(packPage.locator('[data-pick="x-mykiro.queue"]')).toHaveCount(0)
    await expect(nameOf(page, 'Kiro')).toHaveAttribute('aria-current', 'true')

    // From the opening of the Library on, the server was asked nothing.
    expect(asked).toHaveLength(4)
    expect(errors).toEqual([])
  })

  test('the closing mark and the count of the app stand after the sentence of a pack, whichever way its letters are written: a sentence that ends in a Hebrew word, one in Arabic letters and one that begins in Hebrew each keep the mark on their right and the count after it; a plain sentence keeps the box of its tooltip', async ({ page }) => {
    const hebrew = String.fromCodePoint(0x05e9, 0x05e2, 0x05e8)
    const arabic = `${String.fromCodePoint(0x0628, 0x0627, 0x0628)} ${String.fromCodePoint(0x0643, 0x0628, 0x064a, 0x0631)}`
    const SAID: [folder: string, sentence: string][] = [
      ['ends', `Gates ${hebrew}`],
      ['arabic', arabic],
      ['begins', `${hebrew} gates`],
    ]
    await markedForPacks(page)
    await packRoutes(page, { packs: [...SAID.map(([folder, sentence]) => pack(folder, `Pack ${folder}`, [], ['gate'], sentence)), pack('plain', 'Pack plain', [], ['gate'], 'Plain gates.')] })
    const errors = await openApp(page)
    const told = page.getByRole('tooltip')
    await openLibrary(page)

    for (const [folder, sentence] of SAID) {
      await nameOf(page, `packs/${folder}`).hover()
      await expect(told).toContainText(sentence)
      // Each sign that is drawn, by its box: signs are of one line where the middle of one lies within the height of the other.
      const stands = await told.evaluate((tip) => {
        interface Drawn { at: number; sign: string; left: number; right: number; middle: number; height: number }
        const drawn: Drawn[] = []
        const walker = document.createTreeWalker(tip, NodeFilter.SHOW_TEXT)
        let before = 0
        for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
          const text = node.textContent ?? ''
          for (let at = 0; at < text.length; at += 1) {
            const range = document.createRange()
            range.setStart(node, at)
            range.setEnd(node, at + 1)
            const box = range.getBoundingClientRect()
            if (box.width > 0 && text[at].trim() !== '') drawn.push({ at: before + at, sign: text[at], left: box.left, right: box.right, middle: (box.top + box.bottom) / 2, height: box.height })
          }
          before += text.length
        }
        const oneLine = (one: Drawn, other: Drawn): boolean => Math.abs(one.middle - other.middle) < Math.min(one.height, other.height) / 2
        const opens = drawn.find(({ sign }) => sign === String.fromCodePoint(0x201c))!
        const closes = drawn.find(({ sign }) => sign === String.fromCodePoint(0x201d))!
        const digit = drawn.find(({ at, sign }) => at > closes.at && /[0-9]/.test(sign))!
        const sentence = drawn.filter(({ at }) => at > opens.at && at < closes.at)
        return {
          letters: sentence.length,
          notLeftOfTheMark: sentence.filter((letter) => oneLine(letter, closes) && letter.right > closes.left + 0.5).map(({ sign }) => sign.codePointAt(0)!.toString(16)),
          underTheMark: sentence.filter((letter) => !oneLine(letter, closes) && letter.middle > closes.middle).map(({ sign }) => sign.codePointAt(0)!.toString(16)),
          count: oneLine(digit, closes) ? (digit.left >= closes.right - 0.5 ? 'after the mark' : 'before the mark') : digit.middle > closes.middle ? 'in a later line' : 'in an earlier line',
        }
      })
      expect(stands.letters, folder).toBeGreaterThan(4)
      expect({ notLeftOfTheMark: stands.notLeftOfTheMark, underTheMark: stands.underTheMark }, folder).toEqual({ notLeftOfTheMark: [], underTheMark: [] })
      expect(['after the mark', 'in a later line'], folder).toContain(stands.count)
    }

    // A plain sentence: the two signs of the isolate take no room. Its tooltip has the box that it has without them.
    await nameOf(page, 'packs/plain').hover()
    await expect(told).toContainText('Plain gates.')
    const boxes = await told.evaluate((tip, isolate) => {
      const boxOf = (): number[] => [tip.getBoundingClientRect()].flatMap(({ x, y, width, height }) => [x, y, width, height])
      const withIsolate = boxOf()
      let taken = 0
      const walker = document.createTreeWalker(tip, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const text = node.textContent ?? ''
        const without = [...text].filter((sign) => !isolate.includes(sign)).join('')
        taken += text.length - without.length
        node.textContent = without
      }
      return { taken, withIsolate, without: boxOf() }
    }, [ISOLATED, RELEASED])
    expect(boxes.taken).toBe(2)
    expect(boxes.withIsolate).toEqual(boxes.without)
    expect(errors).toEqual([])
  })

  test('a pack with a Persian name of two parts and a sentence that the server cut says both as they came: the title of its section holds the name with its non-joiner, and a pointer at rest on it is told the sentence with the mark of a cut', async ({ page }) => {
    const persian = String.fromCodePoint(0x06a9, 0x062a, 0x0627, 0x0628, 0x200c, 0x0647, 0x0627)
    const sentence = `${'Shelves of books and ladders. '.repeat(5).slice(0, 119)}…`
    expect(sentence).toHaveLength(120)
    await markedForPacks(page)
    await packRoutes(page, { packs: [pack('shelf', persian, [], ['gate'], sentence)] })
    const errors = await openApp(page)
    await openLibrary(page)

    const title = nameOf(page, 'packs/shelf')
    expect(await title.locator('.rail-library__name').evaluate((name) => name.textContent)).toBe(persian)
    await title.hover()
    await expect(page.getByRole('tooltip')).toContainText(sentence)
    expect(errors).toEqual([])
  })
})
