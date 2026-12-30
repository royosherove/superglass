import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { STAND_WORDS } from '../src/commands/defs/standPictureWords.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/** An SVG file let go on the page stands up as a solid body by the menu of its shape, and lies flat again. */

const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120"><path d="M20 110V50L100 10L180 50V110Z" fill="#e2572b"/><circle cx="100" cy="70" r="26" fill="#fff4e0"/></svg>'

const sign = (page: Page) =>
  page.evaluate(() => {
    const { nodes } = window.__app.useDoc.getState().doc
    const node = Object.values(nodes).find((one: any) => one.kind === 'art') as any
    return node && { id: node.id as string, parts: (node.parts?.parts.length ?? 0) as number, picture: node.artSvg !== undefined, width: node.size.width as number }
  })

async function letGo(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.evaluate(
    async ({ text, at }) => {
      const carried = new DataTransfer()
      carried.items.add(new File([text], 'corner-bakery.svg', { type: 'image/svg+xml' }))
      const under = document.elementFromPoint(at.x, at.y)!
      for (const type of ['dragenter', 'dragover', 'drop']) under.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, dataTransfer: carried }))
    },
    { text: LOGO, at },
  )
}

async function chooseInMenu(page: Page, id: string, title: string): Promise<void> {
  await viewAtRest(page)
  const at = await shapeOnPage(page, id)
  await page.mouse.click(at.x, at.y, { button: 'right' })
  await page.getByRole('menuitem', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: title, exact: true }).click()
}

test('a dropped logo stands up by the menu of its shape and lies flat again', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await viewAtRest(page)
  await letGo(page, { x: 420, y: 640 })
  await expect.poll(() => sign(page)).toMatchObject({ parts: 0, picture: true })
  const { id } = (await sign(page))!

  await chooseInMenu(page, id, STAND_WORDS.up.title)
  await expect.poll(() => sign(page)).toMatchObject({ parts: 2, picture: false })
  const { width } = (await sign(page))!

  await chooseInMenu(page, id, STAND_WORDS.flat.title)
  await expect.poll(() => sign(page)).toMatchObject({ parts: 0, picture: true, width })

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => sign(page)).toMatchObject({ parts: 2, picture: false })
  expect(errors).toEqual([])
})
