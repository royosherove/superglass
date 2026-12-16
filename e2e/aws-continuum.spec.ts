import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, settled, stageCentre } from './helpers.ts'

/**
 * The six parts of AWS Continuum are services of AWS like any other: each is taken in hand by its name typed after “/”, one lands as a shape of its own
 * under AWS's icon, and AWS services lists the six together. One of them is the service that AWS named otherwise before: the name it had still finds it,
 * in the list and in AWS services, and the row and the tile show its name of today.
 */

const SHELLS = [
  ['the simple UI', 'lean'],
  ['the classic UI', 'full'],
] as const

/** The six in the order AWS services lists them. */
const PARTS = ['aws-continuum-code-vulnerabilities', 'aws-security-agent', 'aws-continuum-software-supply-chain', 'aws-continuum-agents', 'aws-continuum-threats', 'aws-continuum-web-app']
const THREATS = 'aws-continuum-threats'
/** The service that AWS renamed, and the name it had. */
const RENAMED = 'aws-security-agent'
const NAME_BEFORE = 'AWS Security Agent'
/** AWS's red of Security & Identity: the square of its icons. */
const RED = '#dd344c'

/** The name of each part today, as the row that adds it is titled: read from the app, which writes it once. */
const namesToday = (page: Page): Promise<Record<string, string>> =>
  page.evaluate((parts) => Object.fromEntries(parts.map((part) => [part, window.__app.allCommands().find((command: { id: string }) => command.id === `insert.concept.${part}`)?.title ?? ''])), PARTS)

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const lit = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
const tiles = (page: Page) => page.locator('.rail-library--aws [data-pick]')
const picks = (page: Page): Promise<Array<string | null>> => tiles(page).evaluateAll((all) => all.map((tile) => tile.getAttribute('data-pick')))

/** A shape of the drawing with what its picture is. */
const laid = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const { useDoc, art } = window.__app
    const node = useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, official: art.isOfficialArt(node.art), square: (node.art ? art.packArtwork(node.art)?.bodyFill : null) ?? null }
  }, id)

/** Whether the page is in the simple UI, where the list's Return puts a shape on the drawing. */
const simple = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector('.app--lean') !== null)

/**
 * Takes a shape by what is typed after “/”. In the classic UI it waits in the hand (with a shape selected AI factory
 * would lay it at once, joined to it). In the simple UI the same Return puts it on the drawing as a shape of its own,
 * its name open.
 */
async function takeByTyping(page: Page, typed: string, title: string, concept: string): Promise<void> {
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  const before = await nodeCount(page)
  await page.keyboard.press('/')
  await page.keyboard.type(typed)
  await expect(lit(page), typed).toContainText(title)
  await page.keyboard.press('Enter')
  if (!(await simple(page))) {
    await expect.poll(() => inHand(page), typed).toBe(concept)
    return
  }
  await expect.poll(() => nodeCount(page), typed).toBe(before + 1)
  await expect(page.locator('[data-testid="label-editor"] textarea'), typed).toBeFocused()
  const [id] = await lastNodeIds(page, 1)
  expect(await page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId].concept, id), typed).toBe(concept)
}

/** In the simple UI the shape that the list has just put on the drawing is taken back by one Undo, so that the drawing holds what it held and no name on it leads the list. */
async function takenBack(page: Page): Promise<void> {
  if (!(await simple(page))) return
  const before = await nodeCount(page)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => nodeCount(page)).toBe(before - 1)
}

/** Clicks the shape in hand onto the stage and answers the id of what landed. */
async function layAt(page: Page, dx: number, dy: number): Promise<string> {
  // In the simple UI the list's Return has put the shape on the drawing already: nothing is in the hand to click down.
  if (!(await simple(page))) {
    const before = await nodeCount(page)
    const centre = await stageCentre(page)
    await page.mouse.click(centre.x + dx, centre.y + dy)
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
  }
  const [id] = await lastNodeIds(page, 1)
  // The new shape's name is being edited: leave it as it is.
  await page.keyboard.press('Escape')
  return id
}

for (const [name, shell] of SHELLS) {
  test(`each part of AWS Continuum ${shell === 'lean' ? 'is put on the drawing' : 'is taken in hand'} by its name typed after the slash, and one lands as its own shape with the icon of AWS; the name that one of them had still leads to it; AWS services lists the six together (${name})`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
    const names = await namesToday(page)
    const nameOf = (id: string): string => names[id]
    expect(Object.values(names).filter((name) => name === '')).toEqual([])

    for (const id of PARTS.filter((part) => part !== THREATS)) {
      await takeByTyping(page, nameOf(id).toLowerCase(), nameOf(id), id)
      // Escape lets the shape go again.
      await page.keyboard.press('Escape')
      await expect.poll(() => inHand(page), id).toBeNull()
      await takenBack(page)
    }
    // The name the service had, typed whole: the row says its name of today and Enter takes the same shape in hand.
    await takeByTyping(page, NAME_BEFORE.toLowerCase(), nameOf(RENAMED), RENAMED)
    await page.keyboard.press('Escape')
    await expect.poll(() => inHand(page)).toBeNull()
    await takenBack(page)

    await takeByTyping(page, nameOf(THREATS).toLowerCase(), nameOf(THREATS), THREATS)
    const id = await layAt(page, 260, 220)
    await expect.poll(() => laid(page, id)).toEqual({ concept: THREATS, label: nameOf(THREATS), kind: 'art', official: true, square: RED })

    // AWS services: the old name's two words light the tile, and “continuum” lists the six together, in their order.
    await page.keyboard.press('Alt+a')
    const field = page.getByRole('combobox', { name: 'Search AWS services' })
    await expect(field).toBeFocused()
    await field.fill(NAME_BEFORE.replace(/^AWS /, '').toLowerCase())
    await expect(page.locator('.rail-library--aws [data-pick][data-active]')).toHaveAttribute('data-pick', RENAMED)
    await field.fill('continuum')
    await expect(async () => {
      const first = await picks(page)
      await settled(page)
      expect(await picks(page)).toEqual(first)
      expect(first).toEqual(PARTS)
    }).toPass()
    expect(errors).toEqual([])
  })
}
