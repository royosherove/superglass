import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A shape stands for a thing in an AWS account (docs/live-aws.md): events of the account are mapped onto the
 * drawing, so that a person sees where each is routed to. With no account at all, at 1280 x 720, with real
 * keys and a real pointer: the sign every bound shape wears, the row "Stands for" of the Design tab, and the
 * recorded request played on the example drawing, before and after a binding is changed.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=agentcore-on-aws&view=build'
const RECORDED = fileURLToPath(new URL('../docs/live-aws/recorded-request.json', import.meta.url))
const ARN = 'arn:aws:bedrock-agentcore:eu-west-1:111122223333:runtime/support_agent-AbC123'
const ACCOUNT = '111122223333'
const CLASH = '2 shapes stand for it, so what AWS says of it goes to none of them.'

interface Sign {
  id: string
  label: string
  x: number
  y: number
}

/** The signs on the page, each with the text of its shape and its middle. */
const signs = (page: Page): Promise<Sign[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-bound-sign]')].map((el) => {
      const box = el.getBoundingClientRect()
      const id = el.getAttribute('data-bound-sign') as string
      const node = window.__app.useDoc.getState().doc.nodes[id] as { label: string }
      return { id, label: node.label, x: box.x + box.width / 2, y: box.y + box.height / 2 }
    }),
  )

/** The signs once they stand still: a new shape and the view that makes room for it take a moment to come to rest. */
async function signsAtRest(page: Page): Promise<Sign[]> {
  let before = ''
  await expect
    .poll(async () => {
      const now = JSON.stringify(await signs(page))
      const still = now === before
      before = now
      return still
    })
    .toBe(true)
  return signs(page)
}

const signOf = async (page: Page, label: string): Promise<Sign> => {
  const sign = (await signs(page)).find((one) => one.label === label)
  expect(sign, `the sign of ${label}`).toBeDefined()
  return sign as Sign
}

/** Points at a sign, coming from somewhere else: a pointer that already rests on it tells the page nothing new. */
async function pointAt(page: Page, sign: Sign): Promise<void> {
  await page.mouse.move(2, 2)
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await page.mouse.move(sign.x, sign.y, { steps: 3 })
}

/** What a shape's fact "Stands for" holds, by the shape's text. */
const standsFor = (page: Page, label: string): Promise<string | undefined> =>
  page.evaluate((text) => {
    const nodes = Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ label: string; factory?: { facts?: Record<string, string> } }>
    return nodes.find((node) => node.label === text)?.factory?.facts?.['Stands for']
  }, label)

const row = (page: Page) => page.locator('.aws-stands-for')
const field = (page: Page) => row(page).locator('input')

/** Lets the selection go: the sign of a selected shape lets the pointer through to the shape's handles, and says nothing. */
const letGo = (page: Page): Promise<void> => page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] }))

/** Goes to the row of a shape by a press on its sign: the keyboard is then in the row. */
async function toRow(page: Page, label: string): Promise<void> {
  await viewAtRest(page)
  const sign = await signOf(page, label)
  await page.mouse.click(sign.x, sign.y)
  await expect(field(page)).toBeFocused()
}

/** Types over what the row holds, as a person does: all of it selected, then the text. */
async function typeInRow(page: Page, text: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.insertText(text)
}

type TraceFile = string | { name: string; mimeType: string; buffer: Buffer }

/** A made-up trace as a file that stands on no disk: one agent call for each named shape, the first as the caller of the others. */
function madeUpTrace(...shapes: string[]): TraceFile {
  const start = 1795269720000000000n
  const id = (value: number, width: number): string => value.toString(16).padStart(width, '0')
  const spans = shapes.map((name, at) => ({
    traceId: id(0xa3c3d, 32),
    spanId: id(at + 1, 16),
    parentSpanId: at === 0 ? '' : id(1, 16),
    name: `invoke_agent ${name}`,
    kind: 1,
    startTimeUnixNano: String(start + BigInt(at * 10) * 1000000n),
    endTimeUnixNano: String(start + BigInt(900 - at * 10) * 1000000n),
    attributes: [
      { key: 'gen_ai.operation.name', value: { stringValue: 'invoke_agent' } },
      { key: 'gen_ai.agent.name', value: { stringValue: name } },
    ],
    status: {},
  }))
  const file = { resourceSpans: [{ resource: { attributes: [{ key: 'service.name', value: { stringValue: 'made-up' } }] }, scopeSpans: [{ scope: { name: 'made.up' }, spans }] }] }
  return { name: 'made-up.otlp.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) }
}

/** "Open a recorded run…" with a file, the one of the checkout unless another is given, through the browser's own file chooser. */
async function openRecorded(page: Page, file: TraceFile = RECORDED): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  await page.evaluate(() => {
    // The plain file input is what a test can answer: the picker of the operating system is not.
    ;(window as { showOpenFilePicker?: unknown }).showOpenFilePicker = undefined
    void window.__app.runCommand('run.open')
  })
  await (await chooser).setFiles(file)
  await expect(page.getByTestId('traces-placed')).toBeVisible()
}

/** The rows of Observe's list, as a person reads them. */
const rows = (page: Page): Promise<string[]> => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-row]')].map((el) => el.innerText.replace(/\s+/g, ' ').trim()))

/** Opens a piece of work by a double click on its row, reads the rows under it, and goes back to all work. */
async function rowsOfPiece(page: Page, name: RegExp): Promise<string[]> {
  await page.locator('[data-row]', { hasText: name }).first().dblclick()
  await expect(page.locator('[data-row]', { hasText: 'Agent runtime' })).toBeVisible()
  const under = (await rows(page)).slice(1)
  await page.locator('[data-observe-top] button', { hasText: 'All work' }).click()
  return under
}

for (const mode of ['2d', '3d'] as const) {
  test(`every shape that stands for something wears the sign, and the sign says what (${mode})`, async ({ page }) => {
    const errors = await openApp(page, `${EXAMPLE}&mode=${mode}`)
    await expect.poll(async () => (await signs(page)).map((sign) => sign.label).sort()).toEqual(['Agent runtime', 'Client', 'Orders API', 'Orders tool', 'Tools gateway'])
    for (const sign of await signs(page)) {
      expect(sign.x, sign.label).toBeGreaterThan(0)
      expect(sign.x, sign.label).toBeLessThan(1280)
      expect(sign.y, sign.label).toBeGreaterThan(0)
      expect(sign.y, sign.label).toBeLessThan(720)
    }
    const sign = await signOf(page, 'Agent runtime')
    await pointAt(page, sign)
    await expect(page.getByRole('tooltip')).toContainText('AgentRuntime of the stack superglass-demo-agent')
    await expect(page.getByRole('tooltip')).toContainText('Press to change what it stands for.')
    expect(errors).toEqual([])
  })
}

test('Basic shows the sign too, and a press on it selects the shape', async ({ page }) => {
  await openApp(page, 'sample=agentcore-on-aws&app=basic&mode=2d')
  const sign = await signOf(page, 'Tools gateway')
  await pointAt(page, sign)
  await expect(page.getByRole('tooltip')).toContainText('ToolsGateway of the stack superglass-demo-agent')
  await page.mouse.click(sign.x, sign.y)
  expect(await page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([sign.id])
  await expect(row(page)).toHaveCount(0)
})

test('the row takes a pasted ARN, says what it read, never shows the account, and refuses what is no form', async ({ page }) => {
  await openApp(page, `${EXAMPLE}&mode=2d`)
  await toRow(page, 'Agent runtime')
  await expect(field(page)).toHaveValue('stack:superglass-demo-agent/AgentRuntime')
  await expect(row(page)).toContainText('Enter keeps it. Escape gives it back. Backspace in the empty field takes it off.')

  await typeInRow(page, ARN)
  await page.keyboard.press('Enter')
  expect(await standsFor(page, 'Agent runtime')).toBe(ARN)
  await expect(field(page)).toHaveValue('arn:aws:bedrock-agentcore:eu-west-1:…3333:runtime/support_agent-AbC123')
  await expect(row(page)).toContainText('AgentCore Runtime support_agent-AbC123, account …3333, eu-west-1')
  // The account's twelve digits are in the document and nowhere on the page: no text, no field, no hover.
  await letGo(page)
  const sign = await signOf(page, 'Agent runtime')
  await pointAt(page, sign)
  await expect(page.getByRole('tooltip')).toContainText('account …3333')
  expect(await page.evaluate((digits) => document.body.innerText.includes(digits) || [...document.querySelectorAll('input, textarea')].some((el) => (el as HTMLInputElement).value.includes(digits)), ACCOUNT)).toBe(false)

  await toRow(page, 'Agent runtime')
  await typeInRow(page, 'the orders API')
  await page.keyboard.press('Enter')
  await expect(row(page).getByRole('alert')).toHaveText('This is not an ARN or one of: stack:, tag:, service:, host:, logs:, tool:, client')
  expect(await standsFor(page, 'Agent runtime')).toBe(ARN)
  // Escape gives the fact back and the keyboard to the stage.
  await page.keyboard.press('Escape')
  await expect(field(page)).toHaveValue('arn:aws:bedrock-agentcore:eu-west-1:…3333:runtime/support_agent-AbC123')
  await expect(field(page)).not.toBeFocused()

  // Backspace in the emptied field takes the binding off, and the sign with it; Mod+Z brings both back.
  await field(page).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await expect.poll(() => standsFor(page, 'Agent runtime')).toBeUndefined()
  await expect.poll(async () => (await signs(page)).length).toBe(4)
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+Z')
  await expect.poll(() => standsFor(page, 'Agent runtime')).toBe(ARN)
  await expect.poll(async () => (await signs(page)).length).toBe(5)
})

test('a bound shape is resized from its south-east handle as a shape with no sign is: the sign stands beside the corner', async ({ page }) => {
  await openApp(page, `${EXAMPLE}&mode=2d`)
  const sign = await signOf(page, 'Orders API')
  const box = (await page.locator(`[data-bound-sign="${sign.id}"]`).boundingBox())!
  // The corner is the handle's middle: half the handle and the room between them left of the sign.
  const corner = { x: box.x - 7, y: sign.y }
  await page.mouse.click(corner.x - 30, corner.y - 30)
  expect(await page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([sign.id])
  const width = () => page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].size.width, sign.id)
  const before = await width()
  await page.mouse.move(corner.x, corner.y, { steps: 3 })
  await page.mouse.down()
  await page.mouse.move(corner.x + 40, corner.y + 40, { steps: 8 })
  await page.mouse.up()
  expect(await width()).toBeGreaterThan(before)
})

test('the list of commands finds the way to the row by the words "stands for", for a shape that is not bound yet', async ({ page }) => {
  await openApp(page, `${EXAMPLE}&mode=2d`)
  const sign = await signOf(page, 'Orders tool')
  await toRow(page, 'Orders tool')
  await typeInRow(page, '')
  await page.keyboard.press('Enter')
  expect(await standsFor(page, 'Orders tool')).toBeUndefined()
  // From the stage, with the shape selected and nothing of the row in hand.
  await page.mouse.click(sign.x - 40, sign.y - 40)
  await expect(field(page)).not.toBeFocused()
  await page.keyboard.press('ControlOrMeta+K')
  await page.locator('.palette__field').waitFor()
  await page.keyboard.type('stands for')
  await page.locator('.palette__row', { hasText: 'Say what this shape stands for in AWS…' }).click()
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('')
  expect(await page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([sign.id])
})

test('a duplicate of a bound shape keeps the fact, and both shapes then say that neither gets anything', async ({ page }) => {
  await openApp(page, `${EXAMPLE}&mode=2d`)
  await toRow(page, 'Orders tool')
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+D')
  await expect.poll(async () => (await signs(page)).filter((sign) => sign.label === 'Orders tool').length).toBe(2)
  await letGo(page)
  for (const twin of (await signsAtRest(page)).filter((sign) => sign.label === 'Orders tool')) {
    await pointAt(page, twin)
    await expect(page.getByRole('tooltip')).toContainText(CLASH)
  }
})

test('the recorded request plays on the drawing with no account: the failure is said in the trace’s own words, and a changed binding moves the calls', async ({ page }) => {
  const errors = await openApp(page, `${EXAMPLE}&mode=2d`)
  await openRecorded(page)
  // No table of names asked; what the bindings added is said with the count.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByTestId('traces-placed')).toHaveText('11 of 11 spans are placed on 5 shapes. 2 added by Superglass, not read from the file.')
  // Two pieces of work, the failed one first, each named by the request's own span and not by the call that was added.
  const list = await rows(page)
  expect(list).toHaveLength(2)
  expect(list[0]).toMatch(/^AgentCore\.Runtime\.Invoke \S+ failed, Client 1\.4 s$/)
  expect(list[1]).toMatch(/^AgentCore\.Runtime\.Invoke \S+ done, Client 3\.1 s$/)
  // "Worth a look" says the failure once, whole, where it began.
  const failures = page.getByTestId('observe-findings').locator('[data-code="failureSaid"]')
  await expect(failures).toHaveCount(1)
  await expect(failures.locator('.observe-panel__finding-say')).toContainText('Orders tool failed at 21.2 s: the tool refused order 0')
  await expect(failures.locator('.is-cut')).toHaveCount(0)

  expect(await rowsOfPiece(page, /done, Client/)).toEqual(['Client done 3.1 s', 'Agent runtime done 3.1 s', 'Orders API done 0.4 s', 'Tools gateway done 2 s', 'Orders tool done 0.8 s'])
  expect(await rowsOfPiece(page, /failed, Client/)).toEqual(['Client failed 1.4 s', 'Agent runtime failed 1.4 s', 'Orders API done 0.2 s', 'Tools gateway done 0.8 s', 'Orders tool failed 0.6 s'])
  // The failed call, picked: its card says what the trace said.
  await page.locator('[data-row]', { hasText: /failed, Client/ }).first().dblclick()
  await page.locator('[data-row]', { hasText: 'Orders tool' }).click()
  await expect(page.getByText('The trace says')).toBeVisible()
  await expect(page.getByText('the tool refused order 0', { exact: true })).toBeVisible()

  // Orders tool stands for the other tool, said in the row by keys: the file again, and the calls have moved.
  await page.keyboard.press('Shift+Digit1')
  await toRow(page, 'Orders tool')
  await typeInRow(page, 'tool:refunds')
  await page.keyboard.press('Enter')
  await expect(row(page)).toContainText("A gateway's tools whose names begin with refunds")
  await page.keyboard.press('Escape')
  await openRecorded(page)
  // The first request's call of `refunds` travels the connector now; the tool that failed is no longer drawn, and its gateway says so.
  expect(await rowsOfPiece(page, /done, Client/)).toEqual(['Client done 3.1 s', 'Agent runtime done 3.1 s', 'Orders API done 0.4 s', 'Tools gateway done 2 s', 'Orders tool done 0.6 s'])
  expect(await rowsOfPiece(page, /failed, Client/)).toEqual(['Client failed 1.4 s', 'Agent runtime failed 1.4 s', 'Orders API done 0.2 s', 'Tools gateway failed 0.8 s'])

  // Mod+Z in Build gives the first binding back.
  await page.keyboard.press('Shift+Digit1')
  await page.keyboard.press('ControlOrMeta+Z')
  await expect.poll(() => standsFor(page, 'Orders tool')).toBe('tool:orders')
  expect(errors).toEqual([])
})

test('while a phase is in hand that has none of the shapes of the recorded request, the Observe panel says so and names the phase to press', async ({ page }) => {
  const errors = await openApp(page, `${EXAMPLE}&mode=2d`)
  // Two phases, and every shape of the drawing comes in with the second.
  await page.evaluate(() => {
    const { useDoc } = window.__app
    const doc = structuredClone(useDoc.getState().doc) as unknown as { phases: Array<{ id: string; name: string }>; nodes: Record<string, { phase?: string }> }
    doc.phases = [
      { id: 'p_first', name: 'First' },
      { id: 'p_second', name: 'Second' },
    ]
    for (const shape of Object.values(doc.nodes)) shape.phase = 'p_second'
    useDoc.getState().setDocument(doc as never)
  })
  await openRecorded(page)
  const placed = '11 of 11 spans are placed on 5 shapes. 2 added by Superglass, not read from the file.'
  await expect(page.getByTestId('traces-placed')).toHaveText(placed)
  await expect(page.getByTestId('traces-phase')).toHaveCount(0)
  const phase = (name: string) => page.getByTestId('phase-bar').getByRole('radio', { name, exact: true })
  await phase('First').click()
  await expect(page.getByTestId('traces-phase')).toHaveText('None of its shapes is there yet in “First”: press “Second” to see the run.')
  await phase('Second').click()
  await expect(page.getByTestId('traces-phase')).toHaveCount(0)
  await expect(page.getByTestId('traces-placed')).toHaveText(placed)
  // The recorded request is still the run on the stage.
  await expect(page.getByTestId('traces-block')).toHaveAttribute('data-state', 'stage')
  expect(errors).toEqual([])
})

test('on the example in three phases a press of a phase keeps a shown recorded run on the stage, and the card and “Worth a look” say which shape is not there yet', async ({ page }) => {
  const errors = await openApp(page, 'sample=ticket-in-three-phases&view=observe&mode=2d')
  await openRecorded(page, madeUpTrace('Reviewer agent', 'Build'))
  const phase = (name: string) => page.getByTestId('phase-bar').getByRole('radio', { name, exact: true })
  const recordedOnStage = (): Promise<boolean> =>
    page.evaluate(() => {
      const { run, handed } = window.__app.factory.useRun.getState()
      return handed === true && run?.source === 'recorded'
    })
  const worth = page.getByTestId('observe-panel').getByText('took longest')
  await phase('Today').click()
  await expect(page.getByTestId('traces-phase')).toHaveText('1 of its 2 shapes is not there yet in “Today”: press “Pilot” to see the whole run.')
  await expect(page.getByTestId('observe-card-where')).toHaveText('Done at Reviewer agent (not there yet in “Today”)')
  await expect(worth).toContainText('Reviewer agent (not there yet in “Today”) took longest')
  await expect(page.getByTestId('observe-panel')).not.toContainText('no longer in the drawing')
  // The phase that the sentence names: the recorded run stays the run on the stage, whichever story fits the phase.
  await phase('Pilot').click()
  await expect(page.getByTestId('traces-phase')).toHaveCount(0)
  await expect(page.getByTestId('traces-block')).toHaveAttribute('data-state', 'stage')
  await expect(page.getByTestId('traces-show')).toHaveCount(0)
  expect(await recordedOnStage()).toBe(true)
  await expect(page.getByTestId('observe-card-where')).toHaveText('Done at Reviewer agent')
  await expect(worth).toContainText('Reviewer agent took longest')
  expect(errors).toEqual([])
})
