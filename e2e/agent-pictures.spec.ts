import { crc32, deflateSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { PICTURE_BYTES } from '../src/api/chatPictures.mjs'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import type { TextStep } from '../src/ui/settings/textSizeChoice.ts'
import { BOX, ONE_MORE_NOT_ADDED, SAID, SAY_WHAT_TO_DO, WAITING, open, paste, send } from './agent/pictures.ts'
import { nodeCount, openApp, sideTab, viewAtRest } from './helpers.ts'
import { tellPlatform } from './keys.ts'
import { madeMicrophone, noRealRecogniser, press, standInServer, turnOn } from './voice/standIn.ts'
import type { StandIn, StandInMore } from './voice/standIn.ts'

/*
 * A picture pasted into the agent's chat goes with the next message: a person pastes an image from the
 * clipboard and asks the agent to build the architecture it shows into the open diagram. Tried with a real
 * pointer and real keys. The browser tests run on the development server and start no Superglass server: its answers
 * are stood in for by e2e/voice/standIn.ts, with ONE agent that answers every message in one sentence and looks at
 * nothing. What a real server does with a picture, and what the stand-in agent is told of it, is the server's own
 * cases (server/agent) and a walk on a built app.
 *
 * HOW A PICTURE IS PASTED HERE: the paste is MADE in the page. A canvas of 320 x 200 with one corner left
 * see-through becomes a PNG file in a DataTransfer; the box takes the keyboard and a ClipboardEvent is dispatched on
 * it. It needs no permission and no clipboard of the machine, and the app's own door draws the picture in the real
 * browser. A made event types nothing (a browser acts on its own events alone), so that words beside a picture are
 * typed is seen by the real key alone, in the last case.
 */

// The chat's other sentences, to the letter (./agent/pictures.ts says where they are held, and has the two both files read).
const NOTHING_TO_PASTE = 'Nothing this page can read is on the clipboard. A screenshot copied to the clipboard always works.'
const NO_PICTURES_HERE = 'This server does not take pictures: it is older than this page. Stop the server and start it again.'
const TAKE_IT_OFF = 'To send your words without it, take the picture off (its x).'
const PASTE_TO_ASK_AGAIN = 'To ask this again, paste the picture again.'
const NOT_SHOWN_HERE = '1 picture of this message is not shown here: it is too large, or the browser cannot read it.'
const UNREADABLE = 'That file could not be read as a picture, so nothing was added. A PNG or a JPEG always works.'
const TOO_HEAVY = 'That picture is too large to read here (over 120 million pixels, or a file of over 64 MB), so it was not added. Crop it, or save it smaller, and paste again.'
/** What the drawing says of a picture of more px than it draws (src/commands/images.ts). */
const TOO_LARGE_TO_ADD = 'That picture is too large to add here (over 120 million pixels), so it was not added. Crop it, or save it smaller, and add it again.'
/** What one of the agents a server does not know to look says of pictures (server/agent/harnesses.ts), the longest of them. */
const NOTE = 'Gemini CLI may answer without seeing a picture: nobody has tried it, and the chat cannot show whether it looked.'

/** The same page loaded again, at a text size where one is named: the chat's tab in front and the box ready. */
async function loadAgain(page: Page, step?: TextStep): Promise<void> {
  if (step) await page.evaluate((step) => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step })), step)
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await page.evaluate(() => document.fonts.ready)
  await sideTab(page, 'Agent').click()
  await expect(page.locator(BOX)).toBeVisible()
  await viewAtRest(page)
}

/**
 * The bytes of a PNG of one colour of so many px, one bit a pixel, made here as a PNG is written: a file of some
 * tens of kB whatever its px, and one the door draws at its whole size.
 */
function pngOf(width: number, height: number): number[] {
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
    const head = Buffer.alloc(4)
    head.writeUInt32BE(data.length)
    const sum = Buffer.alloc(4)
    sum.writeUInt32BE(crc32(body))
    return Buffer.concat([head, body, sum])
  }
  const said = Buffer.alloc(13)
  said.writeUInt32BE(width, 0)
  said.writeUInt32BE(height, 4)
  said[8] = 1
  // A row is its filter's byte and its pixels: all nought, which is black.
  const rows = Buffer.alloc(height * (1 + Math.ceil(width / 8)))
  return [...Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', said), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])]
}

/** A box on the page: x, y, width and height, to a hundredth of a px. */
type Box = number[]

/** Where the pieces of the chat's foot stand: the message box, the hint, Send and each thing to ask. */
const foot = (page: Page): Promise<{ box: Box; hint: Box; send: Box; asks: Box[]; first: boolean }> =>
  page.locator('.agent__composer').evaluate((composer) => {
    const box = (element: Element): number[] => {
      const b = element.getBoundingClientRect()
      return [b.x, b.y, b.width, b.height].map((v) => Math.round(v * 100) / 100)
    }
    const message = composer.querySelector('[data-agent-message]')!
    const child = composer.firstElementChild!
    return {
      box: box(message),
      hint: box(composer.querySelector('#agent-composer-hint')!),
      send: box([...composer.querySelectorAll('.agent__composer-row button')].at(-1)!),
      asks: [...composer.querySelectorAll('[data-agent-ask]')].map(box),
      // Whether the box is the first thing of the foot: nothing stands above it.
      first: child === message || child.contains(message),
    }
  })

/** Two boxes are the same to a tenth of a px. */
function expectSame(now: Box, was: Box, what: string): void {
  for (const at of [0, 1, 2, 3]) expect(Math.abs(now[at] - was[at]), `${what}: ${now.join(', ')} beside ${was.join(', ')}`).toBeLessThanOrEqual(0.1)
}

const boxOf = async (locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> => (await locator.boundingBox())!

/** Whether a thing is whole in sight: inside the window, and the page's own answer at its top and at its foot is the thing. */
const wholeInSight = (locator: Locator): Promise<boolean> =>
  locator.evaluate((element) => {
    const b = element.getBoundingClientRect()
    const mine = (y: number): boolean => {
      const hit = document.elementFromPoint(b.x + b.width / 2, y)
      return hit !== null && (hit === element || element.contains(hit))
    }
    return b.top >= 0 && b.bottom <= window.innerHeight && mine(b.top + 1) && mine(b.bottom - 1)
  })

test('a pasted picture stands above the box, can be seen large, goes with the message and stands in it', async ({ page }) => {
  const { server, errors } = await open(page)
  const before = await foot(page)
  const shapes = await nodeCount(page)

  // The paste is the chat's: prevented, so the drawing takes nothing, and the box holds no word and stands where it stood.
  expect(await paste(page), 'the paste is prevented').toBe(true)
  const thumbnail = page.locator(WAITING)
  await expect(thumbnail).toHaveCount(1)
  await expect(thumbnail.locator('img')).toBeVisible()
  // The thumbnail is 32 x 32 with its border (the picture inside it is drawn within that), inside the foot and above the box.
  const [small, composer] = [await boxOf(thumbnail), await boxOf(page.locator('.agent__composer'))]
  expect([small.width, small.height]).toEqual([32, 32])
  expect(small.y).toBeGreaterThanOrEqual(composer.y)
  expect(small.y + small.height).toBeLessThanOrEqual(before.box[1])
  await expect(page.locator(BOX)).toHaveValue('')
  await expect(page.locator(BOX)).toBeFocused()
  expectSame((await foot(page)).box, before.box, 'the box after the paste')
  await expect(page.locator('#agent-composer-hint')).toHaveText(SAY_WHAT_TO_DO)
  expect(await nodeCount(page)).toBe(shapes)

  // A press on the thumbnail shows the picture large before it leaves; Esc gives the keyboard back to the thumbnail.
  await press(page, WAITING)
  await expect(page.getByTestId('explain-large')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('explain-large')).toHaveCount(0)
  await expect(thumbnail).toBeFocused()

  // With words and Enter the picture goes in the message's own request: ONE data address of a JPEG (the door laid the
  // see-through corner on white), within the bound; nothing stands above the box any more.
  const posted = await send(page, server, 'Build this architecture into the diagram')
  expect(posted.message).toBe('Build this architecture into the diagram')
  const pictures = posted.pictures as string[]
  expect(pictures).toHaveLength(1)
  expect(pictures[0].startsWith('data:image/jpeg;base64,')).toBe(true)
  const bytes = Buffer.from(pictures[0].split(',')[1], 'base64')
  expect([...bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff])
  expect(bytes.length).toBeLessThanOrEqual(PICTURE_BYTES)
  await expect(page.locator('.agent__pictures')).toHaveCount(0)

  // The message shows its picture above its words, 48 x 48; a press shows it large and Esc closes it with the keyboard back on the picture.
  await expect(page.locator('[data-agent-turn]')).toHaveAttribute('data-agent-turn', 'done')
  const said = page.locator('[data-agent-turn] button.agent__said-picture')
  await expect(said).toHaveCount(1)
  const [square, words] = [await boxOf(said), await boxOf(page.locator('[data-agent-turn] .agent__said-text'))]
  expect([square.width, square.height]).toEqual([48, 48])
  expect(square.y + square.height).toBeLessThanOrEqual(words.y)
  await press(page, '[data-agent-turn] button.agent__said-picture')
  await expect(page.getByTestId('explain-large')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('explain-large')).toHaveCount(0)
  await expect(said).toBeFocused()
  expect(errors).toEqual([])
})

test('words that are pasted are words: the real key types them, nothing stands above the box and the paste is not prevented', async ({ page }) => {
  const { errors } = await open(page)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.locator(BOX).focus()
  await page.evaluate((text) => navigator.clipboard.writeText(text), 'Add a review before production')
  // Watched in the page, from before the key: what the paste was when it had passed everything that hears one.
  await page.evaluate(() => {
    const here = window as unknown as { __pasted: boolean | null }
    here.__pasted = null
    document.addEventListener('paste', (event) => (here.__pasted = event.defaultPrevented), { once: true })
  })
  await page.keyboard.press('ControlOrMeta+v')
  await expect(page.locator(BOX)).toHaveValue('Add a review before production')
  await expect(page.locator('.agent__pictures')).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { __pasted: boolean | null }).__pasted)).toBe(false)
  expect((await foot(page)).first).toBe(true)
  expect(errors).toEqual([])
})

test('three pictures stand in one row and nothing of the foot steps; a fourth is refused in a sentence, and every press that takes a thing off gives the keyboard back to the box; at the usual text and at 130%', async ({ page }) => {
  const { errors } = await open(page)
  for (const step of ['100', '130'] as const) {
    if (step === '130') await loadAgain(page, '130')
    await expect(page.locator('[data-agent-ask]').first()).toBeVisible()
    const before = await foot(page)

    for (const count of [1, 2, 3]) {
      expect(await paste(page), `at ${step}% paste ${count} is prevented`).toBe(true)
      await expect(page.locator(WAITING)).toHaveCount(count)
    }
    // One top, each 32 x 32, no piece on another, on the box or on the hint, and all of them inside the panel.
    const row = await page.locator('.agent__pictures-wait').evaluate((list) => {
      const box = (element: Element): number[] => {
        const b = element.getBoundingClientRect()
        return [b.x, b.y, b.width, b.height]
      }
      const panel = document.querySelector('[data-agent-panel]')!.getBoundingClientRect()
      return { thumbnails: [...list.querySelectorAll('.agent__pictures-show')].map(box), xs: [...list.querySelectorAll('.k-iconbtn')].map(box), panel: [panel.left, panel.right] }
    })
    expect(new Set(row.thumbnails.map((one) => Math.round(one[1] * 10))).size, `at ${step}% the three have one top`).toBe(1)
    for (const one of row.thumbnails) expect([one[2], one[3]]).toEqual([32, 32])
    const now = await foot(page)
    const pieces = [...row.thumbnails, ...row.xs]
    const meet = (a: number[], b: number[]): boolean => a[0] < b[0] + b[2] - 1 && b[0] < a[0] + a[2] - 1 && a[1] < b[1] + b[3] - 1 && b[1] < a[1] + a[3] - 1
    for (const [at, one] of pieces.entries()) {
      expect(one[0], `at ${step}% a piece of the row is inside the panel`).toBeGreaterThanOrEqual(row.panel[0])
      expect(one[0] + one[2]).toBeLessThanOrEqual(row.panel[1])
      for (const other of [...pieces.slice(at + 1), now.box, now.hint]) expect(meet(one, other), `at ${step}% no piece of the row lies on another, on the box or on the hint`).toBe(false)
    }
    // The box, the hint, Send and each thing to ask stand where they stood before the first paste.
    expectSame(now.box, before.box, `at ${step}% the box`)
    expectSame(now.hint, before.hint, `at ${step}% the hint`)
    expectSame(now.send, before.send, `at ${step}% Send`)
    expect(now.asks).toHaveLength(before.asks.length)
    for (const [at, ask] of now.asks.entries()) expectSame(ask, before.asks[at], `at ${step}% thing to ask ${at + 1}`)

    // A fourth is not added: three stand, and the sentence says so, whole in sight; a word typed leaves it.
    expect(await paste(page)).toBe(true)
    await expect(page.locator(SAID)).toHaveText(ONE_MORE_NOT_ADDED)
    await expect(page.locator(WAITING)).toHaveCount(3)
    expect(await wholeInSight(page.locator(SAID))).toBe(true)
    await page.keyboard.type('a word')
    await expect(page.locator(SAID)).toHaveText(ONE_MORE_NOT_ADDED)
    // "Put away" by the real pointer takes the sentence, and the keyboard is in the box: the next paste is the chat's.
    await press(page, '.agent__pictures-said button')
    await expect(page.locator(SAID)).toHaveCount(0)
    await expect(page.locator(BOX)).toBeFocused()
    await page.locator(BOX).fill('')
    // A fourth again, then the second picture's x by the real pointer: two are left, the refusal went with the picture
    // (there is room now), the keyboard is in the box, and the foot stands where it stood before the first paste.
    expect(await paste(page)).toBe(true)
    await expect(page.locator(SAID)).toHaveText(ONE_MORE_NOT_ADDED)
    await press(page, '.agent__pictures-wait li:nth-child(2) .k-iconbtn')
    await expect(page.locator(WAITING)).toHaveCount(2)
    await expect(page.locator(SAID)).toHaveCount(0)
    await expect(page.locator(BOX)).toBeFocused()
    const left = await foot(page)
    expectSame(left.box, before.box, `at ${step}% the box with two left`)
    expectSame(left.hint, before.hint, `at ${step}% the hint with two left`)
    expectSame(left.send, before.send, `at ${step}% Send with two left`)
    for (const [at, ask] of left.asks.entries()) expectSame(ask, before.asks[at], `at ${step}% thing to ask ${at + 1} with two left`)
  }
  expect(errors).toEqual([])
})

// (R-main) What main's built app gave at 4f2f0450 with this helper's routes laid over it, on a graphics card, and the
// development server gave in software: the same to a hundredth of a px. x, y, width and height at 1280 x 720, AI factory, Build.
// A Mac's Send shows the key as a sign, as Linux did then: its figures are those. Linux and Windows write the word
// Enter on Send, so the hint has less width beside it: at 130% it takes a line more and the box stands that much higher.
const FLOOR = {
  mac: {
    '100': { box: [997, 500.31, 271, 30], hint: [997, 536.31, 133.78, 29.69], send: [1174.78, 538, 93.22, 28], ask: [997, 574, 213, 24] },
    '130': { box: [997, 382.55, 271, 60], hint: [997, 448.55, 122.27, 56.67], send: [1163.27, 477.22, 104.73, 28], ask: [997, 513.22, 271, 49.59] },
  },
  linux: {
    '100': { box: [997, 500.31, 271, 30], hint: [997, 536.31, 119, 29.69], send: [1160, 538, 108, 28], ask: [997, 574, 213, 24] },
    '130': { box: [997, 363.66, 271, 60], hint: [997, 429.66, 103, 75.56], send: [1144, 477.22, 124, 28], ask: [997, 513.22, 271, 49.59] },
  },
} as const

test('with no picture the chat’s foot is what it was: nothing stands above the box, and the box, the hint, Send and the first thing to ask stand where they stood; at the usual text and at 130%, as Linux and as a Mac', async ({ page }) => {
  // Four loads of the page in one test: the first, then one for each computer and text size.
  test.slow()
  const { errors } = await open(page)
  for (const computer of ['linux', 'mac'] as const) {
    // The page reads which computer it is on as it loads: told here, it is a Mac from the next load on.
    if (computer === 'mac') await tellPlatform(page, 'mac')
    for (const step of ['100', '130'] as const) {
      if (computer === 'mac' || step === '130') await loadAgain(page, step)
      await expect(page.locator('[data-agent-ask]').first()).toBeVisible()
      await expect(page.locator('.agent__pictures')).toHaveCount(0)
      const now = await foot(page)
      const floor = FLOOR[computer][step]
      expect(now.first, `as ${computer} at ${step}% the box is the first thing of the foot`).toBe(true)
      expectSame(now.box, [...floor.box], `as ${computer} at ${step}% the box`)
      expectSame(now.hint, [...floor.hint], `as ${computer} at ${step}% the hint`)
      expectSame(now.send, [...floor.send], `as ${computer} at ${step}% Send`)
      expectSame(now.asks[0], [...floor.ask], `as ${computer} at ${step}% the first thing to ask`)
    }
  }
  expect(errors).toEqual([])
})

/** Every text size Settings offers, the usual one first. */
const STEPS = TEXT_STEPS.map(({ step }) => step)

/**
 * The example opened on a server that takes pictures and starts the agent in a folder, as a person's own does: the
 * drawing is saved as the Agent tab opens and the header has the folder's row, so the chat has the room it has on
 * their page. 1280 x 720, the side panel as it comes: its narrowest.
 */
async function openOnAPersonsServer(page: Page): Promise<{ server: StandIn; errors: string[] }> {
  await madeMicrophone(page)
  const server = await standInServer(page, { list: { pictures: true, folders: true } })
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  await noRealRecogniser(page)
  await sideTab(page, 'Agent').click()
  await expect(page.locator(BOX)).toBeVisible()
  await viewAtRest(page)
  return { server, errors }
}

/** One picture after another is pasted, up to three, and after each the box, the hint and Send stand where they stood. */
async function expectPastesMoveNothing(page: Page, step: TextStep): Promise<void> {
  const before = await foot(page)
  for (const count of [1, 2, 3]) {
    expect(await paste(page), `at ${step}% paste ${count} is prevented`).toBe(true)
    await expect(page.locator(WAITING)).toHaveCount(count)
    const now = await foot(page)
    expectSame(now.box, before.box, `at ${step}% the box with ${count} pasted`)
    expectSame(now.hint, before.hint, `at ${step}% the hint with ${count} pasted`)
    expectSame(now.send, before.send, `at ${step}% Send with ${count} pasted`)
  }
}

/** Whether a text's first or last line is whole in sight: inside the conversation's frame, and the page's own answer at its top and at its foot is the text. */
const lineInSight = (locator: Locator, which: 'first' | 'last'): Promise<boolean> =>
  locator.evaluate((element, which) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    const line = [...range.getClientRects()].at(which === 'first' ? 0 : -1)!
    const frame = element.closest('.k-msglist__scroll')!.getBoundingClientRect()
    const mine = (y: number): boolean => {
      const hit = document.elementFromPoint(line.x + line.width / 2, y)
      return hit !== null && (hit === element || element.contains(hit))
    }
    return line.top >= frame.top && line.bottom <= frame.bottom && mine(line.top + 1) && mine(line.bottom - 1)
  }, which)

test('in an empty chat a pasted picture, then three, move neither the box, the hint nor Send: at every text size, on a page loaded again at that size, with the folder’s row in the header', async ({ page }) => {
  // Five loads of the page in one test: the first, then one at every text size.
  test.slow()
  const { errors } = await openOnAPersonsServer(page)
  for (const step of STEPS) {
    await loadAgain(page, step)
    await expect(page.locator('[data-agent-ask]').first()).toBeVisible()
    await expectPastesMoveNothing(page, step)
  }
  expect(errors).toEqual([])
})

test('after a message its answer is in sight with nothing over it, its last line at every text size and its first up to 130%, and pictures pasted then move neither the box, the hint nor Send: on a page loaded again at each size, with the folder’s row in the header', async ({ page }) => {
  // Five loads of the page in one test: the first, then one at every text size.
  test.slow()
  const { server, errors } = await openOnAPersonsServer(page)
  await send(page, server, 'Which shape is the busiest?')
  for (const step of STEPS) {
    await loadAgain(page, step)
    await expect(page.locator('[data-agent-turn]')).toHaveAttribute('data-agent-turn', 'done')
    const answer = page.locator('.agent__answer')
    await expect.poll(() => lineInSight(answer, 'last'), `at ${step}% the last line of the answer is whole in sight`).toBe(true)
    // At the largest size the room holds the end of an answer of several lines, and not its beginning with it.
    if (step !== STEPS.at(-1)) expect(await lineInSight(answer, 'first'), `at ${step}% the first line of the answer is whole in sight`).toBe(true)
    await expectPastesMoveNothing(page, step)
  }
  expect(errors).toEqual([])
})

test('after the page is loaded again the message has its picture and nothing moved for it; where “Ask again” stood a line says to paste the picture again, and Chat history says the message had one', async ({ page }) => {
  const { server, errors } = await open(page)
  server.listsChats = true
  // The turn ends stopped, so that the chat offers to ask again under it.
  server.stops = true
  expect(await paste(page), 'the paste is prevented').toBe(true)
  await expect(page.locator(WAITING)).toHaveCount(1)
  await send(page, server, 'What does this picture show?')
  await expect(page.locator('[data-agent-turn]')).toHaveAttribute('data-agent-turn', 'stopped')
  // This page still holds the picture: the message can be asked again as it is.
  await expect(page.locator('.agent__end').getByRole('button', { name: 'Ask again' })).toBeVisible()

  // Loaded again, with the server slow to give the picture back: the message's one square stands at once, an empty plate.
  server.holdsPictures = true
  await loadAgain(page)
  const square = page.locator('[data-agent-turn] .agent__said-picture')
  await expect(square).toHaveCount(1)
  await expect(square.locator('img')).toHaveCount(0)
  const answer = page.locator('[data-agent-turn] .agent__answer')
  const [plate, was] = [await boxOf(square), await boxOf(answer)]
  expect([plate.width, plate.height]).toEqual([48, 48])
  // The page holds no byte of the picture: in the button's place a line says what to do.
  await expect(page.locator('.agent__pictures-again')).toHaveText(PASTE_TO_ASK_AGAIN)
  await expect(page.locator('.agent__end').getByRole('button')).toHaveCount(0)

  // Once the server answered, the picture is in its square, and the answer under it is where it was.
  server.letPictures()
  await expect(square.locator('img')).toHaveAttribute('src', /^blob:/)
  const then = await boxOf(answer)
  expectSame([then.x, then.y, then.width, then.height], [was.x, was.y, was.width, was.height], 'the answer under the message')

  // Chat history reads the message as words: how many pictures came with it, and no picture.
  await press(page, '[data-agent-history]')
  await expect(page.locator('.k-dialog__title')).toHaveText('Chat history')
  await press(page, '.k-dialog [role="option"][data-chat]')
  await expect(page.locator('[data-chats-read]')).toContainText('You: [1 picture] What does this picture show?')
  await expect(page.locator('.k-dialog img')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('.k-dialog')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('after the page is loaded again a picture that the server gives back and the browser cannot read stays an empty plate, and a line says that it is not shown here: not that it is gone', async ({ page }) => {
  const { server, errors } = await open(page)
  server.listsChats = true
  expect(await paste(page), 'the paste is prevented').toBe(true)
  await expect(page.locator(WAITING)).toHaveCount(1)
  await send(page, server, 'What does this picture show?')
  await expect(page.locator('[data-agent-turn] .agent__said-picture img')).toHaveCount(1)
  // What a program sent the server, given back as it was kept: bytes that begin as a PNG does and are no picture.
  await page.route(/\/api\/agent\/chats\/[^/]+\/pictures\?/, (route) => {
    const asked = new URL(route.request().url())
    const data = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24)]).toString('base64')
    return route.fulfill({ json: { chatId: asked.pathname.split('/')[4], turn: Number(asked.searchParams.get('turn')), count: 1, pictures: [{ n: 1, type: 'image/png', bytes: 32, data }] } })
  })
  await loadAgain(page)
  const square = page.locator('[data-agent-turn] .agent__said-picture')
  await expect(square).toHaveCount(1)
  await expect(page.locator('.agent__pictures-gone')).toHaveText(NOT_SHOWN_HERE)
  await expect(square.locator('img')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('where one of a message’s two pictures is not shown, the large view of the other is titled with its place in the message, as its square is named', async ({ page }) => {
  const { server, errors } = await open(page)
  server.listsChats = true
  expect(await paste(page)).toBe(true)
  expect(await paste(page)).toBe(true)
  await expect(page.locator(WAITING)).toHaveCount(2)
  const posted = await send(page, server, 'What do these pictures show?')
  await expect(page.locator('[data-agent-turn] .agent__said-picture img')).toHaveCount(2)
  // While the page holds both, the viewer's own count is the message's.
  await press(page, '[data-agent-turn] .agent__said-picture')
  await expect(page.getByRole('dialog', { name: 'Picture of your message (1 of 2)' })).toBeVisible()
  await page.keyboard.press('Escape')
  // Given back by the server: the first as it was sent, the second as bytes that begin as a PNG does and are no picture.
  const [kind, first] = (posted.pictures as string[])[0].slice('data:'.length).split(';base64,')
  await page.route(/\/api\/agent\/chats\/[^/]+\/pictures\?/, (route) => {
    const asked = new URL(route.request().url())
    const broken = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24)]).toString('base64')
    const pictures = [
      { n: 1, type: kind, bytes: Buffer.from(first, 'base64').length, data: first },
      { n: 2, type: 'image/png', bytes: 32, data: broken },
    ]
    return route.fulfill({ json: { chatId: asked.pathname.split('/')[4], turn: Number(asked.searchParams.get('turn')), count: 2, pictures } })
  })
  await loadAgain(page)
  const square = page.locator('[data-agent-turn] .agent__said-picture')
  await expect(square).toHaveCount(2)
  await expect(square.locator('img')).toHaveCount(1)
  await expect(page.locator('.agent__pictures-gone')).toHaveText(NOT_SHOWN_HERE)
  await expect(page.getByRole('button', { name: 'Show larger: Picture 1 of 2' })).toHaveCount(1)
  // After the page is loaded again the conversation stands at its end. Since the row of the diagrams' tabs took 30 px
  // of it the message no longer fits in it whole (it did, by 5 px): its squares are above the conversation's top, and
  // a person scrolls up to them.
  await square.first().scrollIntoViewIfNeeded()
  await press(page, 'button.agent__said-picture')
  await expect(page.getByRole('dialog', { name: 'Picture 1 of 2 of your message' })).toBeVisible()
  expect(errors).toEqual([])
})

test('one sentence at the most stands under the thumbnails: the agent’s own, or why a paste was refused; and a server that says no word of pictures takes none', async ({ page }) => {
  const more: StandInMore = { list: { pictures: true }, agent: { pictureNote: NOTE } }
  const { server, errors } = await open(page, more)

  // The agent's own sentence stands under the thumbnail and goes with it.
  expect(await paste(page), 'the paste is prevented').toBe(true)
  await expect(page.locator(WAITING)).toHaveCount(1)
  await expect(page.locator(SAID)).toHaveText(NOTE)
  await press(page, '.agent__pictures-wait li .k-iconbtn')
  await expect(page.locator('.agent__pictures')).toHaveCount(0)

  // With three waiting and a fourth pasted the refusal alone stands; after "Put away" the agent's sentence is back.
  for (const count of [1, 2, 3]) {
    await paste(page)
    await expect(page.locator(WAITING)).toHaveCount(count)
  }
  await paste(page)
  await expect(page.locator(SAID)).toHaveText(ONE_MORE_NOT_ADDED)
  await expect(page.locator('.agent__pictures-said')).toHaveCount(1)
  await press(page, '.agent__pictures-said button')
  await expect(page.locator(SAID)).toHaveText(NOTE)
  await expect(page.locator('.agent__pictures-said')).toHaveCount(1)

  // A server from before pictures (its list says no word of them): the paste is refused in a sentence, nothing waits,
  // and the message that follows carries no key "pictures".
  more.list = {}
  await loadAgain(page)
  expect(await paste(page)).toBe(true)
  await expect(page.locator(SAID)).toHaveText(NO_PICTURES_HERE)
  await expect(page.locator(WAITING)).toHaveCount(0)
  const posted = await send(page, server, 'Add a review before production')
  expect(Object.keys(posted)).not.toContain('pictures')
  expect(errors).toEqual([])
})

test('pictures that wait for a server that takes none: the line under the box says why and the way out, and does not say again what the strip above the box says; the x it names, reached and pressed by the keyboard alone, lets the words go', async ({ page }) => {
  const more: StandInMore = { list: { pictures: true } }
  const { server, errors } = await open(page, more)
  expect(await paste(page)).toBe(true)
  await expect(page.locator(WAITING)).toHaveCount(1)
  const box = page.locator(BOX)
  await page.keyboard.type('Add a review before production')
  const sendButton = page.locator('[data-agent-send]')
  await expect(sendButton).toBeEnabled()
  // An older server is started behind the page: its list says no word of pictures any more. The page learns it at
  // its next look, which the microphone asks for as it is turned on and which is made once the last look is 30 s old.
  more.list = {}
  await turnOn(page)
  const line = page.locator('#agent-composer-hint')
  await expect(line).toHaveAttribute('data-agent-refused', '', { timeout: 60_000 })
  await expect(line).toHaveText(`${NO_PICTURES_HERE} ${TAKE_IT_OFF}`)
  await expect(sendButton).toBeDisabled()
  await press(page, '[data-voice-mic]')
  await expect(page.locator('[data-voice-sign="on"]')).toHaveCount(0)
  await expect(line).toHaveText(`${NO_PICTURES_HERE} ${TAKE_IT_OFF}`)
  expect(await wholeInSight(line), 'the line under the box is whole in sight').toBe(true)
  // A second picture pasted now is refused above the box in that same sentence: the line under the box does not
  // say it a second time, and reads the way out alone, in its usual tone, until the notice is put away.
  expect(await paste(page)).toBe(true)
  await expect(page.locator(SAID)).toHaveText(NO_PICTURES_HERE)
  await expect(page.locator(WAITING)).toHaveCount(1)
  await expect(line).toHaveText(TAKE_IT_OFF)
  await expect(line).not.toHaveAttribute('data-agent-refused', '')
  await press(page, '.agent__pictures-said button')
  await expect(page.locator('.agent__pictures-said')).toHaveCount(0)
  await expect(line).toHaveText(`${NO_PICTURES_HERE} ${TAKE_IT_OFF}`)
  await expect(line).toHaveAttribute('data-agent-refused', '')
  // The x the sentence names, by the keyboard alone: Shift+Tab from the box stands on it, and Space presses it.
  await box.focus()
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByRole('button', { name: 'Remove picture 1' })).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.locator(WAITING)).toHaveCount(0)
  await expect(sendButton).toBeEnabled()
  await expect(box).toBeFocused()
  await expect(line).toHaveText('Enter sends. Shift+Enter makes a new line.')
  await page.keyboard.press('Enter')
  await expect.poll(() => server.turns.length).toBe(1)
  expect(Object.keys(server.turns[0])).not.toContain('pictures')
  expect(errors).toEqual([])
})

test('the whole frame of a 108-megapixel camera is taken and leaves as a JPEG of 2,576 px, and a picture a little over 120 million px is not read: one sentence says so and nothing waits', async ({ page }) => {
  const { server, errors } = await open(page)
  // 12,000 x 10,001 px, a little over the bound: not handed to the door, which would hold the tab and half a gigabyte for it.
  expect(await paste(page, { file: { name: 'over.png', type: 'image/png', bytes: pngOf(12000, 10001) } }), 'the paste is prevented').toBe(true)
  await expect(page.locator(SAID)).toHaveText(TOO_HEAVY)
  await expect(page.locator(WAITING)).toHaveCount(0)

  // 12,000 x 9,000 px, the frame that must pass: the door draws it, and the sentence goes as it comes in.
  await paste(page, { file: { name: 'frame.png', type: 'image/png', bytes: pngOf(12000, 9000) } })
  await expect(page.locator(WAITING)).toHaveCount(1)
  await expect(page.locator('.agent__pictures-said')).toHaveCount(0)
  const posted = await send(page, server, 'What does this frame show?')
  const size = await page.evaluate(async (address) => {
    const image = new Image()
    image.src = address
    await image.decode()
    return [image.naturalWidth, image.naturalHeight]
  }, (posted.pictures as string[])[0])
  expect(size).toEqual([2576, 1932])
  expect(errors).toEqual([])
})

test('a picture that comes with words of its own is attached, and a file that is no picture says so', async ({ page }) => {
  const { errors } = await open(page)

  // Words of the person's own beside the picture: the paste is left to the browser, which types them, and the picture waits.
  expect(await paste(page, { words: 'Review\nMerge' })).toBe(false)
  await expect(page.locator(WAITING)).toHaveCount(1)
  // An address alone beside it is the picture's own (a picture copied from a web page brings one): prevented, and one more waits.
  expect(await paste(page, { words: 'https://example.com/arch.png' })).toBe(true)
  await expect(page.locator(WAITING)).toHaveCount(2)
  await expect(page.locator(BOX)).toHaveValue('')

  // A file that is no picture, with its name beside it as a file manager copies one: prevented, its name is not typed, and a sentence says why.
  expect(await paste(page, { file: { name: 'plan.pdf', type: 'application/pdf', text: '%PDF-1.7' }, words: 'plan.pdf' })).toBe(true)
  await expect(page.locator(SAID)).toHaveText(UNREADABLE)
  await expect(page.locator(BOX)).toHaveValue('')
  await expect(page.locator(WAITING)).toHaveCount(2)

  // A paste that carries nothing a page can read says so.
  await paste(page, { nothing: true })
  await expect(page.locator(SAID)).toHaveText(NOTHING_TO_PASTE)
  await expect(page.locator(WAITING)).toHaveCount(2)
  expect(errors).toEqual([])
})

test('the real key: a picture on the clipboard is attached by the paste key in the box, and one that comes with words is attached while the words are typed', async ({ page }) => {
  const { errors } = await open(page)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  /** Writes a made picture to the browser's clipboard, with words in the same item where some are given. */
  const copy = (words?: string) =>
    page.evaluate(async (words) => {
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 200
      const pen = canvas.getContext('2d')!
      pen.fillStyle = '#1c7ed6'
      pen.fillRect(0, 0, canvas.width, canvas.height)
      const png = await new Promise<Blob>((done) => canvas.toBlob((blob) => done(blob!), 'image/png'))
      const item: Record<string, Blob> = { 'image/png': png }
      if (words !== undefined) item['text/plain'] = new Blob([words], { type: 'text/plain' })
      await navigator.clipboard.write([new ClipboardItem(item)])
    }, words)

  await page.locator(BOX).focus()
  await copy()
  await page.keyboard.press('ControlOrMeta+v')
  await expect(page.locator(WAITING)).toHaveCount(1)
  await expect(page.locator(BOX)).toHaveValue('')
  await expect(page.locator(BOX)).toBeFocused()

  await copy('Review the merge')
  await page.keyboard.press('ControlOrMeta+v')
  await expect(page.locator(WAITING)).toHaveCount(2)
  await expect(page.locator(BOX)).toHaveValue('Review the merge')
  expect(errors).toEqual([])
})

test('the drawing holds the same bound: a picture a little over 120 million px, pasted with the keyboard on the stage, adds no shape, and a message says so', async ({ page }) => {
  const { errors } = await open(page)
  const before = await nodeCount(page)
  // The drawing's own paste hears it, and its door asks the picture's size before it draws a pixel of it.
  expect(await paste(page, { file: { name: 'over.png', type: 'image/png', bytes: pngOf(12000, 10001) } }, 'stage'), 'the drawing takes the paste').toBe(true)
  await expect(page.locator('.chrome-toast__text', { hasText: TOO_LARGE_TO_ADD })).toBeVisible()
  expect(await nodeCount(page)).toBe(before)
  await expect(page.locator(WAITING)).toHaveCount(0)
  expect(errors).toEqual([])
})
