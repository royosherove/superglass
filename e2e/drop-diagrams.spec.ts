import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { letGo, SAID, said, tabs } from './fileKit.ts'
import type { Carried } from './fileKit.ts'
import { nodeCount, openApp, stageCentre, viewAtRest } from './helpers.ts'

/*
 * SEVERAL DIAGRAM FILES LET GO ON THE DRAWING: each opens in a tab of its own, in the order in which they came, and
 * one message says what was opened and what was not. The files are held and let go as a browser tells a page of
 * them (a DataTransfer with a File each); a real drag from a folder cannot be made here.
 */

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const SETTINGS = { background: '#0f2440', layerSpacing: 240, showLayerPlanes: true, showGrid: true, showShadows: false, gridSize: 20, snapToGrid: true, labelMode: 'flat', shapeTheme: 'tiles', sim: { speed: 1, maxPackets: 400, seed: 1, showCounters: false } }

const STYLE = { fill: '#c9d98a', stroke: 'auto', strokeWidth: 2, textColor: 'auto', fontSize: 15, bold: true, italic: false, opacity: 1 }
/** A saved diagram of this name with one shape in it. */
function saved(name: string): Carried {
  const word = name.toLowerCase()
  const gate = { id: `n_${word}`, kind: 'box', label: `${name} gate`, layerId: 'l_yard', position: { x: 0, z: 0 }, size: { width: 160, depth: 80, height: 40 }, lift: 0, rotation: 0, style: STYLE }
  const doc = { format: 'superglass', version: 1, id: `d_${word}`, name, layers: [{ id: 'l_yard', name: 'Yard', visible: true, locked: false, color: '#7fae5a' }], groundLayerId: 'l_yard', settings: SETTINGS, views: [], nodes: { [gate.id]: gate }, edges: {} }
  return { name: `${word}.superglass.json`, text: JSON.stringify(doc), type: 'application/json' }
}
const cutShort = (file: Carried): Carried => ({ ...file, text: file.text?.slice(0, -60) })

/** Holds the files over the middle of the stage. */
const hold = async (page: Page, files: Carried[]): Promise<void> =>
  page.evaluate(
    ({ files, at }) => {
      const carried = new DataTransfer()
      for (const file of files) carried.items.add(new File([file.text ?? ''], file.name, { type: file.type ?? '' }))
      for (const type of ['dragenter', 'dragover']) {
        document.elementFromPoint(at.x, at.y)!.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, dataTransfer: carried }))
      }
    },
    { files, at: await stageCentre(page) },
  )

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { full: 'app=basic&sample=tiny&mode=2d', lean: 'shell=lean&app=factory&view=build&sample=tiny&mode=2d' } as const

for (const shell of ['full', 'lean'] as const) {
  test(`three diagrams that are let go open in three tabs in the ${shell === 'full' ? 'full' : 'simple'} interface, the last in front, and one message says so`, async ({ page }) => {
    await openApp(page, INTERFACES[shell])
    await viewAtRest(page)
    const files = [saved('Port'), saved('Quay'), saved('Lock')]
    await hold(page, files)
    await expect(page.locator('[data-testid="drop-hint"]')).toContainText('Drop to open diagrams')
    await page.screenshot({ path: test.info().outputPath('held.png') })
    const [first] = await tabs(page)
    await letGo(page, files)
    await expect.poll(() => tabs(page)).toEqual([first.replace('*', ''), 'Port', 'Quay', 'Lock*'])
    await expect(said(page, shell, 'Opened 3 diagrams, each in a tab of its own.')).toBeVisible()
    await expect.poll(() => nodeCount(page)).toBe(1)
    if (shell === 'full') await expect(page.locator(SAID.full)).toHaveCount(1)
    await page.screenshot({ path: test.info().outputPath('opened.png') })
  })
}

test('a file that is cut short and a picture among them are said by name in the one message, and the diagram after them opens', async ({ page }) => {
  await openApp(page, INTERFACES.full)
  await viewAtRest(page)
  const [first] = await tabs(page)
  await letGo(page, [saved('Port'), cutShort(saved('Quay')), { name: 'photo.png', picture: PNG }, saved('Lock')])
  await expect.poll(() => tabs(page)).toEqual([first.replace('*', ''), 'Port', 'Lock*'])
  const message = said(page, 'full', 'Opened 2 diagrams')
  await expect(message).toContainText('“quay.superglass.json” is a Superglass diagram, but the file is damaged')
  await expect(message).not.toContainText('repaired')
  await expect(message).toContainText('“photo.png” was left out')
  await expect(page.locator(SAID.full)).toHaveCount(1)
  await page.screenshot({ path: test.info().outputPath('some.png') })
})
