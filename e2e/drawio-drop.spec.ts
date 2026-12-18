import { deflateRawSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A draw.io file that is let go on the drawing opens as a new diagram, as File, Open diagram opens it. The files
 * are made here, a few lines each, and handed to the element under a point of the stage, as a drag hands them.
 */

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

const TAB = '.doc-tabs [role="tab"]'

const cell = (attributes: string, geometry: string): string => `<mxCell ${attributes}><mxGeometry ${geometry} as="geometry"/></mxCell>`
const box = (id: string, label: string, x: number): string => cell(`id="${id}" value="${label}" style="rounded=0;html=1;" vertex="1" parent="1"`, `x="${x}" y="40" width="120" height="60"`)
const arrow = (id: string, source: string, target: string): string => cell(`id="${id}" style="html=1;" edge="1" parent="1" source="${source}" target="${target}"`, 'relative="1"')

const model = (...cells: string[]): string => `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel>`
const filed = (...pages: string[]): string => `<mxfile>${pages.map((one, at) => `<diagram name="Page-${at + 1}">${one}</diagram>`).join('')}</mxfile>`
/** A page as draw.io saves it in its compressed form: its text in percent-encoding, as a raw deflate stream, in base64. */
const packed = (page: string): string => deflateRawSync(Buffer.from(encodeURIComponent(page))).toString('base64')

/** Three boxes and two arrows. */
const PLAN_PAGE = model(box('a', 'Orders', 40), box('b', 'Billing', 300), box('c', 'Ledger', 560), arrow('d', 'a', 'b'), arrow('e', 'b', 'c'))
const PLAN = filed(PLAN_PAGE)

const opened = (file: string): string => `Opened “${file}” as a new diagram. The draw.io file stays as it is.`

interface Carried {
  name: string
  text: string
  type?: string
}

/** Lets files go on the stage, with Alt held where asked. */
async function letGo(page: Page, files: Carried[], alt = false): Promise<void> {
  await page.evaluate(
    ([carriedFiles, altKey]) => {
      const carried = new DataTransfer()
      for (const file of carriedFiles) carried.items.add(new File([file.text], file.name, { type: file.type ?? '' }))
      const under = document.elementFromPoint(600, 380)!
      const event = (type: string) => new DragEvent(type, { bubbles: true, cancelable: true, clientX: 600, clientY: 380, dataTransfer: carried, altKey })
      under.dispatchEvent(event('dragenter'))
      under.dispatchEvent(event('dragover'))
      under.dispatchEvent(event('drop'))
    },
    [files, alt] as const,
  )
}

/** The tabs as a person reads them: each by its name, the one in front marked. */
const tabs = (page: Page) => page.locator(TAB).evaluateAll((all) => all.map((tab) => `${tab.querySelector('.doc-tabs__label')?.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`))

/** What the stage holds, as the page tells it. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { doc, dirty } = window.__app.useDoc.getState()
    const nodes = Object.values(doc.nodes as Record<string, { label: string; kind: string }>)
    return { name: doc.name as string, labels: nodes.map((node) => node.label), kinds: [...new Set(nodes.map((node) => node.kind))], connectors: Object.keys(doc.edges).length, unsaved: dirty as boolean }
  })

/** The message of these words, where a person reads it. */
const said = (page: Page, shell: keyof typeof SAID, words: string) => page.locator(SAID[shell]).filter({ hasText: words }).first()

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a draw.io file that is let go on the drawing opens as a new diagram in its own tab with nothing more to do, also with other files beside it, and an XML file of another kind is kept as a file`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    // A first drawing with one change that is not saved, made by keys: every shape moves one step.
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().dirty as boolean)).toBe(true)
    await page.keyboard.press('Escape')
    const first = await onStage(page)

    await letGo(page, [{ name: 'plan.drawio', text: PLAN }])
    await expect(said(page, shell, 'plan.drawio')).toContainText(opened('plan.drawio'), { timeout: 60_000 })
    // Counted once the count stands still.
    const plan = { name: 'plan', labels: ['Orders', 'Billing', 'Ledger'], kinds: ['box'], connectors: 2, unsaved: true }
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(plan)
    expect(await tabs(page)).toEqual([first.name, 'plan*'])
    await expect(page.locator(`${TAB}[aria-selected="true"]`)).toHaveAttribute('aria-description', /^Changes are not saved to a file/)
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // The first drawing is as it was.
    await page.locator(TAB).first().click()
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(first)

    // With a picture beside it the diagram is opened, and the message says which file was left out.
    await letGo(page, [
      { name: 'second.xml', text: PLAN, type: 'text/xml' },
      { name: 'photo.svg', text: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>', type: 'image/svg+xml' },
    ])
    await expect(said(page, shell, 'Only the diagram was opened.')).toContainText('Only the diagram was opened. “photo.svg” was left out.', { timeout: 60_000 })
    // The simple UI shows the newest message on its line: the one before it stands in the list of what was said.
    if (shell === 'lean') await page.evaluate(() => window.__app.runCommand('help.messages'))
    await expect((shell === 'full' ? said(page, shell, 'second.xml') : page.locator('.lean-said-list').filter({ hasText: 'second.xml' })).first()).toContainText(opened('second.xml'), { timeout: 60_000 })
    if (shell === 'lean') await page.keyboard.press('Escape')
    // The new tab stands beside the tab that was in front.
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual({ ...plan, name: 'second' })
    expect(await tabs(page)).toEqual([first.name, 'second*', 'plan'])

    // With Alt held the file is kept in the drawing in front as a file, and no tab is added.
    await letGo(page, [{ name: 'kept.drawio', text: PLAN }], true)
    await expect.poll(async () => (await onStage(page)).kinds, { timeout: 60_000 }).toEqual(['box', 'image'])
    expect(await tabs(page)).toEqual([first.name, 'second*', 'plan'])

    // An XML file that is no draw.io file is a file shape, as before.
    await letGo(page, [{ name: 'notes.xml', text: '<?xml version="1.0"?><notes><note>Call back</note></notes>', type: 'text/xml' }])
    await expect.poll(async () => (await onStage(page)).labels, { timeout: 60_000 }).toEqual(['Orders', 'Billing', 'Ledger', 'Kept.drawio', 'Notes'])
    expect(await tabs(page)).toEqual([first.name, 'second*', 'plan'])

    // The command that opens a diagram is found by typing drawio.
    const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'file.open')!.title)
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('drawio')
    await expect(page.locator('.palette__rows [role="option"][data-command="file.open"]')).toContainText(title, { timeout: 60_000 })
    await page.keyboard.press('Escape')
    expect(errors).toEqual([])
  })
}

test('a draw.io file saved in the compressed form that is let go on the drawing opens as the same file saved plain does, and a file of four pages opens each page that is a diagram in a tab of its own', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)
  const stands = async (file: string, name: string, message: string) => {
    await expect(said(page, 'full', file)).toContainText(message, { timeout: 60_000 })
    await expect.poll(async () => (await onStage(page)).name).toBe(name)
    return onStage(page)
  }

  await letGo(page, [{ name: 'plain.drawio', text: PLAN }])
  const plain = await stands('plain.drawio', 'plain', opened('plain.drawio'))
  expect(plain.labels).toEqual(['Orders', 'Billing', 'Ledger'])

  await letGo(page, [{ name: 'packed.drawio', text: filed(packed(PLAN_PAGE)) }])
  expect(await stands('packed.drawio', 'packed', opened('packed.drawio'))).toEqual({ ...plain, name: 'packed' })

  // Four pages, packed and plain, one with nothing drawn: each page that is a diagram gets a tab under its name, the first in front.
  const other = model(box('z', 'Zebra', 40))
  const pages = [`<diagram name="Overview">${packed(PLAN_PAGE)}</diagram>`, `<diagram name="Page-2">${other}</diagram>`, `<diagram name="Empty">${model()}</diagram>`, `<diagram name="Ledger">${packed(other)}</diagram>`]
  await letGo(page, [{ name: 'four.drawio', text: `<mxfile>${pages.join('')}</mxfile>` }])
  const four = "Opened 3 of the 4 pages of “four.drawio” as tabs. Not opened: page 3, which has nothing drawn. The draw.io file stays as it is."
  expect(await stands('four.drawio', 'Overview', four)).toEqual({ ...plain, name: 'Overview' })
  await expect.poll(async () => (await tabs(page)).slice(1), { timeout: 60_000 }).toEqual(['plain', 'packed', 'Overview*', 'four 2', 'Ledger'])
  await page.locator(TAB).filter({ hasText: 'Ledger' }).click()
  await expect.poll(async () => (await onStage(page)).labels, { timeout: 60_000 }).toEqual(['Zebra'])
  expect((await tabs(page)).slice(1)).toEqual(['plain', 'packed', 'Overview', 'four 2', 'Ledger*'])
  expect(errors).toEqual([])
})

/** A thousand boxes in rows of forty, each joined to the next and the last to the first: as many of each as a file may hold. */
const BIG_OF_EACH = 1000
const BIG = (() => {
  const ids = Array.from({ length: BIG_OF_EACH }, (_, n) => `s${n}`)
  const boxes = ids.map((id, n) => cell(`id="${id}" value="Step ${n + 1}" style="rounded=0;html=1;" vertex="1" parent="1"`, `x="${(n % 40) * 160}" y="${Math.floor(n / 40) * 100}" width="120" height="60"`))
  const arrows = ids.map((id, n) => arrow(`c${n}`, id, ids[(n + 1) % ids.length]))
  return `<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${boxes.join('')}${arrows.join('')}</root></mxGraphModel></diagram></mxfile>`
})()

const BAR = '[data-testid="converting"]'
/** A step of the page's clock in which one frame is drawn: the clock of the tests draws a frame at every 16 ms of its own count, so a step of 16 holds exactly one, wherever the clock was held. */
const FRAME = 16
/** More steps than a file has reports. */
const MOST_STEPS = 40
const STILL = '“big.drawio” is still being converted, so nothing else was opened or added. Try again when it is done.'

/** The page's clock stands still from here on, and goes on only by the hand of the case: a reading waits for a frame at each report. */
async function holdTheClock(page: Page): Promise<void> {
  await page.clock.install()
  await page.clock.pauseAt(Date.now() + 1000)
}

const barWords = (page: Page) => page.locator(`${BAR} .k-progress__label`).textContent()

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a bar says which draw.io file is converted and how far, then that its diagram is being drawn, and is gone when the new tab stands`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)
    await expect(page.locator(BAR)).toHaveCount(0)
    await holdTheClock(page)

    await letGo(page, [{ name: 'big.drawio', text: BIG }])
    const bar = page.locator(BAR)
    await expect(bar).toBeVisible({ timeout: 60_000 })
    await expect(bar.locator('.k-progress__label')).toHaveText('Converting “big.drawio”')
    await expect(bar.locator('.k-progress__value')).toHaveText('0%')
    // What a screen reader is told, once: it stays as it is while the words of the bar change.
    await expect(bar.locator('[role="status"]')).toHaveText('Converting “big.drawio”')
    // The bar takes no press: the pointer goes through it.
    expect(await bar.evaluate((element) => getComputedStyle(element).pointerEvents)).toBe('none')

    // A report at a time: the file is read as far as the case lets the frames be drawn.
    const steps: string[] = []
    for (let step = 0; step < MOST_STEPS && !(await barWords(page))?.startsWith('Drawing'); step++) {
      steps.push(`${await barWords(page)} ${await bar.locator('.k-progress__value').textContent()}`)
      await page.clock.runFor(FRAME)
    }
    expect(steps.length).toBeGreaterThan(10)
    expect(steps.every((words) => /^Converting “big\.drawio”(: [\d,]+ shapes?(, [\d,]+ connectors?)?)? \d+%$/.test(words))).toBe(true)
    expect(steps.at(-1)).toMatch(/^Converting “big\.drawio”: 1,000 shapes, [\d,]+ connectors \d\d%$/)

    // The file is read. The bar says that the diagram is being drawn, with no per cent, and the drawing in front is still the first.
    await expect(bar.locator('.k-progress__label')).toHaveText('Drawing the diagram of “big.drawio”')
    await expect(bar.locator('.k-progress__value')).toHaveCount(0)
    await expect(bar.locator('[role="status"]')).toHaveText('Converting “big.drawio”')
    expect(await tabs(page)).toEqual([`${first.name}*`])

    // The diagram stands in a tab of its own, and the bar is still there: it goes after a frame of the diagram.
    await page.clock.runFor(FRAME)
    await expect.poll(() => tabs(page), { timeout: 60_000 }).toEqual([first.name, 'big*'])
    await expect(bar.locator('.k-progress__label')).toHaveText('Drawing the diagram of “big.drawio”')
    await page.clock.resume()
    await expect(bar).toHaveCount(0, { timeout: 60_000 })
    await expect.poll(async () => (await onStage(page)).connectors, { timeout: 60_000 }).toBe(BIG_OF_EACH)
    expect((await onStage(page)).labels).toHaveLength(BIG_OF_EACH)
    await expect(said(page, shell, 'big.drawio')).toContainText(opened('big.drawio'), { timeout: 60_000 })
    expect(errors).toEqual([])
  })

  test(`in ${ui} a second file that is let go while a draw.io file is converted is not taken, and one sentence says so`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)
    await holdTheClock(page)

    await letGo(page, [{ name: 'big.drawio', text: BIG }])
    await expect(page.locator(BAR)).toBeVisible({ timeout: 60_000 })
    // A diagram and a picture: neither is opened or added while the first file is read.
    await letGo(page, [{ name: 'plan.drawio', text: PLAN }])
    await expect(said(page, shell, 'still being converted')).toContainText(STILL, { timeout: 60_000 })
    await letGo(page, [{ name: 'photo.svg', text: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>', type: 'image/svg+xml' }])
    expect([await onStage(page), await tabs(page)]).toEqual([first, [`${first.name}*`]])

    // The first file goes on: one new tab, with its diagram, and the bar is gone.
    await page.clock.resume()
    await expect.poll(() => tabs(page), { timeout: 60_000 }).toEqual([first.name, 'big*'])
    await expect(page.locator(BAR)).toHaveCount(0, { timeout: 60_000 })
    await expect.poll(async () => (await onStage(page)).labels.length, { timeout: 60_000 }).toBe(BIG_OF_EACH)
    expect(errors).toEqual([])
  })

  test(`in ${ui} the bar stands from the moment that a draw.io file is let go, while the part of the page that reads such files is still being loaded`, async ({ page }) => {
    // The part that reads draw.io files, as a development server and as a build name it: it comes when the case lets it.
    let comes: () => void = () => undefined
    const held = new Promise<void>((resolve) => (comes = resolve))
    await page.route(/\/src\/drawio\/index\.ts(\?.*)?$|\/assets\/drawio-[^/]*\.js$/, async (route) => {
      await held
      await route.continue()
    })
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)

    await letGo(page, [{ name: 'slow.drawio', text: PLAN }])
    const bar = page.locator(BAR)
    await expect(bar).toBeVisible({ timeout: 60_000 })
    // The file alone, and activity with no per cent: nothing of the file is read yet.
    await expect(bar.locator('.k-progress__label')).toHaveText('Converting “slow.drawio”')
    await expect(bar.locator('.k-progress__value')).toHaveCount(0)
    await expect(bar.locator('.k-progress')).toHaveClass(/is-indeterminate/)
    await expect(bar.locator('[role="status"]')).toHaveText('Converting “slow.drawio”')
    // What is let go meanwhile is told which file is being converted, under the bar that says so.
    await letGo(page, [{ name: 'plan.drawio', text: PLAN }])
    await expect(said(page, shell, 'still being converted')).toContainText(STILL.replace('big.drawio', 'slow.drawio'), { timeout: 60_000 })
    await expect(bar).toBeVisible()
    expect([await onStage(page), await tabs(page)]).toEqual([first, [`${first.name}*`]])

    // The part comes: the file is read, its diagram stands in a tab of its own, and the bar is gone.
    comes()
    await expect.poll(() => tabs(page), { timeout: 60_000 }).toEqual([first.name, 'slow*'])
    await expect(bar).toHaveCount(0, { timeout: 60_000 })
    expect(errors).toEqual([])
  })
}
