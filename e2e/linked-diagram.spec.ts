import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import type { APIRequestContext, Locator, Page } from '@playwright/test'
import { headersSaying, isHealthName } from '../src/api/wire.mjs'
import { lastNodeIds, nodeCount, openApp, shapeOnPage, stageCentre } from './helpers.ts'
import { openOptionsOfPressed } from './optionsOfPressed.ts'
import { openUnder, shapeMenu } from './shape-menu.ts'

/**
 * A "Diagram" shape links to another diagram of the workspace: it is found after "/", linked in its options by
 * the name of a diagram the workspace has, named on the stage with that diagram, and Cmd+Enter opens the diagram
 * in a tab. A typed path that leaves the workspace's folder is refused where it is typed.
 *
 * A link may also be a web address that begins with https://: the shape then says the address's host, and going
 * inside asks before anything is downloaded. Once a download is kept, going inside opens the copy at once, with
 * no question. A kept copy is checked for changes by a command of the list, and by the app itself behind the
 * opened copy where the person said yes to that with the download, once a day at the most: the changed diagram
 * opens in a new tab only when a person takes it, and the copy before it comes back by a command too. A kept copy
 * is forgotten by a command that asks first: the server removes the files of that one address. One more command
 * lists every copy that the workspace keeps, and a copy whose address this browser knows is forgotten from that
 * list by the same question. NO CASE HERE REACHES THE WEB: the case itself answers the route that would have the server
 * download (`page.route`), so the server behind the page is never asked to.
 *
 * THESE CASES NEED THE APP'S OWN SERVER BEHIND THE PAGE, with a workspace it may write in: each makes its two
 * diagrams there through the API and takes them away again. Against a page with no server they are skipped.
 * Real keys and a real pointer, in the classic interface and in the simple one.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = [
  { where: 'the classic interface', shell: '' },
  { where: 'the simple interface', shell: '&shell=lean' },
]

const CONCEPT = 'linked-diagram'
const TAB = '.doc-tabs [role="tab"]'

interface Made {
  id: string
  name: string
}

/** Whether the app's server answers behind the page: a build that is served as plain files has none. */
async function serverIsBehind(request: APIRequestContext): Promise<boolean> {
  const health = await request.get('/api/health').catch(() => null)
  const body = (await health?.json().catch(() => null)) as { name?: string } | null
  return isHealthName(body?.name)
}

async function make(request: APIRequestContext, name: string, ops: unknown[] = []): Promise<Made> {
  // Made as a tab of the app makes one: an open app adds a tab for a diagram that anyone else made, also on the pages of the cases beside this one.
  const made = await request.post('/api/diagrams', { headers: headersSaying({ client: 'browser' }), data: { name, ops } })
  expect(made.status(), `the workspace makes "${name}"`).toBe(201)
  return { id: ((await made.json()) as { id: string }).id, name }
}

const dialog = (page: Page): Locator => page.getByRole('dialog')
const says = (page: Page): Locator => dialog(page).locator('[data-link-says]')
const lit = (page: Page): Locator => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const onStage = (page: Page): Promise<string> => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
const linkOf = (page: Page, id: string): Promise<string | undefined> =>
  page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId]?.linkedDiagram as string | undefined, id)
const select = (page: Page, id: string) => page.evaluate((nodeId) => window.__app.useUI.getState().select({ nodeIds: [nodeId], edgeIds: [] }), id)

/** Every text the stage draws, as the scene holds it. */
const drawn = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const texts: string[] = []
    window.__app.bridge.root.scene.traverse((thing: { text?: unknown }) => {
      if (typeof thing.text === 'string') texts.push(thing.text)
    })
    return texts
  })

/** A host of 201 letters: the end of a host says whose it is, so the question must show it to its last label. */
const HOST = `${'a'.repeat(60)}.${'b'.repeat(60)}.${'c'.repeat(60)}.last-label.example`
const LAST_LABEL = 'last-label.example'
const ADDRESS = `https://${HOST}/team/payments.superglass.json`
const ELSEWHERE = 'https://raw.example/team/payments.superglass.json'

const question = (page: Page): Locator => page.getByRole('dialog', { name: 'Download a linked diagram?' })
/** The question that follows a press which just linked the shape to the address a host named. */
const followed = (page: Page): Locator => page.getByRole('dialog', { name: 'Download from the address you just linked?' })
/** The ids of the workspace's diagrams that are called `name`: other cases make diagrams of their own beside this one. */
const workspaceHas = async (request: APIRequestContext, name: string): Promise<string[]> =>
  ((await (await request.get('/api/diagrams')).json()) as { diagrams: Array<{ id: string; name: string }> }).diagrams.filter((each) => each.name === name).map((each) => each.id)

/** Goes inside the selected Diagram shape with the keyboard: its question opens. */
async function askByKey(page: Page, id: string): Promise<void> {
  await select(page, id)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(question(page)).toBeVisible()
}

/**
 * Opens the question and presses at once where "Download" stands and beside the dialog. True where both presses
 * fell inside the question's first 700 ms, which a busy machine may miss: the caller tries again then.
 */
async function pressedAtOnce(page: Page, id: string): Promise<boolean> {
  await askByKey(page, id)
  const at = (await question(page).locator('[data-linked-yes]').boundingBox())!
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
  await page.mouse.click(6, at.y)
  return (await page.locator('[data-takes-presses="false"]').count()) === 1
}

/** The three commands about the copy that the workspace keeps of a linked diagram: the check, the update, the step back. */
const COPY_COMMANDS = ['diagram.checkLinked', 'diagram.updateLinked', 'diagram.previousLinked'] as const

/** Where this browser keeps for which linked diagrams the app checks by itself, and when it last asked. */
const KEPT_CHECKS = 'superglass.linked.checks.v1'

/** A day goes by for the checks that the app makes by itself: every moment that the browser keeps for them is laid 24 hours back. */
const aDayGoesBy = (page: Page): Promise<void> =>
  page.evaluate((key) => {
    const kept = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, Record<string, number>>
    for (const ofFolder of Object.values(kept)) for (const address of Object.keys(ofFolder)) ofFolder[address] -= 24 * 60 * 60 * 1000
    localStorage.setItem(key, JSON.stringify(kept))
  }, KEPT_CHECKS)

/** The title of a command, as the list of commands shows it. */
const titleOf = (page: Page, id: string): Promise<string> =>
  page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === command)!.title, id)

/** Whether a command can run now. One that cannot is greyed in the list. */
const canRun = (page: Page, id: string): Promise<boolean> =>
  page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; enabled?: () => boolean }>).find((one) => one.id === command)!.enabled?.() ?? true, id)

/** Runs a command from the list of commands, by its title typed after "/". */
async function runFromList(page: Page, title: string): Promise<void> {
  await page.keyboard.press('/')
  await page.keyboard.type(title)
  await expect(lit(page)).toContainText(title)
  await page.keyboard.press('Enter')
}

/** Opens the options of the selected shape at "Linked diagram", as a person does in the interface in use. */
async function openLinkOptions(page: Page, id: string, simple: boolean): Promise<void> {
  await select(page, id)
  await openOptionsOfPressed(page, simple)
  await dialog(page).getByRole('tab', { name: 'Linked diagram' }).click()
  await expect(says(page)).toBeVisible()
}

async function closeOptions(page: Page): Promise<void> {
  // The first Escape may only leave a field.
  for (let press = 0; press < 3 && (await dialog(page).count()) > 0; press++) await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
}

for (const { where, shell } of INTERFACES) {
  test(`${where}: a Diagram shape is linked by the offer, names its diagram and opens it in a tab; a path out of the workspace is refused`, async ({ page, request }) => {
    test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: a linked diagram is a diagram of its workspace.')
    const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
    const home = await make(request, `Home ${tag}`)
    const payments = await make(request, `Payments ${tag}`, [{ op: 'addShape', concept: 'service', label: 'Ledger' }])
    const file = `${payments.id}.superglass.json`
    try {
      const asked: string[] = []
      page.on('request', (each) => asked.push(each.url()))
      const errors = await openApp(page, `doc=${home.id}&mode=2d${shell}`)
      await expect.poll(() => onStage(page)).toBe(home.name)

      // The shape: "/" finds it by "diagram", and it lands with a click; in the simple interface, at the list's Return.
      await page.keyboard.press('/')
      await page.keyboard.type('diagram')
      await expect(lit(page)).toContainText('Diagram')
      const before = await nodeCount(page)
      await page.keyboard.press('Enter')
      if (shell === '') {
        await expect.poll(() => inHand(page)).toBe(CONCEPT)
        const centre = await stageCentre(page)
        await page.mouse.click(centre.x, centre.y)
      }
      await expect.poll(() => nodeCount(page)).toBe(before + 1)
      const [id] = await lastNodeIds(page, 1)
      // The new shape's name is being edited: leave it as it is.
      await page.keyboard.press('Escape')
      await expect.poll(async () => (await drawn(page)).some((text) => text.includes('No diagram yet'))).toBe(true)

      // Its link: the workspace's diagrams are offered by name, and the one that is chosen is named.
      await openLinkOptions(page, id, shell !== '')
      await expect(says(page)).toHaveText('No diagram yet')
      await dialog(page).getByRole('combobox').click()
      await page.getByRole('option', { name: payments.name }).click()
      await expect.poll(() => linkOf(page, id)).toBe(file)
      await expect(says(page)).toHaveText(payments.name)

      // A path that leaves the workspace is refused in one sentence: the link stays, and nothing is asked of it.
      const field = dialog(page).locator('[data-link-file]')
      await field.fill('../secret.superglass.json')
      await field.press('Enter')
      await expect(says(page)).toHaveText(/^That path leaves the workspace's folder: [^.]*payments\.superglass\.json, or to a web address that begins with https:\/\/\.$/)
      expect(await linkOf(page, id)).toBe(file)
      expect(asked.filter((url) => url.includes('secret'))).toEqual([])
      await closeOptions(page)

      // The shape says what it links to under its own name.
      await expect.poll(async () => (await drawn(page)).some((text) => text.includes(payments.name))).toBe(true)

      // Cmd+Enter opens the linked diagram in a tab of its own, in front.
      await select(page, id)
      await page.keyboard.press('ControlOrMeta+Enter')
      await expect.poll(() => onStage(page)).toBe(payments.name)
      await expect(page.locator(TAB)).toHaveCount(2)

      // The tab a person came from is the way back; the same gesture again goes to the same tab, and makes no third.
      await page.locator(TAB).first().click()
      await expect.poll(() => onStage(page)).toBe(home.name)
      await select(page, id)
      await page.keyboard.press('ControlOrMeta+Enter')
      await expect.poll(() => onStage(page)).toBe(payments.name)
      await expect(page.locator(TAB)).toHaveCount(2)

      // The workspace's file keeps the link, and so a page that is loaded again has it.
      await page.locator(TAB).first().click()
      await expect.poll(() => onStage(page)).toBe(home.name)
      await expect
        .poll(async () => ((await (await request.get(`/api/diagrams/${home.id}`)).json()) as { document: { nodes: Record<string, { linkedDiagram?: string }> } }).document.nodes[id]?.linkedDiagram)
        .toBe(file)
      await page.reload()
      await page.waitForFunction(() => !!window.__app?.bridge?.root)
      await expect.poll(() => onStage(page)).toBe(home.name)
      await expect.poll(() => linkOf(page, id)).toBe(file)
      await expect.poll(async () => (await drawn(page)).some((text) => text.includes(payments.name))).toBe(true)
      expect(errors).toEqual([])
    } finally {
      for (const each of [home, payments]) await request.delete(`/api/diagrams/${each.id}`).catch(() => null)
    }
  })

  test(`${where}: a Diagram shape linked by a web address says its host, asks before anything is downloaded, and opens the download in a new tab`, async ({ page, request }, testInfo) => {
    test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the diagrams of this case are made in its workspace.')
    const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
    const home = await make(request, `Home ${tag}`, [{ op: 'addShape', concept: CONCEPT, label: 'Elsewhere' }])
    const payments = await make(request, `Payments ${tag}`, [{ op: 'addShape', concept: 'service', label: 'Ledger' }])
    try {
      // The case answers the route itself, as the server does: `open` answers the copy that is kept of an address
      // or `no-copy`, and a `fetch` that brings a diagram keeps it. `answer` is what a host would bring next.
      const sent: Array<{ address: string; do: string }> = []
      const kept = new Map<string, unknown>()
      let answer: { status: number; body: unknown } = { status: 502, body: { error: '…', code: 'not-reached' } }
      await page.route('**/api/linked', async (route) => {
        const asked = route.request().postDataJSON() as { address: string; do: string }
        sent.push(asked)
        const copy = kept.get(asked.address)
        const next = copy !== undefined ? { status: 200, body: copy } : asked.do === 'open' ? { status: 404, body: { error: '…', code: 'no-copy' } } : answer
        if (asked.do === 'fetch' && next.status === 201) kept.set(asked.address, next.body)
        await route.fulfill({ status: next.status, contentType: 'application/json', body: JSON.stringify(next.body) })
      })
      const downloads = (): unknown[] => sent.filter((each) => each.do === 'fetch')
      const errors = await openApp(page, `doc=${home.id}&mode=2d${shell}`)
      await expect.poll(() => onStage(page)).toBe(home.name)
      const id = await page.evaluate(
        (concept) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; concept?: string }>).find((node) => node.concept === concept)!.id,
        CONCEPT,
      )

      // The field: an address that is not taken is refused in the sentence of its rule, and nothing of it is kept.
      await openLinkOptions(page, id, shell !== '')
      const field = dialog(page).locator('[data-link-file]')
      await field.fill('https://localhost/payments.superglass.json')
      await field.press('Enter')
      await expect(says(page)).toHaveText('The host is this computer or one of a private network. A linked diagram comes from the web.')
      expect(await linkOf(page, id)).toBeUndefined()
      // One that is taken is kept as it is spelled, and the section says its host.
      await field.fill(`https://${HOST.toUpperCase()}/team/payments.superglass.json#top`)
      await field.press('Enter')
      await expect.poll(() => linkOf(page, id)).toBe(ADDRESS)
      await expect(says(page)).toHaveText(HOST)
      await closeOptions(page)
      // The shape says the host under its own name.
      await expect.poll(async () => (await drawn(page)).some((text) => text.includes(LAST_LABEL))).toBe(true)

      // FOR ITS FIRST 700 ms THE QUESTION TAKES NO PRESS: one on "Download" sends nothing, and one beside the
      // dialog leaves it open.
      let inTime = false
      for (let attempt = 0; attempt < 4 && !inTime; attempt++) {
        inTime = await pressedAtOnce(page, id)
        if (inTime) {
          await expect(question(page)).toBeVisible()
          expect(downloads()).toEqual([])
        }
        // "Not now" holds the focus all the while, so Enter says no; where the presses came too late, Esc closes what they left.
        await page.keyboard.press(inTime ? 'Enter' : 'Escape')
        await expect(question(page)).toHaveCount(0)
        sent.length = 0
      }
      expect(inTime, 'two presses fell inside the question’s first 700 ms in one of four attempts').toBe(true)

      // The question: a title of fixed words; the host alone on a line of its own, in the code font, whole to its
      // last label inside the dialog; under it the whole address; "Not now" has the focus.
      await askByKey(page, id)
      // Measured and pictured once it has come to rest.
      await question(page).locator('[data-takes-presses="true"]').waitFor()
      const host = question(page).locator('[data-linked-host]')
      await expect(host).toHaveText(HOST)
      await expect(question(page).locator('[data-linked-address]')).toHaveText(ADDRESS)
      await expect(question(page).locator('[data-linked-does]')).toHaveText("Superglass's server on this computer asks this host for the file now, keeps a copy in this workspace and opens the copy in a new tab.")
      await expect(question(page).getByRole('button', { name: 'Not now' })).toBeFocused()
      const laid = await host.evaluate((el, lastLabel) => {
        const text = el.firstChild as Text
        const range = document.createRange()
        range.setStart(text, text.length - lastLabel.length)
        range.setEnd(text, text.length)
        const last = range.getBoundingClientRect()
        const box = el.closest('[role="dialog"]')!.getBoundingClientRect()
        const style = getComputedStyle(el)
        return {
          lastLabelInside: last.width > 0 && last.left >= box.left && last.right <= box.right && last.top >= box.top && last.bottom <= box.bottom,
          cut: el.scrollWidth > el.clientWidth + 1 || style.textOverflow === 'ellipsis',
          lines: el.getBoundingClientRect().height / parseFloat(style.fontSize),
          font: style.fontFamily,
        }
      }, LAST_LABEL)
      expect(laid.lastLabelInside).toBe(true)
      expect(laid.cut).toBe(false)
      expect(laid.lines).toBeGreaterThan(3)
      expect(laid.font).toContain('monospace')
      const picture = testInfo.outputPath('the-question.png')
      await page.screenshot({ path: picture })
      await testInfo.attach('the question', { path: picture, contentType: 'image/png' })
      // Esc says no too.
      await page.keyboard.press('Escape')
      await expect(question(page)).toHaveCount(0)
      expect(downloads()).toEqual([])

      // A double click on the bar's button over the shape: the first press opens the question and the second
      // answers nothing.
      await select(page, id)
      const onBar = page.locator('.seltool__open')
      if (await onBar.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false)) {
        await onBar.dblclick()
        await expect(question(page)).toBeVisible()
        expect(downloads()).toEqual([])
        await page.keyboard.press('Escape')
        await expect(question(page)).toHaveCount(0)
      }

      // "Download": the kept copy was asked for at the press, and the yes sends ONE download with the address the
      // question showed. The diagram opens in a new tab under an id of the page's own making, and the app says
      // where it came from and that the workspace keeps it.
      const served = ((await (await request.get(`/api/diagrams/${payments.id}`)).json()) as { document: unknown }).document
      const card = { name: payments.name, host: HOST, fetched: new Date().toISOString(), bytes: 2048, fetchedHere: true }
      answer = { status: 201, body: { address: ADDRESS, host: HOST, card, document: served } }
      sent.length = 0
      await askByKey(page, id)
      await question(page).locator('[data-takes-presses="true"]').waitFor()
      await question(page).getByRole('button', { name: 'Download' }).click()
      await expect.poll(() => onStage(page)).toBe(payments.name)
      await expect(page.locator(TAB)).toHaveCount(2)
      await expect(question(page)).toHaveCount(0)
      expect(sent).toEqual([
        { address: ADDRESS, do: 'open' },
        { address: ADDRESS, do: 'fetch' },
      ])
      const copyId = await page.evaluate(() => window.__app.useDoc.getState().doc.id as string)
      expect(copyId).toMatch(/^linked\.d_[a-z0-9]{8}$/)
      const keptLine = new RegExp(`^Kept in this workspace, your download of (just now|\\d\\d:\\d\\d), from ${HOST.replaceAll('.', '\\.')}: “${payments.name}”\\.$`)
      await expect(page.getByText(keptLine).first()).toBeVisible()
      // The copy is no diagram of the workspace's own: its list has the one that was made there and no other.
      await page.waitForTimeout(1500)
      expect(await workspaceHas(request, payments.name)).toEqual([payments.id])

      // The tab a person came from is the way back. A COPY IS KEPT NOW, SO GOING INSIDE OPENS IT AT ONCE: no
      // question, no download, and the copy's own tab comes to the front: no third tab.
      await page.locator(TAB).first().click()
      await expect.poll(() => onStage(page)).toBe(home.name)
      sent.length = 0
      await select(page, id)
      await page.keyboard.press('ControlOrMeta+Enter')
      await expect.poll(() => onStage(page)).toBe(payments.name)
      await expect(question(page)).toHaveCount(0)
      await expect(page.locator(TAB)).toHaveCount(2)
      expect(sent).toEqual([{ address: ADDRESS, do: 'open' }])
      expect(await page.evaluate(() => window.__app.useDoc.getState().doc.id as string)).toBe(copyId)
      await expect(page.getByText(keptLine).first()).toBeVisible()
      const keptPicture = testInfo.outputPath('the-kept-copy.png')
      await page.screenshot({ path: keptPicture })
      await testInfo.attach('the kept copy, opened at once', { path: keptPicture, contentType: 'image/png' })

      // Where the copy is gone from the folder, going inside asks again. A host that sends on: its place stands
      // on a line of its own, and one press links the shape to it once that button has stood for a moment. The
      // place is then asked about by a new question, as the shape's own link.
      await page.locator(TAB).first().click()
      await expect.poll(() => onStage(page)).toBe(home.name)
      kept.clear()
      sent.length = 0
      answer = { status: 502, body: { error: '…', code: 'sends-on', to: ELSEWHERE } }
      await askByKey(page, id)
      await question(page).locator('[data-takes-presses="true"]').waitFor()
      await question(page).getByRole('button', { name: 'Download' }).click()
      await expect(question(page).locator('[data-linked-says]')).toHaveText('The diagram is not at this address: the host names another place. Superglass asked nothing of that place.')
      await expect(question(page).locator('[data-linked-to]')).toHaveText(ELSEWHERE)
      const link = question(page).getByRole('button', { name: 'Link this shape to that address' })
      await expect(link).not.toHaveAttribute('aria-disabled', 'true')
      const namedPicture = testInfo.outputPath('the-address-a-host-names.png')
      await page.screenshot({ path: namedPicture })
      await testInfo.attach('the address a host names, with the press that links the shape to it', { path: namedPicture, contentType: 'image/png' })
      await link.click()
      await expect.poll(() => linkOf(page, id)).toBe(ELSEWHERE)
      await expect(question(page)).toHaveCount(0)
      await expect(followed(page).locator('[data-linked-host]')).toHaveText('raw.example')
      await expect(followed(page)).toContainText('This shape now links to a diagram on the web, at this host:')
      await expect(followed(page).locator('[data-linked-stays]')).toHaveText('“Not now” downloads nothing and keeps the new link. Undo brings the old link back.')
      await expect(followed(page).locator('[data-linked-says]')).toHaveCount(0)

      // A refusal says its sentence in the question, which stays open with "Close", and nothing opens.
      answer = { status: 502, body: { error: '…', code: 'not-reached' } }
      await followed(page).locator('[data-takes-presses="true"]').waitFor()
      await followed(page).getByRole('button', { name: 'Download' }).click()
      await expect(followed(page).locator('[data-linked-says]')).toHaveText('The host could not be reached, or it did not send the whole diagram within 20 seconds.')
      // The address that the host named was asked for as a kept copy first, as a press on a shape asks.
      expect(sent).toEqual([
        { address: ADDRESS, do: 'open' },
        { address: ADDRESS, do: 'fetch' },
        { address: ELSEWHERE, do: 'open' },
        { address: ELSEWHERE, do: 'fetch' },
      ])
      await expect(followed(page).locator('[data-linked-no]')).toHaveText('Close')
      await followed(page).locator('[data-linked-no]').click()
      await expect(followed(page)).toHaveCount(0)
      await expect(page.locator(TAB)).toHaveCount(2)
      await expect.poll(() => onStage(page)).toBe(home.name)
      expect(errors).toEqual([])
    } finally {
      for (const each of [home, payments]) await request.delete(`/api/diagrams/${each.id}`).catch(() => null)
    }
  })

  test(`${where}: a kept copy is checked for changes from the list of commands; the changed diagram opens in a new tab when it is taken, the copy before it comes back, and the same command then brings the updated one again`, async ({ page, request }, testInfo) => {
    test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the diagrams of this case are made in its workspace.')
    const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
    const home = await make(request, `Home ${tag}`, [{ op: 'addShape', concept: CONCEPT, label: 'Elsewhere' }])
    const payments = await make(request, `Payments ${tag}`, [{ op: 'addShape', concept: 'service', label: 'Ledger' }])
    const changed = await make(request, `Payments changed ${tag}`, [{ op: 'addShape', concept: 'service', label: 'Ledger' }])
    const linked = 'https://diagrams.example/team/payments.superglass.json'
    try {
      const documentOf = async (made: Made): Promise<unknown> => ((await (await request.get(`/api/diagrams/${made.id}`)).json()) as { document: unknown }).document
      // The case answers the route itself, as the server does: a check answers what the host is said to have, an
      // update makes the changed diagram the copy, and at each way back the two kept copies change places.
      const kept = { name: payments.name, host: 'diagrams.example', fetched: new Date(Date.now() - 120_000).toISOString(), bytes: 2048, fetchedHere: true, changed: false, previous: false }
      const copies = {
        update: { card: { ...kept, name: changed.name, fetched: new Date().toISOString(), previous: true }, document: await documentOf(changed) },
        previous: { card: { ...kept, previous: true }, document: await documentOf(payments) },
      }
      let hostHas: 'same' | 'changed' = 'same'
      let inPlace: keyof typeof copies = 'previous'
      const sent: string[] = []
      await page.route('**/api/linked', async (route) => {
        const asked = route.request().postDataJSON() as { address: string; do: 'check' | 'update' | 'previous' }
        sent.push(asked.do)
        if (asked.do !== 'check') inPlace = asked.do === 'previous' && inPlace === 'previous' ? 'update' : asked.do
        const body = asked.do === 'check' ? { found: hostHas, card: { ...kept, changed: hostHas === 'changed' } } : copies[inPlace]
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ address: asked.address, host: 'diagrams.example', ...body }) })
      })
      const errors = await openApp(page, `doc=${home.id}&mode=2d${shell}`)
      await expect.poll(() => onStage(page)).toBe(home.name)
      const id = await page.evaluate(
        ([concept, address]) => {
          const { useDoc } = window.__app
          const shape = (Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; concept?: string }>).find((node) => node.concept === concept)!.id
          useDoc.getState().apply((draft: { nodes: Record<string, { linkedDiagram?: string }> }) => {
            draft.nodes[shape].linkedDiagram = address
          })
          return shape
        },
        [CONCEPT, linked],
      )

      const [check, update, previous] = await Promise.all(COPY_COMMANDS.map((command) => titleOf(page, command)))

      // With the shape selected, the command asks the host: no change, and nothing opens.
      await select(page, id)
      await runFromList(page, check)
      await expect(page.getByText('No change at diagrams.example.').first()).toBeVisible()

      // The host has another diagram now: the check says so and what takes it, and still opens nothing.
      hostHas = 'changed'
      await runFromList(page, check)
      await expect(page.getByText(`Changed online. “${update}”, in the list of commands or in the shape's menu, opens it in a new tab. It is at diagrams.example.`).first()).toBeVisible()
      await expect(page.locator(TAB)).toHaveCount(1)
      expect(sent).toEqual(['check', 'check'])

      // With an update known, "linked" typed whole leads with the check, which changes nothing: Enter takes no
      // update that the typing did not ask for.
      await page.keyboard.press('/')
      await page.keyboard.type('linked')
      await expect(lit(page)).toContainText(check)
      await page.keyboard.press('Escape')
      const picture = testInfo.outputPath('the-check.png')
      await page.screenshot({ path: picture })
      await testInfo.attach('a check that found a change', { path: picture, contentType: 'image/png' })

      // The person takes it: the changed diagram is in front in a new tab, under an id of the page's own making.
      await runFromList(page, update)
      await expect.poll(() => onStage(page)).toBe(changed.name)
      await expect(page.locator(TAB)).toHaveCount(2)
      await expect(page.getByText(`Updated from diagrams.example. “${previous}” brings the copy before it back.`).first()).toBeVisible()
      expect(await page.evaluate(() => window.__app.useDoc.getState().doc.id as string)).toMatch(/^linked\.d_[a-z0-9]{8}$/)

      // From inside the new copy, with nothing selected, the way back: the copy before it, in a tab of its own.
      await runFromList(page, previous)
      await expect.poll(() => onStage(page)).toBe(payments.name)
      await expect(page.locator(TAB)).toHaveCount(3)
      await expect(page.getByText('Using the previous copy from diagrams.example again.').first()).toBeVisible()
      expect(sent).toEqual(['check', 'check', 'update', 'previous'])

      // The same command again: the list says that it brings the updated copy now, the two change places once
      // more, and the app says which of them is in use.
      await page.keyboard.press('/')
      await page.keyboard.type(previous)
      await expect(lit(page)).toContainText('The updated copy, which you stepped back from')
      await page.keyboard.press('Enter')
      await expect.poll(() => onStage(page)).toBe(changed.name)
      await expect(page.locator(TAB)).toHaveCount(3)
      await expect(page.getByText('Using the updated copy from diagrams.example again.').first()).toBeVisible()
      expect(sent).toEqual(['check', 'check', 'update', 'previous', 'previous'])
      expect(errors).toEqual([])
    } finally {
      for (const each of [home, payments, changed]) await request.delete(`/api/diagrams/${each.id}`).catch(() => null)
    }
  })

  test(`${where}: the message of a change that a check found carries the button of the update; it takes no press of a pointer that rested where it came up; one press of a pointer that moved opens the changed diagram in a new tab, and the button is gone`, async ({ page, request }, testInfo) => {
    test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the diagrams of this case are made in its workspace.')
    const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
    const home = await make(request, `Desk ${tag}`, [{ op: 'addShape', concept: CONCEPT, label: 'Elsewhere' }])
    const changed = await make(request, `Ledger changed ${tag}`, [{ op: 'addShape', concept: 'service', label: 'Ledger' }])
    const linked = 'https://sketches.example/team/ledger.superglass.json'
    try {
      const document = ((await (await request.get(`/api/diagrams/${changed.id}`)).json()) as { document: unknown }).document
      // The case answers the route itself, as the server does: a check finds a change that waits, an update makes it the copy.
      const kept = { name: `Ledger ${tag}`, host: 'sketches.example', fetched: new Date(Date.now() - 120_000).toISOString(), bytes: 2048, fetchedHere: true, changed: true, previous: false }
      const taken = { card: { ...kept, name: changed.name, fetched: new Date().toISOString(), changed: false, previous: true }, document }
      const sent: string[] = []
      await page.route('**/api/linked', async (route) => {
        const asked = route.request().postDataJSON() as { address: string; do: string }
        sent.push(asked.do)
        const body = asked.do === 'check' ? { found: 'changed', card: kept } : taken
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ address: asked.address, host: 'sketches.example', ...body }) })
      })
      const errors = await openApp(page, `doc=${home.id}&mode=2d&theme=dark${shell}`)
      await expect.poll(() => onStage(page)).toBe(home.name)
      const id = await linkTheShape(page, linked)
      const [check, update] = await Promise.all(COPY_COMMANDS.map((command) => titleOf(page, command)))

      await select(page, id)
      await runFromList(page, check)
      // The message stands beside its button: a pop-up over the stage, or the saying on the place line of the simple interface.
      const said = shell === '' ? page.locator('.chrome-toast-kept') : page.getByTestId('lean-said')
      const offer = `button[data-command="${COPY_COMMANDS[1]}"]`
      const button = said.locator(offer)
      await expect(said.getByText('Changed online.', { exact: false }).first()).toBeVisible()
      await expect(button).toHaveText(update)
      const picture = testInfo.outputPath('the-update-offered.png')
      await page.screenshot({ path: picture })
      await testInfo.attach('a change that offers its update', { path: picture, contentType: 'image/png' })

      // The button goes with the selection and comes back with it, under a pointer that rests where it stood:
      // a press of that pointer, which never moved, is not taken.
      const box = (await button.boundingBox())!
      const rests = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      await page.mouse.move(rests.x, rests.y)
      await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] }))
      await expect(page.locator(offer)).toHaveCount(0)
      await select(page, id)
      await expect(button).toHaveText(update)
      const back = (await button.boundingBox())!
      expect(rests.x > back.x && rests.x < back.x + back.width && rests.y > back.y && rests.y < back.y + back.height).toBe(true)
      await page.mouse.down()
      await page.mouse.up()
      await expect(button).toHaveText(update)
      expect(await onStage(page)).toBe(home.name)

      // One press of a pointer that has been somewhere else takes the change: the changed diagram is in front in a new tab, and nothing is left to press.
      await page.mouse.move(rests.x + 60, rests.y - 80)
      await button.click()
      await expect.poll(() => onStage(page)).toBe(changed.name)
      await expect(page.locator(TAB)).toHaveCount(2)
      expect(sent).toEqual(['check', 'update'])
      await expect(page.locator(offer)).toHaveCount(0)
      expect(errors).toEqual([])
    } finally {
      for (const each of [home, changed]) await request.delete(`/api/diagrams/${each.id}`).catch(() => null)
    }
  })

  test(`${where}: a kept copy that the person said yes to is checked by itself when they go inside a day later, once; a change is said and not taken; the row of the shape's menu takes the yes back; nothing is asked when the drawing is loaded again`, async ({ page, request }, testInfo) => {
    test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the diagrams of this case are made in its workspace.')
    const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
    const home = await make(request, `Home ${tag}`, [{ op: 'addShape', concept: CONCEPT, label: 'Elsewhere' }])
    const payments = await make(request, `Payments ${tag}`, [{ op: 'addShape', concept: 'service', label: 'Ledger' }])
    const linked = `https://diagrams.example/team/${tag}.superglass.json`
    try {
      // The case answers the route itself, as the server does: `open` answers the kept copy or `no-copy`, a
      // `fetch` downloads and keeps, and a `check` answers what the host is said to have.
      const document = ((await (await request.get(`/api/diagrams/${payments.id}`)).json()) as { document: unknown }).document
      const card = { name: payments.name, host: 'diagrams.example', fetched: new Date().toISOString(), bytes: 2048, fetchedHere: true, changed: false, previous: false }
      let isKept = false
      let hostHas: 'same' | 'changed' = 'same'
      const sent: string[] = []
      const answered: string[] = []
      await page.route('**/api/linked', async (route) => {
        const asked = route.request().postDataJSON() as { address: string; do: 'open' | 'fetch' | 'check' }
        sent.push(asked.do)
        const copy = { address: asked.address, host: 'diagrams.example', card, document }
        let answer: { status: number; body: unknown } = { status: 200, body: copy }
        if (asked.do === 'check') answer = { status: 200, body: { address: asked.address, host: 'diagrams.example', found: hostHas, card: { ...card, changed: hostHas === 'changed' } } }
        else if (asked.do === 'fetch') answer = { status: 201, body: copy }
        else if (!isKept) answer = { status: 404, body: { error: '…', code: 'no-copy' } }
        isKept ||= asked.do === 'fetch'
        await route.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) })
        answered.push(asked.do)
      })
      /** What the app says just now, but for the line of the copy that stands. */
      const saidBesideTheCopy = async (): Promise<string[]> => {
        const lines = await page.evaluate(() => (window.__app.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message))
        return lines.filter((line) => !line.startsWith('Kept in this workspace, '))
      }
      const errors = await openApp(page, `doc=${home.id}&mode=2d${shell}`)
      await expect.poll(() => onStage(page)).toBe(home.name)
      const id = await linkTheShape(page, linked)
      /** The names of the fields that the drawing holds for the shape. */
      const shapeAsDrawn = (): Promise<string[]> => page.evaluate((nodeId) => Object.keys(window.__app.useDoc.getState().doc.nodes[nodeId] as object).sort(), id)
      const asLinked = await shapeAsDrawn()
      const [update, itself] = await Promise.all(['diagram.updateLinked', 'diagram.itselfLinked'].map((command) => titleOf(page, command)))
      const keptLine = page.getByText(/^Kept in this workspace, your download of /)
      const changedLine = page.getByText(`Changed online. “${update}”, in the list of commands or in the shape's menu, opens it in a new tab. It is at diagrams.example.`)
      /** From the first drawing, the person goes inside the shape by the keyboard: the kept copy stands in its tab. */
      const insideAgain = async (): Promise<void> => {
        await page.locator(TAB).first().click()
        await expect.poll(() => onStage(page)).toBe(home.name)
        sent.length = 0
        answered.length = 0
        await select(page, id)
        await page.keyboard.press('ControlOrMeta+Enter')
        await expect.poll(() => onStage(page)).toBe(payments.name)
        // The simple interface has one status line: where a check found a change, its line stands in the place of the copy's.
        await expect(keptLine.or(changedLine).first()).toBeVisible()
      }
      /** The row of the shape's own menu that switches the check, one level down under "More", opened by the pointer. */
      const rowOfTheShape = async (): Promise<Locator> => {
        const at = await shapeOnPage(page, id)
        await page.mouse.click(at.x, at.y, { button: 'right' })
        await expect(shapeMenu(page)).toBeVisible()
        return (await openUnder(page, 'More')).getByRole('menuitemcheckbox', { name: 'Check diagrams.example when I go inside' })
      }

      // THE QUESTION SAYS IT BEFORE THE YES: under what a yes does now, what going inside does from then on and
      // what switches that off.
      await askByKey(page, id)
      await question(page).locator('[data-takes-presses="true"]').waitFor()
      await expect(question(page).locator('[data-linked-does] + [data-linked-later]')).toHaveText(
        `After that, when you go inside a shape that links to this address, it asks this host whether the diagram has changed, once a day at the most. A changed diagram is downloaded and kept beside your copy, which stays as it is until you update it. To switch that off, choose “${itself}” in the list of commands or in the shape's menu.`,
      )
      const asking = testInfo.outputPath('the-question-says-the-check.png')
      await page.screenshot({ path: asking })
      await testInfo.attach('the question says what going inside does after the download', { path: asking, contentType: 'image/png' })

      // "Download": the copy stands in its tab, and no host is asked again that day, however often the person goes inside.
      await question(page).getByRole('button', { name: 'Download' }).click()
      await expect.poll(() => onStage(page)).toBe(payments.name)
      await expect(page.locator(TAB)).toHaveCount(2)
      expect(sent).toEqual(['open', 'fetch'])
      await insideAgain()
      expect(sent).toEqual(['open'])

      // A DAY LATER the copy opens at once and, behind it, the host is asked once. Nothing changed: the app says no line of a check.
      await aDayGoesBy(page)
      await insideAgain()
      await expect.poll(() => answered).toEqual(['open', 'check'])
      // The answer has been read by the next frames: nothing was said of it.
      await page.evaluate(() => new Promise((frame) => requestAnimationFrame(() => requestAnimationFrame(frame))))
      expect(await saidBesideTheCopy()).toEqual([])
      expect(sent).toEqual(['open', 'check'])
      await insideAgain()
      expect(sent).toEqual(['open'])

      // The host has another diagram, and a day goes by: the change is said and not taken. The tabs are as they were, and the update can be chosen.
      hostHas = 'changed'
      await aDayGoesBy(page)
      await insideAgain()
      await expect(changedLine.first()).toBeVisible()
      expect(sent).toEqual(['open', 'check'])
      await expect(page.locator(TAB)).toHaveCount(2)
      await expect.poll(() => onStage(page)).toBe(payments.name)
      expect(await canRun(page, 'diagram.updateLinked')).toBe(true)

      // THE DRAWING LOADED AGAIN, a day later, and the shape selected: nothing is sent. The link is in the workspace's file by then.
      await page.locator(TAB).first().click()
      await expect.poll(() => onStage(page)).toBe(home.name)
      await expect.poll(async () => ((await (await request.get(`/api/diagrams/${home.id}`)).json()) as { document: { nodes: Record<string, { linkedDiagram?: string }> } }).document.nodes[id]?.linkedDiagram).toBe(linked)
      await aDayGoesBy(page)
      sent.length = 0
      await page.reload()
      await page.waitForFunction(() => !!window.__app?.bridge?.root)
      await expect.poll(() => onStage(page)).toBe(home.name)
      await select(page, id)

      // THE ROW OF THE SHAPE'S MENU is ticked while the yes stands. A press takes the yes back, and the app says so in one line.
      const ticked = await rowOfTheShape()
      await expect(ticked).toHaveAttribute('aria-checked', 'true')
      const menu = testInfo.outputPath('the-row-of-the-menu.png')
      await page.screenshot({ path: menu })
      await testInfo.attach('the row of the shape’s menu, ticked', { path: menu, contentType: 'image/png' })
      expect(sent).toEqual([])
      await ticked.click()
      await expect(page.getByText('Going inside a shape that links to this address no longer asks diagrams.example. Your copy stays as it is.').first()).toBeVisible()
      await expect(await rowOfTheShape()).toHaveAttribute('aria-checked', 'false')
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
      expect(sent).toEqual([])

      // From then on going inside asks no host, however old the copy is.
      await select(page, id)
      await page.keyboard.press('ControlOrMeta+Enter')
      await expect.poll(() => onStage(page)).toBe(payments.name)
      await expect(keptLine.first()).toBeVisible()
      expect(sent).toEqual(['open'])

      // What the browser kept of the download is as a download leaves it, and the drawing has no new field.
      const yes = await page.evaluate(() => JSON.parse(localStorage.getItem('superglass.linked.yes.v1') ?? '{}') as Record<string, Record<string, number>>)
      expect(Object.values(yes).map((ofFolder) => ofFolder[linked])).toContain(Date.parse(card.fetched))
      await page.locator(TAB).first().click()
      await expect.poll(() => onStage(page)).toBe(home.name)
      expect(await shapeAsDrawn()).toEqual(asLinked)
      expect(errors).toEqual([])
    } finally {
      for (const each of [home, payments]) await request.delete(`/api/diagrams/${each.id}`).catch(() => null)
    }
  })
}

/** Gives the one Diagram shape of the open diagram a link, as a file or a program gives it one, and answers its id. */
/**
 * The means of laying a kept copy into the workspace of the server, as the server writes one: the two files of a
 * copy in the folder `.linked`, named by the SHA-256 of its address. `lies` reads them back from the disk.
 */
function keptCopiesIn(workspace: string, copy: string, fetched: string) {
  const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex')
  const folder = path.join(workspace, '.linked')
  const filesOf = ({ address }: { address: string }): string[] => ['json', 'meta.json'].map((ending) => path.join(folder, `${sha256(address)}.${ending}`))
  const lay = ({ host, address }: { host: string; address: string }, at = fetched): void => {
    const [diagram, small] = filesOf({ address })
    writeFileSync(diagram, copy)
    writeFileSync(small, JSON.stringify({ version: 1, host, fetched: at, bytes: Buffer.byteLength(copy), sha256: sha256(copy), written: sha256(copy) }))
  }
  const lies = (of: { address: string }): string[] => filesOf(of).map((file) => (existsSync(file) ? readFileSync(file, 'utf8') : 'gone'))
  mkdirSync(folder, { recursive: true })
  return { filesOf, lay, lies }
}

async function linkTheShape(page: Page, link: string): Promise<string> {
  return page.evaluate(
    ([concept, to]) => {
      const { useDoc } = window.__app
      const shape = (Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; concept?: string }>).find((node) => node.concept === concept)!.id
      useDoc.getState().apply((draft: { nodes: Record<string, { linkedDiagram?: string }> }) => {
        draft.nodes[shape].linkedDiagram = to
      })
      return shape
    },
    [CONCEPT, link],
  )
}

test('a shape whose address sends on is linked to the address the host names by one press; a copy kept of that address opens at once, and going inside again asks nobody; Undo brings the old link back', async ({ page, request }) => {
  test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the diagrams of this case are made in its workspace.')
  const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
  const home = await make(request, `Home ${tag}`, [{ op: 'addShape', concept: CONCEPT, label: 'Elsewhere' }])
  const payments = await make(request, `Payments ${tag}`, [{ op: 'addShape', concept: 'service', label: 'Ledger' }])
  const first = 'https://first.example/team/payments.superglass.json'
  try {
    // The case answers the route itself. The shape's own address sends on to another, and the folder came with
    // a copy under that other address: the server answers it from the folder, says that it did not download it,
    // and its small file names a time that is ahead of the clock.
    const served = ((await (await request.get(`/api/diagrams/${payments.id}`)).json()) as { document: unknown }).document
    const planted = { address: ELSEWHERE, host: 'raw.example', card: { name: payments.name, host: 'raw.example', fetched: new Date(Date.now() + 3_600_000).toISOString(), bytes: 2048, fetchedHere: false }, document: served }
    const sent: Array<{ address: string; do: string }> = []
    await page.route('**/api/linked', async (route) => {
      const asked = route.request().postDataJSON() as { address: string; do: string }
      sent.push(asked)
      const next =
        asked.address === ELSEWHERE
          ? { status: 200, body: planted }
          : asked.do === 'open'
            ? { status: 404, body: { error: '…', code: 'no-copy' } }
            : { status: 502, body: { error: '…', code: 'sends-on', to: ELSEWHERE } }
      await route.fulfill({ status: next.status, contentType: 'application/json', body: JSON.stringify(next.body) })
    })
    const errors = await openApp(page, `doc=${home.id}&mode=2d`)
    await expect.poll(() => onStage(page)).toBe(home.name)
    const id = await linkTheShape(page, first)

    await askByKey(page, id)
    await question(page).locator('[data-takes-presses="true"]').waitFor()
    await question(page).getByRole('button', { name: 'Download' }).click()
    await expect(question(page).locator('[data-linked-to]')).toHaveText(ELSEWHERE)
    const link = question(page).getByRole('button', { name: 'Link this shape to that address' })
    await expect(link).not.toHaveAttribute('aria-disabled', 'true')
    await link.click()

    // The copy opens at once: no question says that a host is asked now, and no download is sent for that address.
    await expect.poll(() => onStage(page)).toBe(payments.name)
    await expect(question(page)).toHaveCount(0)
    expect(sent).toEqual([
      { address: first, do: 'open' },
      { address: first, do: 'fetch' },
      { address: ELSEWHERE, do: 'open' },
    ])
    // No question follows to say that the link changed: the app's one line says it before it speaks of the copy.
    await expect(
      page.getByText(`The link of “Elsewhere” in “${home.name}” was changed to this address, and Undo there brings the old link back. Kept in this workspace, not checked against the address, from raw.example: “${payments.name}”.`).first(),
    ).toBeVisible()
    expect(await page.evaluate(() => window.localStorage.getItem('superglass.linked.yes.v1'))).toBeNull()

    // Back on the first drawing, the shape links to the address that the host named, as a drawing keeps it.
    await page.locator(TAB).first().click()
    await expect.poll(() => onStage(page)).toBe(home.name)
    await expect.poll(() => linkOf(page, id)).toBe(ELSEWHERE)
    // Going inside again asks the app's own server for the copy of that address and nobody else: the first
    // address is asked about no more, and no question stands.
    await select(page, id)
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect.poll(() => onStage(page)).toBe(payments.name)
    await expect(question(page)).toHaveCount(0)
    expect(sent.slice(3)).toEqual([{ address: ELSEWHERE, do: 'open' }])
    // One step of Undo on the first drawing brings the old link back.
    await page.locator(TAB).first().click()
    await expect.poll(() => onStage(page)).toBe(home.name)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => linkOf(page, id)).toBe(first)
    expect(errors).toEqual([])
  } finally {
    for (const each of [home, payments]) await request.delete(`/api/diagrams/${each.id}`).catch(() => null)
  }
})

/** A host of 246 letters whose last label alone says whose it is. */
const LONG_NAMED_HOST = `${'a'.repeat(60)}.${'b'.repeat(60)}.${'c'.repeat(60)}.${'d'.repeat(55)}.example`
const LONG_NAMED = `https://${LONG_NAMED_HOST}/x.superglass.json`

/**
 * Where the last label of the named host stands in the question, and what the dialog's body shows of itself.
 * The label is in view where its rows lie inside the body and nothing lies over them.
 */
const endOfNamedHost = (page: Page): Promise<{ top: number; bottom: number; viewTop: number; viewBottom: number; uncovered: boolean }> =>
  page.evaluate((label) => {
    const host = document.querySelector('[data-linked-to-host]')!
    const text = host.firstChild as Text
    const range = document.createRange()
    range.setStart(text, text.length - label.length)
    range.setEnd(text, text.length)
    const rows = [...range.getClientRects()]
    const view = host.closest('.k-dialog__body')!.getBoundingClientRect()
    return {
      top: Math.round(Math.min(...rows.map((row) => row.top))),
      bottom: Math.round(Math.max(...rows.map((row) => row.bottom))),
      viewTop: Math.round(view.top),
      viewBottom: Math.round(view.bottom),
      uncovered: rows.every((row) => document.elementFromPoint(row.left + row.width / 2, row.top + row.height / 2) === host),
    }
  }, '.example')

for (const { width, height, larger } of [
  { width: 1280, height: 720, larger: 6 },
  { width: 1280, height: 480, larger: 0 },
  { width: 640, height: 480, larger: 0 },
  { width: 1280, height: 400, larger: 0 },
]) {
  test(`in a window of ${width} x ${height}${larger > 0 ? ' at the largest text' : ''}, the end of a named host of 246 letters is in view while the button takes a press; the Enter key held on the button links the shape once and answers nothing of the question that follows`, async ({ page, request }, testInfo) => {
    test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the diagram of this case is made in its workspace.')
    await page.setViewportSize({ width, height })
    const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
    const home = await make(request, `Home ${tag}`, [{ op: 'addShape', concept: CONCEPT, label: 'Elsewhere' }])
    const first = 'https://first.example/team/payments.superglass.json'
    try {
      // The case answers the route itself: no copy is kept of anything, and the first host sends on to the long one.
      const sent: Array<{ address: string; do: string }> = []
      await page.route('**/api/linked', async (route) => {
        const asked = route.request().postDataJSON() as { address: string; do: string }
        sent.push(asked)
        const next = asked.do === 'open' ? { status: 404, body: { error: '…', code: 'no-copy' } } : { status: 502, body: { error: '…', code: 'sends-on', to: LONG_NAMED } }
        await route.fulfill({ status: next.status, contentType: 'application/json', body: JSON.stringify(next.body) })
      })
      const errors = await openApp(page, `doc=${home.id}&mode=2d`)
      await expect.poll(() => onStage(page)).toBe(home.name)
      const id = await linkTheShape(page, first)
      for (let step = 0; step < larger; step++) await page.evaluate(() => window.__app.runCommand('settings.textLarger'))
      const steps = (): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length as number)

      await askByKey(page, id)
      await question(page).locator('[data-takes-presses="true"]').waitFor()
      await question(page).getByRole('button', { name: 'Download' }).click()
      await expect(question(page).locator('[data-linked-to-host]')).toHaveText(LONG_NAMED_HOST)
      const link = question(page).getByRole('button', { name: 'Link this shape to that address' })
      await expect(link).not.toHaveAttribute('aria-disabled', 'true')
      const end = await endOfNamedHost(page)
      testInfo.annotations.push({ type: 'the last label of the named host, and the body’s view', description: JSON.stringify(end) })
      expect(end.top).toBeGreaterThanOrEqual(end.viewTop)
      expect(end.bottom).toBeLessThanOrEqual(end.viewBottom)
      expect(end.uncovered).toBe(true)
      const picture = testInfo.outputPath('the-named-host.png')
      await page.screenshot({ path: picture })
      await testInfo.attach('the named host with its end in view, and the button that takes a press', { path: picture, contentType: 'image/png' })

      // Enter goes down on the button and stays down: the browser tells of the held key again and again.
      const before = await steps()
      await link.focus()
      await page.keyboard.down('Enter')
      await expect(followed(page)).toBeVisible()
      for (let repeat = 0; repeat < 10; repeat++) {
        await page.keyboard.down('Enter')
        await page.waitForTimeout(40)
      }
      await page.keyboard.up('Enter')
      await expect(followed(page).locator('[data-linked-host]')).toHaveText(LONG_NAMED_HOST)
      expect([await linkOf(page, id), await steps()]).toEqual([LONG_NAMED, before + 1])
      expect(sent).toEqual([
        { address: first, do: 'open' },
        { address: first, do: 'fetch' },
        { address: LONG_NAMED, do: 'open' },
      ])
      // The key pressed anew is heard: Enter on "Not now" says no, and the link stays as it was written.
      await page.keyboard.press('Enter')
      await expect(followed(page)).toHaveCount(0)
      expect(await linkOf(page, id)).toBe(LONG_NAMED)
      expect(sent).toHaveLength(3)
      expect(errors).toEqual([])
    } finally {
      await request.delete(`/api/diagrams/${home.id}`).catch(() => null)
    }
  })
}

/** What the question says over its buttons where a button came up under a pointer and took no press. */
const RESTS = 'This button came up where the pointer already was, so the press was not taken. Move the pointer, or press another part of the button.'

interface Box {
  x: number
  y: number
  width: number
  height: number
}

const inside = (box: Box, x: number, y: number): boolean => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height
const middleOf = (box: Box): { x: number; y: number } => ({ x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) })

test('three presses of a pointer at one place download once: the button that comes up under the pointer links nothing and says why; the pointer that moved links the shape, and a key on a button is taken', async ({ page, request }) => {
  test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the diagram of this case is made in its workspace.')
  const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
  const home = await make(request, `Home ${tag}`, [{ op: 'addShape', concept: CONCEPT, label: 'Elsewhere' }])
  const first = 'https://first.example/team/payments.superglass.json'
  try {
    // The case answers the route itself: no copy is kept of anything, and the first host sends on to another.
    const sent: Array<{ address: string; do: string }> = []
    await page.route('**/api/linked', async (route) => {
      const asked = route.request().postDataJSON() as { address: string; do: string }
      sent.push(asked)
      const next = asked.do === 'fetch' && asked.address === first ? { status: 502, body: { error: '…', code: 'sends-on', to: ELSEWHERE } } : { status: 404, body: { error: '…', code: 'no-copy' } }
      await route.fulfill({ status: next.status, contentType: 'application/json', body: JSON.stringify(next.body) })
    })
    const errors = await openApp(page, `doc=${home.id}&mode=2d`)
    await expect.poll(() => onStage(page)).toBe(home.name)
    const id = await linkTheShape(page, first)
    const steps = (): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
    const before = await steps()
    const pressWhereItRests = async (): Promise<void> => {
      await page.mouse.down()
      await page.mouse.up()
    }

    await askByKey(page, id)
    await question(page).locator('[data-takes-presses="true"]').waitFor()
    // The pointer comes to "Download", presses, and rests there.
    const download = (await question(page).locator('[data-linked-yes]').boundingBox())!
    const x = Math.round(download.x + download.width / 2)
    const y = Math.round(download.y + download.height / 2)
    await page.mouse.move(x - 200, y - 150)
    await page.mouse.move(x, y, { steps: 4 })
    await pressWhereItRests()
    const link = question(page).getByRole('button', { name: 'Link this shape to that address' })
    await expect(link).not.toHaveAttribute('aria-disabled', 'true')
    expect(inside((await link.boundingBox())!, x, y)).toBe(true)
    // Two more presses where it rests, each after the button has stood its first moment.
    await pressWhereItRests()
    await page.waitForTimeout(900)
    await pressWhereItRests()
    await page.waitForTimeout(900)
    expect(sent).toEqual([
      { address: first, do: 'open' },
      { address: first, do: 'fetch' },
    ])
    expect([await linkOf(page, id), await steps()]).toEqual([first, before])
    await expect(question(page).locator('[data-linked-waits]')).toHaveText(RESTS)

    // The sentence took room over the buttons. The pointer moves to where the button stands now, and its press links the shape.
    const now = (await link.boundingBox())!
    await page.mouse.move(now.x + now.width / 2, now.y + now.height / 2, { steps: 2 })
    await pressWhereItRests()
    await expect(followed(page)).toBeVisible()
    expect([await linkOf(page, id), await steps()]).toEqual([ELSEWHERE, before + 1])
    await followed(page).locator('[data-takes-presses="true"]').waitFor()
    await expect(followed(page).locator('[data-linked-waits]')).toHaveCount(0)
    expect(sent).toEqual([
      { address: first, do: 'open' },
      { address: first, do: 'fetch' },
      { address: ELSEWHERE, do: 'open' },
    ])

    // A key on a button has no pointer behind it: it is taken wherever the pointer rests.
    await followed(page).locator('[data-linked-yes]').focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => sent.at(-1)).toEqual({ address: ELSEWHERE, do: 'fetch' })
    expect(errors).toEqual([])
  } finally {
    await request.delete(`/api/diagrams/${home.id}`).catch(() => null)
  }
})

test.describe('the question while it changes what it shows', () => {
  interface Answer {
    status: number
    body: Record<string, unknown>
  }
  const NOT_REACHED: Answer = { status: 502, body: { error: '…', code: 'not-reached' } }
  const NOT_REACHED_SAYS = 'The host could not be reached, or it did not send the whole diagram within 20 seconds.'

  /**
   * A drawing with one Diagram shape that links to the address, and the question about it once it takes presses.
   * The case answers the route itself: a download as `host` answers it, when `host` lets it, and no copy is kept
   * of anything. `then` gets the shape and the count of downloads that were sent.
   */
  async function withQuestion(page: Page, request: APIRequestContext, address: string, host: () => Promise<Answer>, then: (id: string, downloads: () => number) => Promise<void>): Promise<void> {
    const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
    const home = await make(request, `Ledger ${tag}`, [{ op: 'addShape', concept: CONCEPT, label: 'Quarter' }])
    try {
      const sent: string[] = []
      await page.route('**/api/linked', async (route) => {
        const told = route.request().postDataJSON() as { do: string }
        sent.push(told.do)
        const { status, body } = told.do === 'fetch' ? await host() : { status: 404, body: { error: '…', code: 'no-copy' } }
        await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
      })
      const errors = await openApp(page, `doc=${home.id}&mode=2d`)
      await expect.poll(() => onStage(page)).toBe(home.name)
      const id = await linkTheShape(page, address)
      await askByKey(page, id)
      await question(page).locator('[data-takes-presses="true"]').waitFor()
      await then(id, () => sent.filter((word) => word === 'fetch').length)
      expect(errors).toEqual([])
    } finally {
      await request.delete(`/api/diagrams/${home.id}`).catch(() => null)
    }
  }

  /** One press of a pointer where it rests, as the given one of a row of presses. */
  async function pressAs(page: Page, nth: number): Promise<void> {
    await page.mouse.down({ clickCount: nth })
    await page.mouse.up({ clickCount: nth })
  }

  for (const [times, presses] of [
    ['double', 2],
    ['triple', 3],
  ] as const) {
    test(`a ${times} click on "Download" whose answer comes between its presses downloads once: the question stands and shows the answer`, async ({ page, request }) => {
      test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the diagram of this case is made in its workspace.')
      await withQuestion(
        page,
        request,
        'https://ledgers.example/team/quarter.superglass.json',
        async () => NOT_REACHED,
        async (_id, downloads) => {
          const at = middleOf((await question(page).locator('[data-linked-yes]').boundingBox())!)
          await page.mouse.move(at.x, at.y, { steps: 3 })
          await pressAs(page, 1)
          const answer = question(page).locator('[data-linked-says]')
          await answer.waitFor()
          for (let nth = 2; nth <= presses; nth++) await pressAs(page, nth)
          await expect(answer).toHaveText(NOT_REACHED_SAYS)
          expect(downloads()).toBe(1)
        },
      )
    })
  }

  test('a double click on "Download" while the host is slow: the button keeps its place, one download runs on, and its answer is shown', async ({ page, request }) => {
    test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the diagram of this case is made in its workspace.')
    let answerNow = (): void => undefined
    const held = new Promise<void>((resolve) => {
      answerNow = resolve
    })
    await withQuestion(
      page,
      request,
      'https://ledgers.example/team/year.superglass.json',
      async () => {
        await held
        return NOT_REACHED
      },
      async (_id, downloads) => {
        const download = question(page).locator('[data-linked-yes]')
        const before = (await download.boundingBox())!
        const at = middleOf(before)
        await page.mouse.move(at.x, at.y, { steps: 3 })
        await pressAs(page, 1)
        await pressAs(page, 2)
        await expect(question(page).locator('.linked-ask__body [role="status"]')).toHaveText('Downloading…')
        await expect(download).toHaveAttribute('aria-disabled', 'true')
        const during = (await download.boundingBox())!
        for (const side of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(during[side] - before[side]), `${side} of "Download"`).toBeLessThanOrEqual(1)
        expect(downloads()).toBe(1)
        answerNow()
        await expect(question(page).locator('[data-linked-says]')).toHaveText(NOT_REACHED_SAYS)
        expect(downloads()).toBe(1)
      },
    )
  })

  test.describe('with a finger', () => {
    test.use({ hasTouch: true })

    test('a second tap close to the tap on "Download" links nothing and the question says why; a tap on another part of the button links the shape', async ({ page, request }) => {
      test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the diagram of this case is made in its workspace.')
      const first = 'https://shelves.example/team/stock.superglass.json'
      await withQuestion(
        page,
        request,
        first,
        async () => ({ status: 502, body: { error: '…', code: 'sends-on', to: ELSEWHERE } }),
        async (id, downloads) => {
          const steps = (): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
          const before = await steps()
          const at = middleOf((await question(page).locator('[data-linked-yes]').boundingBox())!)
          await page.touchscreen.tap(at.x, at.y)
          // The answer brings the one button under the finger, with room beside the tap.
          const link = question(page).getByRole('button', { name: 'Link this shape to that address' })
          await expect(link).not.toHaveAttribute('aria-disabled', 'true')
          expect(inside((await link.boundingBox())!, at.x + 10, at.y)).toBe(true)
          await page.touchscreen.tap(at.x + 10, at.y)
          await expect(question(page).locator('[data-linked-waits]')).toHaveText(RESTS)
          await page.touchscreen.tap(at.x, at.y)
          await expect(question(page).locator('[data-linked-waits]')).toHaveText(RESTS)
          expect([await linkOf(page, id), await steps(), downloads()]).toEqual([first, before, 1])

          // The sentence took room over the buttons. The finger aims at another part of the button as it stands now.
          const now = (await link.boundingBox())!
          const aimed = { x: Math.round(now.x + 14), y: Math.round(now.y + now.height / 2) }
          expect(Math.hypot(aimed.x - at.x, aimed.y - at.y)).toBeGreaterThanOrEqual(24)
          await page.touchscreen.tap(aimed.x, aimed.y)
          await expect(followed(page)).toBeVisible()
          expect([await linkOf(page, id), await steps()]).toEqual([ELSEWHERE, before + 1])
        },
      )
    })
  })
})

test('a copy that lies in the workspace’s folder opens at once through the server’s own route: no question, no download, and the app says that it is not checked against the address', async ({ page, request }) => {
  test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the copy of this case is laid into its workspace.')
  const { workspace } = (await (await request.get('/api/health')).json()) as { workspace?: string }
  test.skip(workspace === undefined || !path.isAbsolute(workspace), 'The server does not say where its workspace lies.')
  const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
  const home = await make(request, `Home ${tag}`, [{ op: 'addShape', concept: CONCEPT, label: 'Elsewhere' }])
  const payments = await make(request, `Payments ${tag}`, [{ op: 'addShape', concept: 'service', label: 'Ledger' }])
  const address = `https://diagrams.example/team/kept-${tag}.superglass.json`
  // The two files of a kept copy as the server writes them, both named by the SHA-256 of the address: the
  // diagram, and the small file of its facts. This server did not download the copy: it finds it in its folder.
  const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex')
  const folder = path.join(workspace!, '.linked')
  const named = path.join(folder, sha256(address))
  const copy = JSON.stringify(((await (await request.get(`/api/diagrams/${payments.id}`)).json()) as { document: unknown }).document)
  const facts = { version: 1, host: 'diagrams.example', fetched: new Date().toISOString(), bytes: Buffer.byteLength(copy), sha256: sha256(copy), written: sha256(copy) }
  mkdirSync(folder, { recursive: true })
  writeFileSync(`${named}.json`, copy)
  writeFileSync(`${named}.meta.json`, JSON.stringify(facts))
  try {
    // The server itself answers for the kept copy. Any other word that the page might send is answered here,
    // so that nothing of this case can have the server ask a host.
    const sent: string[] = []
    await page.route('**/api/linked', async (route) => {
      const asked = route.request().postDataJSON() as { do: string }
      sent.push(asked.do)
      if (asked.do === 'open') await route.continue()
      else await route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: '…', code: 'not-reached' }) })
    })
    const errors = await openApp(page, `doc=${home.id}&mode=2d`)
    await expect.poll(() => onStage(page)).toBe(home.name)
    const id = await linkTheShape(page, address)
    await select(page, id)
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect.poll(() => onStage(page)).toBe(payments.name)
    await expect(question(page)).toHaveCount(0)
    await expect(page.locator(TAB)).toHaveCount(2)
    expect(sent).toEqual(['open'])
    expect(await page.evaluate(() => window.__app.useDoc.getState().doc.id as string)).toMatch(/^linked\.d_[a-z0-9]{8}$/)
    await expect(page.getByText(`Kept in this workspace, not checked against the address, from diagrams.example: “${payments.name}”.`).first()).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    for (const file of [`${named}.json`, `${named}.meta.json`]) rmSync(file, { force: true })
    for (const each of [home, payments]) await request.delete(`/api/diagrams/${each.id}`).catch(() => null)
  }
})

test('a diagram of ten Diagram shapes with web addresses is opened, selected shape by shape and loaded again: nothing is asked about any of them', async ({ page, request }) => {
  test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the diagram of this case is made in its workspace.')
  const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
  const home = await make(
    request,
    `Ten ${tag}`,
    Array.from({ length: 10 }, (_, n) => ({ op: 'addShape', concept: CONCEPT, label: `Elsewhere ${n}` })),
  )
  try {
    const asked: string[] = []
    page.on('request', (each) => {
      if (each.url().includes('/api/linked')) asked.push(each.postData() ?? '')
    })
    const errors = await openApp(page, `doc=${home.id}&mode=2d`)
    await expect.poll(() => onStage(page)).toBe(home.name)
    // Each shape is given an address of its own, as a program or a file gives it one.
    const ids = await page.evaluate((concept) => {
      const { useDoc } = window.__app
      const found = (Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; concept?: string }>).filter((node) => node.concept === concept).map((node) => node.id)
      useDoc.getState().apply((draft: { nodes: Record<string, { linkedDiagram?: string }> }) => {
        found.forEach((id, n) => {
          draft.nodes[id].linkedDiagram = `https://diagrams.example/team/${n}.superglass.json`
        })
      })
      return found
    }, CONCEPT)
    expect(ids).toHaveLength(10)
    const hostsDrawn = async (): Promise<number> => (await drawn(page)).filter((text) => text.includes('diagrams.example')).length
    await expect.poll(hostsDrawn).toBeGreaterThanOrEqual(10)
    // A program selects each shape in turn, which draws its options beside the stage.
    for (const id of ids) await select(page, id)
    // The workspace's file has the links, so the page that is loaded again opens a diagram of ten such shapes.
    const linkedInFile = async (): Promise<number> => {
      const file = (await (await request.get(`/api/diagrams/${home.id}`)).json()) as { document: { nodes: Record<string, { linkedDiagram?: string }> } }
      return Object.values(file.document.nodes).filter((node) => node.linkedDiagram?.startsWith('https://')).length
    }
    await expect.poll(linkedInFile).toBe(10)
    await page.reload()
    await page.waitForFunction(() => !!window.__app?.bridge?.root)
    await expect.poll(hostsDrawn).toBeGreaterThanOrEqual(10)
    await page.waitForTimeout(1000)
    expect(asked).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await request.delete(`/api/diagrams/${home.id}`).catch(() => null)
  }
})

test('an update with nothing to take says what to choose first and is not offered again; a folder that cannot be written leaves the copy as it was', async ({ page, request }) => {
  test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the diagram of this case is made in its workspace.')
  const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
  const home = await make(request, `Home ${tag}`, [{ op: 'addShape', concept: CONCEPT, label: 'Elsewhere' }])
  try {
    // The case answers the route itself, as the server answers once it has started again: the card of its last
    // check says that a changed diagram waits and that an earlier copy is kept, and it has neither to give.
    const card = { name: 'Payments', host: 'diagrams.example', fetched: new Date(Date.now() - 120_000).toISOString(), bytes: 2048, fetchedHere: false, changed: true, previous: true }
    const refusal = (status: number, code: string, more: Record<string, unknown> = {}) => ({ status, body: { error: 'A sentence of the server.', code, ...more } })
    let answers: Record<'check' | 'update' | 'previous', { status: number; body: unknown }> = {
      check: { status: 200, body: { found: 'changed', card } },
      update: refusal(404, 'no-next'),
      previous: refusal(404, 'no-previous'),
    }
    const sent: string[] = []
    await page.route('**/api/linked', async (route) => {
      const asked = route.request().postDataJSON() as { do: 'check' | 'update' | 'previous' }
      sent.push(asked.do)
      const { status, body } = answers[asked.do]
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    })
    const errors = await openApp(page, `doc=${home.id}&mode=2d`)
    await expect.poll(() => onStage(page)).toBe(home.name)
    const id = await linkTheShape(page, 'https://diagrams.example/team/payments.superglass.json')
    const [check, update, previous] = await Promise.all(COPY_COMMANDS.map((command) => titleOf(page, command)))
    const said = (sentence: string): Promise<void> => expect(page.getByText(sentence).first()).toBeVisible()
    const offered = (): Promise<boolean[]> => Promise.all([canRun(page, COPY_COMMANDS[1]), canRun(page, COPY_COMMANDS[2])])
    const takeIt = `“${update}”, in the list of commands or in the shape's menu, opens it in a new tab. It is at diagrams.example.`

    await select(page, id)
    await runFromList(page, check)
    await said(`Changed online. ${takeIt}`)
    expect(await offered()).toEqual([true, true])

    // Nothing waits after all. The app says what to choose first, and neither is offered again until a card says so.
    await runFromList(page, update)
    await said(`No changed diagram waits to be taken: choose “${check}” first.`)
    await runFromList(page, previous)
    await said(`No earlier copy of this diagram is kept: one is kept each time you choose “${update}”.`)
    expect(await offered()).toEqual([false, false])

    // Inside the server's minute a check is answered from the last one. Then the folder cannot be written: each
    // of the two says what was not done and that the copy is as it was, and both stay offered.
    answers = { check: { status: 200, body: { found: 'changed', soon: true, card } }, update: refusal(507, 'cannot-keep'), previous: refusal(507, 'cannot-keep') }
    await runFromList(page, check)
    await said(`Checked a moment ago: changed online. ${takeIt}`)
    await runFromList(page, update)
    await said('The server could not write into the folder of linked diagrams in this workspace, so the changed diagram was not taken. Your copy is as it was.')
    await runFromList(page, previous)
    await said('The server could not write into the folder of linked diagrams in this workspace, so the earlier copy was not brought back. Your copy is as it was.')
    expect(await offered()).toEqual([true, true])

    // A file could not be put back where it was: the copy may lie under another name, and neither is offered.
    answers = { ...answers, update: refusal(507, 'not-put-back') }
    await runFromList(page, update)
    await said('The folder “.linked” of the workspace could not be written, and not every file could be put back where it was. Nothing was removed: your copy is in that folder, whole, but it may lie under another name. docs/running.md says how to bring it back.')
    expect(await offered()).toEqual([false, false])

    // A copy that this server did not download is asked for whole, so a host that answers "not changed" is said as it answered.
    answers = { ...answers, check: refusal(502, 'host-said', { status: 304 }) }
    await runFromList(page, check)
    await said('The host answered 304 and sent no diagram. The copy you have stays as it is.')
    answers = { ...answers, check: refusal(507, 'cannot-keep') }
    await runFromList(page, check)
    await said('The server could not write into the folder of linked diagrams in this workspace, so nothing was kept or changed. The copy you have stays as it is.')

    await expect(page.locator(TAB)).toHaveCount(1)
    expect(sent).toEqual(['check', 'update', 'previous', 'check', 'update', 'previous', 'update', 'check', 'check'])
    expect(errors).toEqual([])
  } finally {
    await request.delete(`/api/diagrams/${home.id}`).catch(() => null)
  }
})

test('Escape says no to the question and keeps the shape selected: the key that asked asks again', async ({ page, request }) => {
  test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the diagram of this case is made in its workspace.')
  const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
  const home = await make(request, `Home ${tag}`, [{ op: 'addShape', concept: CONCEPT, label: 'Elsewhere' }])
  try {
    // No copy is kept, so each going inside asks. The case answers the route itself, and nothing is downloaded.
    const sent: string[] = []
    await page.route('**/api/linked', async (route) => {
      sent.push((route.request().postDataJSON() as { do: string }).do)
      await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: '…', code: 'no-copy' }) })
    })
    const errors = await openApp(page, `doc=${home.id}&mode=2d`)
    await expect.poll(() => onStage(page)).toBe(home.name)
    const id = await linkTheShape(page, 'https://first.example/team/payments.superglass.json')
    const selected = (): Promise<string[]> => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])

    await askByKey(page, id)
    await page.keyboard.press('Escape')
    await expect(question(page)).toHaveCount(0)
    expect(await selected()).toEqual([id])
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(question(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(question(page)).toHaveCount(0)
    expect(await selected()).toEqual([id])
    expect(sent).toEqual(['open', 'open'])
    expect(errors).toEqual([])
  } finally {
    await request.delete(`/api/diagrams/${home.id}`).catch(() => null)
  }
})

test('Forget removes the kept copy of the selected Diagram shape and what the browser kept of its address, and of nothing else; going inside asks again', async ({ page, request }, testInfo) => {
  test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the copies of this case are laid into its workspace.')
  const { workspace } = (await (await request.get('/api/health')).json()) as { workspace?: string }
  test.skip(workspace === undefined || !path.isAbsolute(workspace), 'The server does not say where its workspace lies.')
  const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
  const home = await make(request, `Home ${tag}`, [
    { op: 'addShape', concept: CONCEPT, label: 'First' },
    { op: 'addShape', concept: CONCEPT, label: 'Second' },
  ])
  const payments = await make(request, `Payments ${tag}`, [{ op: 'addShape', concept: 'service', label: 'Ledger' }])
  const first = { host: 'diagrams.example', address: `https://diagrams.example/team/first-${tag}.superglass.json` }
  const second = { host: 'other.example', address: `https://other.example/team/second-${tag}.superglass.json` }
  const copy = JSON.stringify(((await (await request.get(`/api/diagrams/${payments.id}`)).json()) as { document: unknown }).document)
  const fetched = new Date().toISOString()
  const { filesOf, lay, lies } = keptCopiesIn(workspace!, copy, fetched)
  lay(first)
  lay(second)
  const asLaid = lies(second)
  try {
    // The server itself answers for a kept copy and for a forget. Any other word that the page might send is
    // answered here, so that nothing of this case can have the server ask a host.
    const sent: string[] = []
    await page.route('**/api/linked', async (route) => {
      const asked = route.request().postDataJSON() as { do: string; address: string }
      sent.push(`${asked.do} ${asked.address}`)
      if (asked.do === 'open' || asked.do === 'forget') await route.continue()
      else await route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: '…', code: 'not-reached' }) })
    })
    const errors = await openApp(page, `doc=${home.id}&mode=2d`)
    await expect.poll(() => onStage(page)).toBe(home.name)
    // Both shapes link to their addresses, and the browser keeps a download and a yes to the checks of both, for the folder that the server names.
    const [firstShape, secondShape] = await page.evaluate(
      ([concept, one, two, ofFolder, at]) => {
        const { useDoc } = window.__app
        const shapes = (Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; concept?: string; label?: string }>).filter((node) => node.concept === concept)
        const ids = ['First', 'Second'].map((label) => shapes.find((shape) => shape.label === label)!.id)
        useDoc.getState().apply((draft: { nodes: Record<string, { linkedDiagram?: string }> }) => {
          draft.nodes[ids[0]].linkedDiagram = one
          draft.nodes[ids[1]].linkedDiagram = two
        })
        localStorage.setItem('superglass.linked.yes.v1', JSON.stringify({ [ofFolder]: { [one]: Date.parse(at), [two]: Date.parse(at) } }))
        localStorage.setItem('superglass.linked.checks.v1', JSON.stringify({ [ofFolder]: { [one]: Date.now(), [two]: Date.now() } }))
        return ids
      },
      [CONCEPT, first.address, second.address, workspace!, fetched],
    )
    const drawing = (): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
    const before = await drawing()
    const forgetTitle = await titleOf(page, 'diagram.forgetLinked')
    const asks = page.getByRole('dialog', { name: 'Forget the copy of this linked diagram?' })

    // The command asks first: the host and the whole address, and "Keep it" under the focus. Enter keeps.
    await select(page, firstShape)
    await runFromList(page, forgetTitle)
    await expect(asks).toBeVisible()
    await expect(asks.locator('[data-linked-host]')).toHaveText(first.host)
    await expect(asks.locator('[data-linked-address]')).toHaveText(first.address)
    await expect(asks.locator('[data-forget-no]')).toBeFocused()
    const picture = testInfo.outputPath('the-question-of-a-forget.png')
    await page.screenshot({ path: picture })
    await testInfo.attach('the question of a forget', { path: picture, contentType: 'image/png' })
    await page.keyboard.press('Enter')
    await expect(asks).toHaveCount(0)
    expect(sent).toEqual([])
    expect([lies(first).includes('gone'), lies(second)]).toEqual([false, asLaid])

    // The command again, and "Forget it" by the pointer once the question takes a press.
    await runFromList(page, forgetTitle)
    await expect(asks.locator('[data-takes-presses="true"]')).toBeVisible()
    await asks.locator('[data-forget-yes]').click()
    await expect(page.getByText(`Forgot the copy from ${first.host}. Going inside the shape asks before it downloads again.`).first()).toBeVisible()
    expect(sent).toEqual([`forget ${first.address}`])
    // On the disk nothing of the first address is left, and every file of the second lies as it lay.
    expect([lies(first), lies(second)]).toEqual([['gone', 'gone'], asLaid])
    // Under the two keys of the browser the first address is gone and the second stands.
    const kept = await page.evaluate((ofFolder) => ['superglass.linked.yes.v1', 'superglass.linked.checks.v1'].map((key) => Object.keys((JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, Record<string, number>>)[ofFolder] ?? {})), workspace!)
    expect(kept).toEqual([[second.address], [second.address]])
    expect(await drawing()).toBe(before)

    // Going inside the first shape asks before it downloads, as for an address that was never downloaded.
    await askByKey(page, firstShape)
    await page.keyboard.press('Escape')
    await expect(question(page)).toHaveCount(0)
    // Going inside the second opens its copy with no question.
    await select(page, secondShape)
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect.poll(() => onStage(page)).toBe(payments.name)
    await expect(question(page)).toHaveCount(0)
    expect(sent).toEqual([`forget ${first.address}`, `open ${first.address}`, `open ${second.address}`])
    expect(errors).toEqual([])
  } finally {
    for (const file of [...filesOf(first), ...filesOf(second)]) rmSync(file, { force: true })
    for (const each of [home, payments]) await request.delete(`/api/diagrams/${each.id}`).catch(() => null)
  }
})

test('The list of kept copies shows every copy that the workspace keeps; a copy whose address this browser knows is forgotten from there after the question, and one whose address it does not know says why not', async ({ page, request }, testInfo) => {
  test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: the copies of this case are laid into its workspace.')
  const { workspace } = (await (await request.get('/api/health')).json()) as { workspace?: string }
  test.skip(workspace === undefined || !path.isAbsolute(workspace), 'The server does not say where its workspace lies.')
  const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
  const home = await make(request, `Home ${tag}`, [{ op: 'addShape', concept: CONCEPT, label: 'First' }])
  const payments = await make(request, `Payments ${tag}`, [{ op: 'addShape', concept: 'service', label: 'Ledger' }])
  // Three copies, each with a host of this case alone: one that the Diagram shape links to, one that only the browser remembers a download of, and one that nothing in this browser names.
  const of = (what: string): { host: string; address: string } => ({ host: `${what}-${tag}.example`, address: `https://${what}-${tag}.example/team/${what}.superglass.json` })
  const [linked, remembered, unknown] = [of('linked'), of('remembered'), of('unknown')]
  const copy = JSON.stringify(((await (await request.get(`/api/diagrams/${payments.id}`)).json()) as { document: unknown }).document)
  const hoursAgo = (hours: number): string => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()
  const downloaded = [hoursAgo(1), hoursAgo(2), hoursAgo(3)]
  const { filesOf, lay, lies } = keptCopiesIn(workspace!, copy, downloaded[0])
  lay(linked, downloaded[0])
  lay(remembered, downloaded[1])
  lay(unknown, downloaded[2])
  const asLaid = [lies(linked), lies(unknown)]
  try {
    // The server itself answers for the list, a kept copy and a forget. Any other word that the page might send
    // is answered here, so that nothing of this case can have the server ask a host.
    const sent: string[] = []
    await page.route('**/api/linked', async (route) => {
      const asked = route.request().postDataJSON() as { do: string; address?: string }
      sent.push(asked.address === undefined ? asked.do : `${asked.do} ${asked.address}`)
      if (['open', 'forget', 'list'].includes(asked.do)) await route.continue()
      else await route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: '…', code: 'not-reached' }) })
    })
    const errors = await openApp(page, `doc=${home.id}&mode=2d`)
    await expect.poll(() => onStage(page)).toBe(home.name)
    await page.evaluate(
      ([concept, one, two, ofFolder, at]) => {
        const { useDoc } = window.__app
        const shape = (Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; concept?: string }>).find((node) => node.concept === concept)!
        useDoc.getState().apply((draft: { nodes: Record<string, { linkedDiagram?: string }> }) => {
          draft.nodes[shape.id].linkedDiagram = one
        })
        // As the app writes it once a person said yes to a download, for the folder that the server names.
        localStorage.setItem('superglass.linked.yes.v1', JSON.stringify({ [ofFolder]: { [two]: Date.parse(at) } }))
      },
      [CONCEPT, linked.address, remembered.address, workspace!, downloaded[1]],
    )
    const drawing = (): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
    const before = await drawing()
    const list = page.getByRole('dialog').filter({ has: page.locator('[data-kept-list]') })
    // The rows of this case: another case may have laid copies of its own into the same workspace.
    const rows = list.locator('[data-kept-row]').filter({ hasText: tag })
    const asks = page.getByRole('dialog', { name: 'Forget the copy of this linked diagram?' })

    // The command opens the window: three rows, the newest download first; the first two with their whole addresses.
    await runFromList(page, await titleOf(page, 'diagram.keptLinked'))
    await expect(rows).toHaveCount(3)
    await expect(rows.locator('[data-linked-host]')).toHaveText([linked.host, remembered.host, unknown.host])
    await expect(rows.locator('[data-linked-address]')).toHaveText([linked.address, remembered.address])
    await expect(rows.nth(1).locator('[data-kept-detail]')).toContainText('Your download of')
    // The third says that its address is not known here and how to forget it; its "Forget" is greyed and does nothing.
    await expect(rows.nth(2).locator('[data-kept-unknown]')).toContainText(await titleOf(page, 'diagram.forgetLinked'))
    await expect(rows.nth(2).locator('[data-kept-forget]')).toHaveAttribute('aria-disabled', 'true')
    // A press on it all the same: the runner takes a greyed button for one that it must wait for.
    await rows.nth(2).locator('[data-kept-forget]').click({ force: true })
    await expect(asks).toHaveCount(0)
    expect(sent).toEqual(['list'])
    const picture = testInfo.outputPath('the-list-of-kept-copies.png')
    await page.screenshot({ path: picture })
    await testInfo.attach('the list of kept copies', { path: picture, contentType: 'image/png' })

    // "Forget" on the second row asks first, over the list, about that row's address: "Keep it" has the focus, and Enter keeps.
    await rows.nth(1).locator('[data-kept-forget]').click()
    await expect(asks.locator('[data-linked-host]')).toHaveText(remembered.host)
    await expect(asks.locator('[data-linked-address]')).toHaveText(remembered.address)
    await expect(asks.locator('[data-forget-no]')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(asks).toHaveCount(0)
    await expect(rows).toHaveCount(3)
    expect(sent).toEqual(['list'])

    // Again, and "Forget it" once the question takes a press: the app says so, and the list is read again without that row.
    await rows.nth(1).locator('[data-kept-forget]').click()
    await expect(asks.locator('[data-takes-presses="true"]')).toBeVisible()
    await asks.locator('[data-forget-yes]').click()
    await expect(page.getByText(`Forgot the copy from ${remembered.host}. Going inside the shape asks before it downloads again.`).first()).toBeVisible()
    await expect(rows).toHaveCount(2)
    await expect(rows.locator('[data-linked-host]')).toHaveText([linked.host, unknown.host])
    expect(sent).toEqual(['list', `forget ${remembered.address}`, 'list'])
    // On the disk the files of that address are gone and the files of the other two lie as they lay; the browser no longer remembers its download.
    expect([lies(remembered), lies(linked), lies(unknown)]).toEqual([['gone', 'gone'], ...asLaid])
    expect(await page.evaluate((ofFolder) => Object.keys((JSON.parse(localStorage.getItem('superglass.linked.yes.v1') ?? '{}') as Record<string, Record<string, number>>)[ofFolder] ?? {}), workspace!)).toEqual([])

    // Esc closes the window, and the drawing is as it was.
    await page.keyboard.press('Escape')
    await expect(list).toHaveCount(0)
    expect(await drawing()).toBe(before)
    expect(errors).toEqual([])
  } finally {
    for (const file of [linked, remembered, unknown].flatMap(filesOf)) rmSync(file, { force: true })
    for (const each of [home, payments]) await request.delete(`/api/diagrams/${each.id}`).catch(() => null)
  }
})
