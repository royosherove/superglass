import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { AI_FACTORY, BASIC, MENU, ROW_OF_INTERFACES } from '../src/factory/words/leanLines.ts'
import { AGENT_STYLE_TITLE } from '../src/ui/settings/agentStyleWords.ts'
import { AGENT_VOICE_TITLE } from '../src/ui/settings/agentVoiceWords.ts'
import { CONNECTIONS_TITLE } from '../src/ui/settings/connectionsWords.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { openSettingsHeading, shapeOnPage, toSettingsTab, ui, viewAtRest } from './helpers.ts'
import { goInside, picked, settled } from './stage-room/bring.ts'
import { readRoom, withReader } from './stage-room/read.ts'
import { answerTo, madeMicrophone, microphone, noRealRecogniser, openOnWorkspaceDiagram, press, say, standInServer, turnOn } from './voice/standIn.ts'
import type { OpensIn } from './voice/standIn.ts'

/*
 * Talking to the agent: a person speaks with their agent in the app, and on a person's own machine the app
 * says how to set that up. With a real pointer and real keys, on stand-ins of
 * these tests' own making alone (e2e/voice/standIn.ts): no real speech service, no model, no real agent, and
 * the browser's own SpeechRecognition replaced before the page loads. A made tone stands in for a voice.
 * What a real server and the real stand-in agent do with a spoken turn (a shape is drawn) is not tried here:
 * that needs a built app with its server behind it.
 */

test.beforeEach(async ({ page }) => {
  await madeMicrophone(page)
})

const sign = (page: Page) => page.locator('[data-voice-sign]')
const box = (page: Page) => page.locator('[data-agent-message]')
const hint = (page: Page) => page.locator('#agent-composer-hint')
const rows = (page: Page) => page.locator('.k-dialog [data-hearing]')

/** The line of the part "How the app hears" of Settings: its heading, which opens and closes its rows. */
const hearsLine = (page: Page) => page.locator('.k-dialog.settings').getByRole('button', { name: 'How the app hears', exact: true })

/** "How the app hears…" by keys alone: the list of commands, its words, Enter. Settings opens at that part, with its line open. */
async function openHearingByKeys(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('how the app hears')
  await page.keyboard.press('Enter')
  await expect(page.locator('.k-dialog.settings [role="tab"][aria-selected="true"]')).toHaveText('Agent')
  await expect(hearsLine(page)).toHaveAttribute('aria-expanded', 'true')
}

/** The size of a part of the sign's words, in pixels. */
const sizeOf = (page: Page, part: string) => sign(page).locator(part).first().evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))

test('where nothing can hear a press asks for no microphone: the sign and the box say why, and "How the app hears…" shows the steps for a Mac, step 0 first', async ({ page }) => {
  const server = await standInServer(page)
  server.answers = false
  const errors = await openOnWorkspaceDiagram(page)

  await press(page, '[data-voice-mic]')
  await expect(sign(page)).toContainText('Nothing can hear yet: no Whisper program answers this app’s server.')
  // The way on from the sign, by the pointer; and it says the way by keys.
  await expect(sign(page).locator('.voice-sign__hint')).toHaveText(/^or press .+ and type “how the app hears”$/)
  // No leave was asked and no track opened; the sentence stands under the box too, and in no message a third time.
  await expect(page.locator('.voice-fault [data-voice-fault]')).toContainText('Nothing can hear yet')
  await expect(page.locator('[data-voice-asking]')).toHaveCount(0)
  expect((await microphone(page)).calls).toBe(0)
  expect((await page.locator('.chrome-toast__text').allTextContents()).filter((message) => message.includes('Nothing can hear'))).toEqual([])
  // The press on the sign's button answers the sentence: Settings opens at the part, and the sentence leaves the sign and the box.
  await press(page, '[data-voice-sign] [data-voice-hearing]')
  await expect(rows(page)).toHaveAttribute('data-hearing', 'no-answer')
  await expect(sign(page)).toHaveCount(0)
  await expect(page.locator('.voice-fault')).toHaveCount(0)

  // The keyboard is on the line of the part, which stands at the top of the tab "Agent" (under the 4 px that a part
  // keeps over itself when it is brought into sight); nothing answers, so the steps stand first, for the keyboard
  // too: one press of Tab is on "Check again", at their head.
  await expect(hearsLine(page)).toBeFocused()
  expect(await page.locator('.k-dialog.settings [data-settings-part="appHears"]').evaluate((part) => Math.round(part.getBoundingClientRect().top - part.closest('[role="tabpanel"]')!.getBoundingClientRect().top))).toBeLessThanOrEqual(4)
  await page.keyboard.press('Tab')
  await expect(rows(page).getByRole('button', { name: 'Check again' })).toBeFocused()
  // The steps: step 0 at their head, every line with its Copy, and the plain word that nobody ran them.
  await expect(rows(page).locator('[data-hearing-step] h4')).toHaveText([
    'Step 0. Your Mac has git',
    'Step 0. Your Mac has CMake',
    'Step 1. Get whisper.cpp',
    'Step 2. Download the model: 1.5 GiB',
    'Step 3. Build it',
    'Step 4. Start Whisper, and leave it running',
  ])
  await expect(rows(page).locator('[data-hearing-nobody-ran]')).toContainText('Nobody at Superglass has run these steps on a Mac')
  const start = rows(page).locator('[data-hearing-step="start"]')
  await expect(start.locator('code.k-copyline__text')).toHaveText('./build/bin/whisper-server -m models/ggml-large-v3-turbo.bin')
  await expect(start.locator('[data-hearing-sees]')).toHaveText('When it worked the Terminal prints: whisper server listening at http://127.0.0.1:8080')
  // Step 1 has a line that checks it; its pages say nothing of what shows, and neither does the step.
  await expect(rows(page).locator('[data-hearing-step="get"] code.k-copyline__text')).toHaveText(['git clone https://github.com/ggml-org/whisper.cpp.git', 'cd ./whisper.cpp', 'ls models/download-ggml-model.sh'])
  await expect(rows(page).locator('[data-hearing-step="get"] [data-hearing-sees]')).toHaveCount(0)
  // "Copy" by the keyboard: the button says how it went (a browser that refuses its clipboard has the line selected).
  const copy = start.getByRole('button', { name: 'Copy: ./build/bin/whisper-server -m models/ggml-large-v3-turbo.bin' })
  await copy.focus()
  await page.keyboard.press('Enter')
  await expect(start.locator('.k-copyline button')).not.toHaveAttribute('aria-label', /^Copy: /)

  // Left by Esc, found again by keys alone; once a Whisper answers, "Check again" says so and "Try it" comes first.
  await page.keyboard.press('Escape')
  await expect(rows(page)).toHaveCount(0)
  await openHearingByKeys(page)
  server.answers = true
  await rows(page).getByRole('button', { name: 'Check again' }).click()
  await expect(rows(page)).toHaveAttribute('data-hearing', 'answers')
  await expect(rows(page).locator('h3').first()).toHaveText('Try it')
  expect(server.stretches).toEqual([])
  expect(server.asked).toEqual([])
  expect(errors).toEqual([])
})

test('a spoken sentence stands in the sign and in the box and goes after a breath as the message a person would have typed; "stop listening" closes every track', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openOnWorkspaceDiagram(page)

  // The sentence before the browser's question, true for this server; nothing was asked of the browser yet.
  await press(page, '[data-voice-mic]')
  await expect(page.locator('[data-voice-asking] p')).toHaveText('Your browser will ask to use the microphone. Superglass listens only while its sign is on the page. The sound goes to Whisper on this machine; Superglass keeps none of it.')
  expect((await microphone(page)).calls).toBe(0)
  await page.keyboard.press('Enter')
  await expect(sign(page).locator('.voice-sign__state')).toHaveText('Listening')
  await expect(page.locator('[data-voice-mic]')).toHaveAttribute('aria-pressed', 'true')
  await expect(hint(page)).toHaveText('Listening. Say “scratch that” or “stop listening”.')
  expect(server.stretches).toEqual([])

  // The words appear in the sign and in the box in the same frame, before anything is sent.
  await say(page, server, 'add a gate after the builder')
  await page.waitForFunction(
    () => document.querySelector('[data-voice-sign] .voice-sign__words')?.textContent === '“add a gate after the builder”' && document.querySelector<HTMLTextAreaElement>('[data-agent-message]')?.value === 'add a gate after the builder',
    null,
    { timeout: 20_000 },
  )
  expect(server.asked).toEqual([])
  // After the breath ONE message goes, word for word what was heard, and the agent answers in the chat.
  await expect.poll(() => server.asked, { timeout: 10_000 }).toEqual(['add a gate after the builder'])
  await expect(page.locator('[data-agent-turn] .agent__said-text').last()).toHaveText('add a gate after the builder')
  await expect(page.locator('[data-agent-turn] .agent__answer').last()).toContainText(answerTo('add a gate after the builder'), { timeout: 20_000 })
  expect(server.stretches).toHaveLength(1)

  // "stop listening", said: the sign leaves, every track is closed, the button is unlit, and nothing more was sent.
  await say(page, server, 'Stop listening.')
  await expect(sign(page)).toHaveCount(0, { timeout: 20_000 })
  expect(await microphone(page)).toEqual({ calls: 1, open: 0 })
  await expect(page.locator('[data-voice-mic]')).toHaveAttribute('aria-pressed', 'false')
  expect(server.asked).toHaveLength(1)
  await noRealRecogniser(page)
  expect(errors).toEqual([])
})

test('"Try it" hears one sentence and shows its words and how long it took; nothing goes into the box or to the agent, and its track is closed', async ({ page }) => {
  const server = await standInServer(page)
  server.slowMs = 300
  const errors = await openOnWorkspaceDiagram(page)
  await page.keyboard.press('Escape')
  await openHearingByKeys(page)
  await expect(rows(page)).toHaveAttribute('data-hearing', 'answers')

  const trial = rows(page).locator('[data-hearing-trial]')
  await trial.getByRole('button', { name: 'Try it' }).focus()
  await page.keyboard.press('Enter')
  // It asks leave as the microphone does: the sentence first, no track, and "Go on" where the keyboard stands.
  await expect(trial.locator('[data-hearing-asking]')).toContainText('Your browser will ask to use the microphone.')
  expect((await microphone(page)).calls).toBe(0)
  await expect(trial.getByRole('button').first()).toHaveText('Go on')
  await page.keyboard.press('Enter')
  // The lit line in the dialog is the microphone's sign here; the one button now says what a press does.
  await expect(trial.locator('.hearing__lit')).toHaveText('Listening: say a sentence')
  await expect(trial.getByRole('button')).toHaveText('Cancel')
  expect((await microphone(page)).calls).toBe(1)

  await say(page, server, 'The builder hands its work to the reviewer.')
  await expect(trial.locator('[data-hearing-heard]')).toHaveText('“The builder hands its work to the reviewer.”', { timeout: 20_000 })
  const took = (await trial.locator('[data-hearing-took]').textContent()) ?? ''
  expect(took).toMatch(/^Written down in \d+ ms\. The sound goes to Whisper on this machine; Superglass keeps none of it\.$/)
  expect(Number(/in (\d+) ms/.exec(took)![1])).toBeGreaterThanOrEqual(300)
  // The track is closed, the button says "Try again" and still has the keyboard.
  expect((await microphone(page)).open).toBe(0)
  await expect(trial.getByRole('button')).toHaveText('Try again')
  expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Try again')

  await page.keyboard.press('Escape')
  await expect(rows(page)).toHaveCount(0)
  await expect(box(page)).toHaveValue('')
  await expect(sign(page)).toHaveCount(0)
  expect(server.stretches).toHaveLength(1)
  expect(server.asked).toEqual([])
  expect(errors).toEqual([])
})

test('with "Only when I say “send it”" a spoken sentence waits in the box past any breath and goes when "send it" is said; the hint and the sign name it', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openOnWorkspaceDiagram(page)
  await page.keyboard.press('Escape')
  await openHearingByKeys(page)
  const send = rows(page).locator('[data-hearing-send]')
  await expect(send).toHaveAttribute('data-hearing-send', 'pause')
  // By the keyboard: the row is one stop, and an arrow key chooses.
  await send.getByRole('radio', { name: 'When I stop talking' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(send).toHaveAttribute('data-hearing-send', 'say')
  await expect(send).toContainText('Nothing goes by itself')
  expect(await page.evaluate(() => localStorage.getItem('superglass.voice.send'))).toBe('say')
  await page.keyboard.press('Escape')

  await turnOn(page)
  await expect(hint(page)).toHaveText('Listening. Say “send it”, “scratch that” or “stop listening”.')
  await say(page, server, 'add a gate')
  await expect(sign(page).locator('.voice-sign__says')).toHaveText('Say “send it” to send.', { timeout: 20_000 })
  // Three times the breath after which it would have gone by itself.
  await page.waitForTimeout(4500)
  expect(server.asked).toEqual([])
  await expect(box(page)).toHaveValue('add a gate')

  await say(page, server, 'Send it.')
  await expect.poll(() => server.asked, { timeout: 20_000 }).toEqual(['add a gate'])
  expect(errors).toEqual([])
})

for (const size of [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
]) {
  test(`while presenting the sign's words take a room's size by the window's width and it carries the agent's answer; at a desk it is as it was (${size.width} x ${size.height})`, async ({ page }) => {
    const server = await standInServer(page)
    const errors = await openOnWorkspaceDiagram(page, size)
    await turnOn(page)
    // At a desk: the page's own largest size, whatever the window's width.
    expect(await sizeOf(page, '.voice-sign__state')).toBeLessThan(24)

    await page.evaluate(() => window.__app.runCommand('factory.present'))
    await expect(sign(page)).toHaveAttribute('data-voice-room', '')
    await say(page, server, 'add a gate after the builder')
    await expect(sign(page).locator('.voice-sign__words')).toHaveText('“add a gate after the builder”', { timeout: 20_000 })
    // The plate's own rule: 2.6 hundredths of the window's width, never under 28 px (33 px at 1280, 50 px at 1920).
    expect(await sizeOf(page, '.voice-sign__words')).toBeCloseTo(Math.max(28, Math.min(56, size.width * 0.026)), 0)
    expect(await sizeOf(page, '.voice-sign__state')).toBeGreaterThanOrEqual(24)
    // The chat is off the page before a room: the agent's line is read in the sign, at the head's size.
    await expect(sign(page).locator('[data-voice-agent]')).toHaveText(answerTo('add a gate after the builder'), { timeout: 30_000 })
    expect(await sizeOf(page, '[data-voice-agent]')).toBeGreaterThanOrEqual(24)
    // The sign is whole in the window.
    const placed = (await sign(page).boundingBox())!
    expect(placed.x).toBeGreaterThanOrEqual(0)
    expect(placed.x + placed.width).toBeLessThanOrEqual(size.width)
    expect(placed.y + placed.height).toBeLessThanOrEqual(size.height)
    expect(errors).toEqual([])
  })
}

/** The bar over a selection beside the sign: whether their boxes meet, how many controls the bar has, how many of them the pointer reaches, and where the bar stands. */
const barBesideSign = (page: Page) =>
  page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>('[data-testid="selection-toolbar"]')!
    const a = bar.getBoundingClientRect()
    const b = document.querySelector('[data-voice-sign], [data-voice-asking]')?.getBoundingClientRect()
    const controls = [...bar.querySelectorAll('button, input, select')].filter((control) => control.getClientRects().length > 0)
    const reached = controls.filter((control) => {
      const box = control.getBoundingClientRect()
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      return top !== null && control.contains(top)
    })
    return { meet: b !== undefined && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top, controls: controls.length, reached: reached.length, at: `${Math.round(a.x)},${Math.round(a.y)}` }
  })

/** Moves the view until a shape stands at a point of the page, whichever way the view counts a move. */
async function bringTo(page: Page, id: string, to: { x: number; y: number }): Promise<void> {
  for (const way of [1, -1]) {
    const at = await shapeOnPage(page, id)
    if (Math.abs(at.x - to.x) + Math.abs(at.y - to.y) < 4) return
    await page.evaluate(([dx, dy]) => window.__app.bridge.camera?.panBy(dx, dy, { animate: false }), [way * (to.x - at.x), way * (to.y - at.y)])
    await viewAtRest(page)
  }
}

/** Selects, by a real click, a shape or a connector that stands where the bar's own place over it lies on the sign's corner of the stage. */
async function selectUnderTheSign(page: Page, what: 'shape' | 'connector'): Promise<void> {
  const stage = (await page.getByTestId('stage').boundingBox())!
  const [from, to] = await page.evaluate(() => {
    const edge = Object.values(window.__app.useDoc.getState().doc.edges)[0] as { source: { nodeId: string }; target: { nodeId: string } }
    return [edge.source.nodeId, edge.target.nodeId]
  })
  await bringTo(page, from, { x: stage.x + 250, y: stage.y + 200 })
  const a = await shapeOnPage(page, from)
  const b = await shapeOnPage(page, to)
  for (const along of what === 'shape' ? [0] : [0.5, 0.4, 0.6, 0.3, 0.7]) {
    await page.mouse.click(a.x + (b.x - a.x) * along, a.y + (b.y - a.y) * along)
    const selection = await ui<{ nodeIds: string[]; edgeIds: string[] }>(page, 'selection')
    if ((what === 'shape' ? selection.nodeIds : selection.edgeIds).length === 1) break
  }
  await expect(page.getByTestId('selection-toolbar')).toHaveAttribute('data-placed', 'true')
  await viewAtRest(page)
}

for (const size of [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
]) {
  for (const what of ['shape', 'connector'] as const) {
    test(`at a desk the sign and the bar over a selected ${what} never lie on each other, with the marker on: the sign gives way, and the bar keeps every control within the pointer's reach and stands where it stood whatever the sign says, the side panel open and hidden (${size.width} x ${size.height})`, async ({ page }) => {
      await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
      const server = await standInServer(page)
      server.answers = false
      const errors = await openOnWorkspaceDiagram(page, size)
      await selectUnderTheSign(page, what)
      const alone = await barBesideSign(page)
      expect(alone.reached).toBe(alone.controls)
      /** The bar is whole, within reach and off the sign; answers where it stands. */
      const clear = async (): Promise<string> => {
        await expect.poll(async () => (await barBesideSign(page)).meet).toBe(false)
        const now = await barBesideSign(page)
        expect(now).toMatchObject({ meet: false, controls: alone.controls, reached: alone.controls })
        return now.at
      }

      // Nothing can hear: the fault's sign. The stage's room places the bar before a sign: the sign has given way, the bar has not moved.
      await press(page, '[data-voice-mic]')
      await expect(sign(page)).toBeVisible()
      const place = await clear()
      expect(place).toBe(alone.at)
      await sign(page).getByRole('button', { name: 'Close' }).click()
      await expect(sign(page)).toHaveCount(0)

      // The sentence before the browser's question, "Listening", the spoken words, the turn sent: one place.
      server.answers = true
      await press(page, '[data-voice-mic]')
      await expect(page.locator('[data-voice-asking]')).toBeVisible()
      expect(await clear()).toBe(place)
      await page.keyboard.press('Enter')
      await expect(page.locator('[data-voice-sign="on"] .voice-sign__state')).toHaveText('Listening')
      expect(await clear()).toBe(place)
      await say(page, server, 'add a gate after the builder')
      await expect(sign(page).locator('.voice-sign__words')).toHaveText('“add a gate after the builder”', { timeout: 20_000 })
      expect(await clear()).toBe(place)
      await expect.poll(() => server.asked.length, { timeout: 20_000 }).toBe(1)
      expect(await clear()).toBe(place)

      // The side panel hidden: the sign carries the agent's answer too, and the bar is whole and off it.
      await page.keyboard.press('Alt+\\')
      await say(page, server, 'and a queue')
      await expect(sign(page).locator('[data-voice-agent]')).toHaveText(answerTo('and a queue'), { timeout: 30_000 })
      await clear()
      expect(errors).toEqual([])
    })
  }
}

/** A box of the page, in whole pixels. */
type Box = [x: number, y: number, width: number, height: number]

/** What the sign was seen to be since `watchTheSign`: each thing once. */
interface Watched {
  /** Every box the sign has had in a frame. */
  boxes: Box[]
  /** Every part of the sign that reached out of its box in a frame, and the sign itself where it reached out of its place. */
  outside: string[]
  /** Every box its place has had in a frame, and every form: "whole" or "short". */
  places: Box[]
  forms: string[]
}

/**
 * What the sign has been since the last `watchTheSign`: looked at in every frame, because a sign that hops
 * does so between two looks a second apart.
 */
const signWatched = (page: Page) => page.evaluate(() => (window as unknown as { signWatched: Watched }).signWatched)

async function watchTheSign(page: Page): Promise<void> {
  await page.evaluate(() => {
    const watched: Watched = { boxes: [], outside: [], places: [], forms: [] }
    const holder = window as unknown as { signWatched: Watched }
    holder.signWatched = watched
    const boxOf = (element: Element): Box => {
      const at = element.getBoundingClientRect()
      return [Math.round(at.x), Math.round(at.y), Math.round(at.width), Math.round(at.height)]
    }
    const once = (seen: (Box | string)[], one: Box | string): void => {
      if (!seen.some((other) => String(other) === String(one))) seen.push(one)
    }
    const reachesOut = (inner: DOMRect, outer: DOMRect): boolean => inner.left < outer.left - 1 || inner.top < outer.top - 1 || inner.right > outer.right + 1 || inner.bottom > outer.bottom + 1
    const look = (): void => {
      if (holder.signWatched !== watched) return
      const sign = document.querySelector('[data-voice-sign]')
      const place = document.querySelector('.voice-place')
      if (place) {
        once(watched.places, boxOf(place))
        once(watched.forms, place.hasAttribute('data-voice-short') ? 'short' : 'whole')
      }
      if (sign) {
        const whole = sign.getBoundingClientRect()
        once(watched.boxes, boxOf(sign))
        if (place && reachesOut(whole, place.getBoundingClientRect())) once(watched.outside, 'the sign, out of its place')
        for (const part of sign.querySelectorAll('*')) {
          const at = part.getBoundingClientRect()
          if (at.width === 0 && at.height === 0) continue
          if (reachesOut(at, whole)) once(watched.outside, `${part.className || part.tagName}`)
        }
      }
      requestAnimationFrame(look)
    }
    look()
  })
}

/**
 * Waits until the sign's place has had one box and one form for thirty frames in a row and the room no longer
 * holds it for a rest: the room has placed it for what is on the stage now (a sign is asked afresh once the room
 * has rested after an event).
 */
const signAtRest = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        let was = ''
        let same = 0
        const look = (): void => {
          const place = document.querySelector('.voice-place')
          const at = place?.getBoundingClientRect()
          const now = at ? `${at.x},${at.y},${at.width},${at.height},${place?.hasAttribute('data-voice-short')}` : ''
          const room = (window.__app as unknown as { stageRoom: { places: ReadonlyMap<string, { stood: { unrested?: string } | null }> } | null }).stageRoom
          const waits = room?.places.get('voice-sign')?.stood?.unrested !== undefined
          same = now !== '' && now === was && !waits ? same + 1 : 0
          was = now
          if (same >= 30) done()
          else requestAnimationFrame(look)
        }
        look()
      }),
  )

/** Two frames of the page: what the last one painted has been watched. */
const twoFrames = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))

/** The shapes in sight whose pictures a thing of the page lies on, by the room's own reader. */
async function picturesUnder(page: Page, thing: Locator): Promise<string[]> {
  const box = (await thing.boundingBox())!
  const { shapes } = await readRoom(page)
  const meets = (other: { x: number; y: number; width: number; height: number }): boolean =>
    Math.min(box.x + box.width, other.x + other.width) - Math.max(box.x, other.x) > 0.5 && Math.min(box.y + box.height, other.y + other.height) - Math.max(box.y, other.y) > 0.5
  return shapes.filter((shape) => !shape.zone && meets(shape.box)).map((shape) => shape.name)
}

/** Where the shape at the drawing's upper left is drawn, and its id. */
async function upperLeftShape(page: Page): Promise<{ id: string; x: number; y: number }> {
  const id = await page.evaluate(() => {
    const shapes = Object.values(window.__app.useDoc.getState().doc.nodes) as { id: string; position: { x: number; y: number; z?: number } }[]
    const along = (shape: (typeof shapes)[number]): number => shape.position.x + (shape.position.z ?? shape.position.y)
    return shapes.reduce((first, shape) => (along(shape) < along(first) ? shape : first)).id
  })
  return { id, ...(await shapeOnPage(page, id)) }
}

/** Presses the shape at the drawing's upper left with the real pointer, takes the pointer away and waits for the room to have placed the sign for it. */
async function pressUpperLeft(page: Page): Promise<void> {
  const at = await upperLeftShape(page)
  await page.mouse.click(at.x, at.y)
  await expect(page.getByTestId('selection-toolbar')).toHaveAttribute('data-placed', 'true')
  await viewAtRest(page)
  await page.mouse.move(900, 600)
  await signAtRest(page)
}

async function hideTheSidePanel(page: Page): Promise<void> {
  // By the chord that also runs where a key types: after a press on the microphone a person who was writing has the keyboard in the message box again.
  await page.keyboard.press('ControlOrMeta+Alt+\\')
  await viewAtRest(page)
}

/** Everything the sign was seen to be since `watchTheSign` that a sign whose place is taken for its form must not be: a second place, a second form, anything of it out of its box or its place. */
async function movedOrChanged(page: Page): Promise<{ places: Box[]; forms: string[]; outside: string[] }> {
  await twoFrames(page)
  const { places, forms, outside } = await signWatched(page)
  const [first, ...others] = places
  return { places: others.filter((box) => box.some((side, index) => Math.abs(side - first[index]) > 1)), forms: forms.slice(1), outside }
}

const STILL = { places: [], forms: [], outside: [] }

test('the short sign is of one size, with one line that shows what was heard and what becomes of it, says “Listening” while the sign over the diagram says that the agent works, and keeps its place while words come and the agent answers: the side panel hidden, the shape at the upper left pressed, a sentence spoken, with the marker on (1280 x 720)', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
  const server = await standInServer(page)
  // The agent is held at work for a moment, so that what the sign shows meanwhile can be read.
  await page.route(
    (url) => /^\/api\/agent\/chats\/[^/]+\/events$/.test(url.pathname),
    async (route) => {
      await new Promise((done) => setTimeout(done, 3000))
      await route.fallback()
    },
  )
  const errors = await openOnWorkspaceDiagram(page)
  await turnOn(page)
  await hideTheSidePanel(page)
  await page.mouse.move(900, 600)
  await signAtRest(page)

  // The shape at the upper left takes its press beside the whole sign, and the sign gives way to it.
  const shape = await upperLeftShape(page)
  await pressUpperLeft(page)
  expect((await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds).toEqual([shape.id])

  // The room has stood the sign short beside the pressed shape: the head and one line, empty before a word is said.
  await expect(page.locator('.voice-place')).toHaveAttribute('data-voice-short', '', { timeout: 20_000 })
  await expect(sign(page).locator('.voice-sign__state')).toHaveText('Listening')
  const brief = sign(page).locator('.voice-sign__brief')
  const line = sign(page).locator('[data-voice-line]')
  await expect(line).toHaveText('')
  await watchTheSign(page)
  await twoFrames(page)
  const [atRest, ...moved] = (await signWatched(page)).boxes
  expect(moved).toEqual([])

  // Words come and go to the agent, the agent works and answers: a person reads each in the sign's line and its head's word.
  await say(page, server, 'add a gate after the builder')
  await expect(line).toHaveText('“add a gate after the builder”Sends in a moment.', { timeout: 20_000 })
  await expect(line).toHaveText('“add a gate after the builder”Sent', { timeout: 20_000 })
  // That the agent works is said once, by the sign over the diagram: the microphone's sign says what the microphone does.
  await expect(page.locator('[data-testid="agent-sign"]')).toHaveAttribute('data-state', 'working')
  await expect(brief).toHaveText('Listening')
  await expect.poll(() => server.asked.length, { timeout: 20_000 }).toBe(1)
  await expect(line).toHaveText(answerTo('add a gate after the builder'), { timeout: 30_000 })
  await expect(brief).toHaveText('Listening')
  await expect(sign(page).locator('[data-voice-agent]')).toHaveText(answerTo('add a gate after the builder'))
  // The line is in sight, a row of letters under the head and inside the sign.
  const [row, whole] = [(await line.boundingBox())!, (await sign(page).boundingBox())!]
  expect(row.height).toBeGreaterThan(15)
  expect(row.y + row.height).toBeLessThanOrEqual(whole.y + whole.height)

  // The sign has had ONE box in every frame, and nothing of it out of that box.
  await viewAtRest(page)
  await twoFrames(page)
  const after = await signWatched(page)
  expect(after.boxes.filter((box) => box.some((side, index) => Math.abs(side - atRest[index]) > 1))).toEqual([])
  expect(await movedOrChanged(page)).toEqual(STILL)
  await expect(page.locator('.voice-place')).toHaveAttribute('data-voice-short', '')
  expect(errors).toEqual([])
})

for (const road of ['hidden before the press', 'hidden after the press', 'open'] as const) {
  test(`the sign's place is taken for its form: one place and one form in every frame while two sentences come and the agent answers, and the sign on no shape's picture, with the marker on: the shape at the upper left pressed, the side panel ${road} (1440 x 820)`, async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
    await withReader(page)
    const server = await standInServer(page)
    const errors = await openOnWorkspaceDiagram(page, { width: 1440, height: 820 })
    await turnOn(page)
    if (road === 'hidden before the press') await hideTheSidePanel(page)
    await pressUpperLeft(page)
    if (road === 'hidden after the press') await hideTheSidePanel(page)
    await signAtRest(page)
    expect(await picturesUnder(page, sign(page))).toEqual([])

    await watchTheSign(page)
    for (const [said, words] of ['add a gate after the builder', 'and a queue'].entries()) {
      await say(page, server, words)
      await expect.poll(() => server.asked.length, { timeout: 20_000 }).toBe(said + 1)
      // The answer is read where a person reads it: in the chat, or in the sign where the chat is off the page.
      if (road === 'open') await expect(page.getByText(answerTo(words)).first()).toBeVisible({ timeout: 30_000 })
      else await expect(sign(page).locator('[data-voice-agent]')).toHaveText(answerTo(words), { timeout: 30_000 })
      await viewAtRest(page)
      expect(await picturesUnder(page, sign(page))).toEqual([])
    }
    expect(await movedOrChanged(page)).toEqual(STILL)
    expect(errors).toEqual([])
  })
}

test('a press on the canvas beside the whole sign, inside the place it keeps for its largest size, is the canvas’s and does not move the sign (1440 x 820)', async ({ page }) => {
  await standInServer(page)
  const errors = await openOnWorkspaceDiagram(page, { width: 1440, height: 820 })
  await turnOn(page)
  await page.mouse.move(900, 600)
  await signAtRest(page)
  const [kept, drawn] = [(await page.locator('.voice-place').boundingBox())!, (await sign(page).boundingBox())!]
  const beside = { x: drawn.x + drawn.width + 60, y: drawn.y + 40 }
  expect(beside.x).toBeLessThan(kept.x + kept.width)
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, beside)).toBe('CANVAS')

  await watchTheSign(page)
  await page.mouse.click(beside.x, beside.y)
  await page.mouse.move(900, 600)
  await viewAtRest(page)
  await signAtRest(page)
  expect(await movedOrChanged(page)).toEqual(STILL)
  expect(errors).toEqual([])
})

test('in the view "Phases" the sign has one place and one form in every frame while a sentence comes, with the phases’ window at its first place and moved by its top (1280 x 720)', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openOnWorkspaceDiagram(page, { width: 1280, height: 720 }, 'dark', 'ticket-in-three-phases')
  await turnOn(page)
  await page.getByRole('tab', { name: /^Phases/ }).click()
  await viewAtRest(page)
  /** A sentence said and answered, the sign watched from rest to rest. */
  const still = async (words: string, said: number): Promise<void> => {
    await page.mouse.move(900, 600)
    await signAtRest(page)
    await watchTheSign(page)
    await say(page, server, words)
    await expect.poll(() => server.asked.length, { timeout: 20_000 }).toBe(said)
    await expect(page.getByText(answerTo(words)).first()).toBeVisible({ timeout: 30_000 })
    await viewAtRest(page)
    expect(await movedOrChanged(page)).toEqual(STILL)
  }
  await still('add a gate after the builder', 1)

  const top = (await page.locator('[data-testid="phase-bar"] .k-window__title').first().boundingBox())!
  const stage = (await page.getByTestId('stage').boundingBox())!
  const from = { x: top.x + top.width / 2, y: top.y + top.height / 2 }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(stage.x + 190, stage.y + 70, { steps: 10 })
  await page.mouse.up()
  await viewAtRest(page)
  await still('and a queue', 2)
  expect(errors).toEqual([])
})

/**
 * Starts the list of the places THE ROOM gives the sign, answer by answer (in px of the stage, with the form):
 * what the sign takes, apart from where a frame of the page draws it.
 */
async function watchThePlacesTaken(page: Page): Promise<void> {
  await page.evaluate(() => {
    const taken: string[] = []
    const holder = window as unknown as { signTaken: string[] }
    holder.signTaken = taken
    const look = (): void => {
      if (holder.signTaken !== taken) return
      const room = (window.__app as unknown as { stageRoom: { places: ReadonlyMap<string, { box: { x: number; y: number }; size: number }> } | null }).stageRoom
      const place = room?.places.get('voice-sign')
      const now = place ? `${Math.round(place.box.x)},${Math.round(place.box.y)} ${place.size === 0 ? 'whole' : 'short'}` : ''
      if (now !== '' && taken[taken.length - 1] !== now) taken.push(now)
      requestAnimationFrame(look)
    }
    look()
  })
}

const placesTaken = (page: Page) => page.evaluate(() => (window as unknown as { signTaken: string[] }).signTaken)

/** The sign has taken one place at the most since `watchThePlacesTaken`, beside the one it stood at. */
async function onePlaceAtTheMost(page: Page): Promise<void> {
  const taken = await placesTaken(page)
  expect(taken.length - 1, `the sign's places: ${taken.join(' -> ')}`).toBeLessThanOrEqual(1)
}

/** Where the phases' window is taken: the middle of its top. */
async function windowsTop(page: Page): Promise<{ x: number; y: number }> {
  const top = (await page.locator('[data-testid="phase-bar"] .k-window__title').first().boundingBox())!
  return { x: top.x + top.width / 2, y: top.y + top.height / 2 }
}

/** The pointer away from the stage's things, and the sign as the room has it once the room has rested. */
async function atRestAgain(page: Page): Promise<void> {
  await viewAtRest(page)
  await page.mouse.move(900, 600)
  await signAtRest(page)
}

/**
 * The phases' window taken by its top and let go at a point, the pointer travelling as a hand's does. Answers the
 * places the sign took before the hand let go; `placesTaken` then holds those of the whole road.
 */
async function dragTheWindow(page: Page, to: { x: number; y: number }): Promise<string[]> {
  const from = await windowsTop(page)
  await page.mouse.move(from.x, from.y)
  await watchThePlacesTaken(page)
  await twoFrames(page)
  await page.mouse.down()
  for (let step = 1; step <= 10; step++) {
    await page.mouse.move(from.x + ((to.x - from.x) * step) / 10, from.y + ((to.y - from.y) * step) / 10, { steps: 3 })
    await twoFrames(page)
  }
  const whileDragged = await placesTaken(page)
  await page.mouse.up()
  await atRestAgain(page)
  return whileDragged
}

for (const size of [{ width: 1280, height: 720, wholeAtTheEnd: false }, { width: 1440, height: 820, wholeAtTheEnd: true }]) {
  test(`in the view "Phases" the sign takes no place while the phases’ window is dragged and one when it is let go, leaves the shapes once a clear place is in sight, and is on no shape when the window is put home: the window to the upper left, then to the lower right, then home by a double press (${size.width} x ${size.height})`, async ({ page }) => {
    await withReader(page)
    await standInServer(page)
    const errors = await openOnWorkspaceDiagram(page, size, 'dark', 'ticket-in-three-phases')
    await turnOn(page)
    await page.getByRole('tab', { name: /^Phases/ }).click()
    await atRestAgain(page)
    const place = page.locator('.voice-place')
    expect(await picturesUnder(page, sign(page))).toEqual([])

    // Zero places while a window is dragged, one at the drop.
    const stage = (await page.getByTestId('stage').boundingBox())!
    for (const to of [{ x: stage.x + 190, y: stage.y + 70 }, { x: stage.x + stage.width - 340, y: stage.y + stage.height - 150 }]) {
      expect(await dragTheWindow(page, to)).toHaveLength(1)
      await onePlaceAtTheMost(page)
    }
    // The window lies at the lower right and the stage's upper left is clear: the sign is on no shape, whole where its
    // whole form has a place and short where it has none. Since the row of the diagrams' tabs took 30 px of the stage
    // the drawing is framed smaller: at 1440 x 820 the place of the whole sign (460 x 171) is now clear, and at
    // 1280 x 720 it would lie on the row of shapes under it by 1 px (before the row it was the other way round).
    expect(await picturesUnder(page, sign(page))).toEqual([])
    if (size.wholeAtTheEnd) {
      await expect(place).not.toHaveAttribute('data-voice-short', '')
      expect(await picturesUnder(page, place)).toEqual([])
    } else await expect(place).toHaveAttribute('data-voice-short', '')

    const top = await windowsTop(page)
    await watchThePlacesTaken(page)
    await page.mouse.dblclick(top.x, top.y)
    await atRestAgain(page)
    expect(await picturesUnder(page, sign(page))).toEqual([])
    await onePlaceAtTheMost(page)
    expect(errors).toEqual([])
  })
}

/**
 * Starts the list of what the room says of the sign while it keeps its place, answer by answer: whether it rests
 * or is kept, the read things that lie on it, and whether the page has cut it there (`rests::`,
 * `kept:phases-window-moved:cut`).
 */
async function watchWhatLiesOnTheSign(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: string[] = []
    const holder = window as unknown as { signUnder: string[] }
    holder.signUnder = seen
    const look = (): void => {
      if (holder.signUnder !== seen) return
      const room = (window.__app as unknown as { stageRoom: { places: ReadonlyMap<string, { stood: { unrested?: string; under?: readonly { id: string }[] } | null }> } | null }).stageRoom
      const stood = room?.places.get('voice-sign')?.stood
      const cut = document.querySelector<HTMLElement>('.voice-place')?.style.clipPath ? 'cut' : ''
      const now = `${stood?.unrested ?? 'rests'}:${(stood?.under ?? []).map((thing) => thing.id).join(' ')}:${cut}`
      if (seen[seen.length - 1] !== now) seen.push(now)
      requestAnimationFrame(look)
    }
    look()
  })
}

const whatLayOnTheSign = (page: Page) => page.evaluate(() => (window as unknown as { signUnder: string[] }).signUnder)

/** The phases' window taken by its top, carried `by` px as a hand carries it, and still in the hand. */
async function carryTheWindow(page: Page, by: { x: number; y: number }): Promise<void> {
  const from = await windowsTop(page)
  await page.mouse.move(from.x, from.y, { steps: 4 })
  await page.mouse.down()
  for (let step = 1; step <= 8; step++) await page.mouse.move(from.x + (by.x * step) / 8, from.y + (by.y * step) / 8, { steps: 3 })
}

/** The pointer pressed and let go at a point so many ms after a moment (`since`: a reading of `Date.now()`), having travelled there before. */
async function pressAfter(page: Page, at: { x: number; y: number }, since: number, ms: number): Promise<void> {
  await page.mouse.move(at.x, at.y, { steps: 4 })
  await page.waitForTimeout(Math.max(0, ms - (Date.now() - since)))
  await page.mouse.down()
  await page.mouse.up()
}

const phasesWindow = (page: Page) => page.locator('[data-testid="phase-bar"]')

/**
 * A window dropped on the sign: for about a second after
 * the phases' window is dropped where the sign stands, the sign keeps its place (it is asked afresh when the room
 * rests). In that second the window's buttons are the window's: the sign is cut where the window covers it.
 */
for (const road of [
  { drop: 'dragged straight down by 80 px', phase: 'Today', after: 300 },
  { drop: 'dragged straight down by 80 px', phase: 'Today', after: 600 },
  { drop: 'dragged straight down by 80 px', phase: 'Today', after: 1000 },
  { drop: 'dropped on the sign', phase: 'Scale', after: 200 },
]) {
  test(`a press on the phases’ window right after its drop on the sign is the window’s and the microphone stays on: the window ${road.drop}, "${road.phase}" pressed ${road.after} ms after the drop (1280 x 720)`, async ({ page }) => {
    await standInServer(page)
    const errors = await openOnWorkspaceDiagram(page, { width: 1280, height: 720 }, 'dark', 'ticket-in-three-phases')
    await turnOn(page)
    await page.getByRole('tab', { name: /^Phases/ }).click()
    await atRestAgain(page)
    const signs = (await sign(page).boundingBox())!
    const first = (await phasesWindow(page).boundingBox())!
    const by = road.drop === 'dropped on the sign' ? { x: signs.x - 4 - first.x, y: signs.y - 20 - first.y } : { x: 0, y: 80 }
    const button = (await phasesWindow(page).locator('[role="radio"]').filter({ hasText: road.phase }).first().boundingBox())!
    // Where the button will lie once the window is dropped, and of that the part the sign stands on: its middle is pressed.
    const left = Math.max(button.x + by.x, signs.x)
    const right = Math.min(button.x + by.x + button.width, signs.x + signs.width)
    const top = Math.max(button.y + by.y, signs.y)
    const bottom = Math.min(button.y + by.y + button.height, signs.y + signs.height)
    expect([right - left, bottom - top].every((px) => px >= 8), `"${road.phase}" comes to lie under the sign: ${right - left} x ${bottom - top} px of it`).toBe(true)

    await watchWhatLiesOnTheSign(page)
    await carryTheWindow(page, by)
    await page.mouse.up()
    await pressAfter(page, { x: (left + right) / 2, y: (top + bottom) / 2 }, Date.now(), road.after)

    await expect(phasesWindow(page).locator('[role="radio"][aria-checked="true"]')).toHaveText(road.phase)
    await expect(sign(page)).toHaveAttribute('data-voice-sign', 'on')
    await expect(page.locator('[data-voice-mic]')).toHaveAttribute('aria-pressed', 'true')
    expect((await microphone(page)).open).toBe(1)
    // The room said that the window lay on the kept sign, and the page cut the sign there; at rest nothing is cut.
    expect(await whatLayOnTheSign(page)).toContain('kept:phases-window-moved:cut')
    await atRestAgain(page)
    expect(await page.locator('.voice-place').evaluate((place: HTMLElement) => place.style.clipPath)).toBe('')
    expect(errors).toEqual([])
  })
}

test('"Stop listening" takes its press while a sentence is being said and the room moves, with nothing on the sign: the phases’ window dropped beside the sign, the button pressed 200 ms after (1280 x 720)', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openOnWorkspaceDiagram(page, { width: 1280, height: 720 }, 'dark', 'ticket-in-three-phases')
  await turnOn(page)
  await page.getByRole('tab', { name: /^Phases/ }).click()
  await atRestAgain(page)
  const stop = (await sign(page).locator('[data-voice-stop]').boundingBox())!

  await watchWhatLiesOnTheSign(page)
  await carryTheWindow(page, { x: 330, y: 0 })
  await say(page, server, 'add a gate after the builder')
  await expect(sign(page)).toContainText('add a gate after the builder', { timeout: 20_000 })
  await page.mouse.up()
  await pressAfter(page, { x: stop.x + stop.width / 2, y: stop.y + stop.height / 2 }, Date.now(), 200)

  await expect(sign(page)).toHaveCount(0)
  await expect(page.locator('[data-voice-mic]')).toHaveAttribute('aria-pressed', 'false')
  expect((await microphone(page)).open).toBe(0)
  // The sign kept its place while the window moved, nothing lay on it and nothing of it was cut.
  const seen = await whatLayOnTheSign(page)
  expect(seen).toContain('kept::')
  expect(seen.filter((one) => one !== 'kept::' && one !== 'rests::')).toEqual([])
  await noRealRecogniser(page)
  expect(errors).toEqual([])
})

/**
 * A point of the empty canvas inside a box, under where the tools of a shape pressed above it stand: the first of a
 * row of points along the box's foot over which the pointer lights no shape and no connector. Found with the
 * pointer and not typed: where a connector runs depends on how the stage frames the drawing.
 */
async function emptyCanvasIn(page: Page, box: { x: number; y: number; width: number; height: number }): Promise<{ x: number; y: number }> {
  const y = box.y + box.height - 30
  for (let x = box.x + 30; x <= box.x + box.width - 30; x += 40) {
    await page.mouse.move(x, y, { steps: 2 })
    await twoFrames(page)
    const empty = await page.evaluate(
      (at) => {
        const { hoveredNodeId, hoveredEdgeId } = window.__app.useUI.getState()
        return document.elementFromPoint(at.x, at.y)?.tagName === 'CANVAS' && hoveredNodeId === null && hoveredEdgeId === null
      },
      { x, y },
    )
    if (empty) return { x, y }
  }
  throw new Error('No point along the foot of the place the whole sign had is empty canvas.')
}

test('with nothing selected again the sign is whole again where it stood, in one move: a shape pressed (one place taken for it), then the empty canvas where the whole sign was, the side panel hidden (1440 x 820)', async ({ page }) => {
  await withReader(page)
  await standInServer(page)
  const errors = await openOnWorkspaceDiagram(page, { width: 1440, height: 820 })
  await turnOn(page)
  await hideTheSidePanel(page)
  await atRestAgain(page)
  const place = page.locator('.voice-place')
  await expect(place).not.toHaveAttribute('data-voice-short', '')
  const whole = (await place.boundingBox())!

  // A selection is an event of the stage: the sign gives way to it once, with no place between.
  await watchThePlacesTaken(page)
  await pressUpperLeft(page)
  await expect(place).toHaveAttribute('data-voice-short', '', { timeout: 20_000 })
  await signAtRest(page)
  await onePlaceAtTheMost(page)

  // Let go by a press on the empty canvas, inside the place the whole sign had: it never arrives under the hand, and comes back when the hand has left.
  const beside = await emptyCanvasIn(page, whole)
  await watchThePlacesTaken(page)
  await page.mouse.click(beside.x, beside.y)
  await atRestAgain(page)
  expect(await ui<{ nodeIds: string[]; edgeIds: string[] }>(page, 'selection')).toMatchObject({ nodeIds: [], edgeIds: [] })
  await expect(place).not.toHaveAttribute('data-voice-short', '', { timeout: 20_000 })
  await expect.poll(() => place.boundingBox()).toEqual(whole)
  await signAtRest(page)
  await onePlaceAtTheMost(page)
  expect(await picturesUnder(page, place)).toEqual([])
  expect(errors).toEqual([])
})

/**
 * Starts the list of every word the room gives the sign's place for what it was given (`data-room-gave`), write by
 * write: also what a pass between two frames wrote, which no frame of the page shows.
 */
async function watchWhatTheSignWasGiven(page: Page): Promise<void> {
  await page.evaluate(() => {
    const place = document.querySelector<HTMLElement>('.voice-place')!
    const given: string[] = [place.dataset.roomGave ?? 'no word']
    ;(window as unknown as { signGiven: string[] }).signGiven = given
    new MutationObserver(() => given.push(place.dataset.roomGave ?? 'no word')).observe(place, { attributes: true, attributeFilter: ['data-room-gave'] })
  })
}

/**
 * THE ROOM NEVER HIDES THE SIGN. The road on which it did, for one pass: the microphone
 * turned on through the sentence before the browser's question, a shape pressed inside a diagram in 3D, then one
 * notch of the wheel: the links' plates move, the tools of the selection are sent onto the sign's place and the
 * sign must give way at once. The room then held the SENTENCE's short size for the sign (one line, wider than
 * any stage: the sign that followed it was never measured anew), found no place and said `hide`, and the page
 * stood the sign at the stage's corner for that pass. Held here by what the room is told and by every word it
 * writes on the sign's place, so a pass between two frames counts as well.
 */
test('the room never hides the sign: it holds the short sign’s own size from the moment the sign follows the sentence before the browser’s question, and at a notch of the wheel with a shape pressed inside a diagram the sign goes short where it has room, never to the corner (3D, 1280 x 750)', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
  await withReader(page)
  await standInServer(page)
  await madeMicrophone(page)
  // A window of 1280 x 750: the stage is then the 932 x 614 this road was found on. Since the row of the diagrams' tabs
  // took 30 px of the stage, at 1280 x 720 the whole sign has no clear place beside the tools of "Handoff": it is
  // short before the notch, and nothing has to give way at it.
  const errors = await openOnWorkspaceDiagram(page, { width: 1280, height: 750 }, 'dark', 'ai-software-factory')
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('3d'))
  await settled(page)
  await goInside(page, 'Coding agent')
  const [shape] = picked(await readRoom(page), { name: 'Handoff' })
  await page.mouse.click(shape.middle.x, shape.middle.y)
  await turnOn(page)
  await page.mouse.move(shape.middle.x + 200, shape.middle.y + 160)
  await viewAtRest(page)
  await signAtRest(page)

  const told = await page.evaluate(() => {
    const room = (window.__app as unknown as { stageRoom: { input: { stage: { width: number }; things: { id: string; sizes: { width: number; height: number }[] }[] } } }).stageRoom
    return { stage: room.input.stage.width, sizes: room.input.things.find((thing) => thing.id === 'voice-sign')!.sizes }
  })
  const place = page.locator('.voice-place')
  expect(await place.getAttribute('data-voice-short'), 'the sign stands whole before the notch').toBeNull()
  const [whole, short] = told.sizes
  // Soft: where the room holds another size, what it then writes at the notch is said too.
  expect.soft(short.width, `the short size the room holds for the sign (${short.width} x ${short.height}) on a stage ${told.stage} px wide`).toBeLessThan(whole.width)
  expect.soft(short.height).toBeLessThan(whole.height)

  await watchWhatTheSignWasGiven(page)
  await watchThePlacesTaken(page)
  await page.mouse.wheel(0, -120)
  await expect(place).toHaveAttribute('data-voice-short', '')
  await viewAtRest(page)
  await signAtRest(page)
  const given = await page.evaluate(() => (window as unknown as { signGiven: string[] }).signGiven)
  expect(given, `what the room gave the sign, write by write: ${given.join(' -> ')}`).not.toContain('hide')
  const taken = await placesTaken(page)
  expect(taken.filter((one) => one.startsWith('12,12 ')), `the sign's places: ${taken.join(' -> ')}`).toEqual([])
  const box = (await place.boundingBox())!
  expect([Math.round(box.width), Math.round(box.height)]).toEqual([short.width, short.height])
  expect(errors).toEqual([])
})

test('the sign of nothing that can hear stays, with the side panel hidden too, until Esc closes it; the menu Agent opens "How the app hears…"', async ({ page }) => {
  const server = await standInServer(page)
  server.answers = false
  const errors = await openOnWorkspaceDiagram(page)
  await press(page, '[data-voice-mic]')
  await expect(sign(page)).toContainText('Nothing can hear yet')
  await hideTheSidePanel(page)
  // Longer than any message stays: with the side panel hidden the sign alone says why the microphone did not come on.
  await page.waitForTimeout(8000)
  await expect(sign(page)).toContainText('Nothing can hear yet')
  await page.keyboard.press('Escape')
  await expect(sign(page)).toHaveCount(0)

  await page.getByRole('menubar').getByRole('menuitem', { name: 'Agent', exact: true }).click()
  await page.getByRole('menuitem', { name: 'How the app hears…' }).click()
  await expect(rows(page)).toHaveAttribute('data-hearing', 'no-answer')
  expect(errors).toEqual([])
})

const PLAIN: OpensIn = { app: 'basic', shell: 'full' }
const SIMPLE_AND_PLAIN: OpensIn = { app: 'basic', shell: 'lean' }
const SIZE = { width: 1280, height: 720 }
const SAID = 'add a gate after the builder'

/** The commands of talking that the list of commands has, by their ids. */
const commandsOfTalking = (page: Page) => page.evaluate(() => (window.__app.allCommands() as Array<{ id: string }>).flatMap((command) => (command.id.startsWith('voice.') ? [command.id] : [])))

/** The rows of the two commands of talking in the menu that is open; a row that leads to the menu Agent is pressed first. */
async function bothRowsOfTheMenu(page: Page): Promise<void> {
  const row = (command: string) => page.locator(`.k-menu__item[data-menu-command="${command}"]`)
  const leads = page.locator('.k-menu__item[data-menu-command~="voice.listen"]:not([data-menu-command="voice.listen"])')
  if ((await row('voice.listen').count()) === 0) await leads.first().click()
  await expect(row('voice.listen').locator('.k-menu__label')).toHaveText('Talk to the agent')
  await expect(row('voice.hearing').locator('.k-menu__label')).toHaveText('How the app hears…')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
}

/** The chat's foot: the hint, the microphone and Send, the row they stand in and the chat they must stay inside, each as left, top, right, bottom. */
const footOfTheChat = (page: Page) =>
  page.locator('.agent__composer').evaluate((composer) => {
    const sides = (element: Element): number[] => {
      const b = element.getBoundingClientRect()
      return [b.left, b.top, b.right, b.bottom].map((v) => Math.round(v * 100) / 100)
    }
    return { chat: sides(composer), hint: sides(composer.querySelector('#agent-composer-hint')!), mic: sides(composer.querySelector('[data-voice-mic]')!), send: sides(composer.querySelector('[data-agent-send]')!), wide: window.innerWidth }
  })

/** Whether two boxes lie on each other. */
const meet = (a: number[], b: number[]): boolean => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]

/** Whether the sign is whole in sight (nothing lies over the middle of any of its edges), and on how many parts of Basic's flow bar it lies. */
const signBesideTheFlowBar = (page: Page) =>
  page.evaluate(() => {
    const place = document.querySelector('[data-voice-sign]')!
    const sign = place.getBoundingClientRect()
    const across = (sign.left + sign.right) / 2
    const down = (sign.top + sign.bottom) / 2
    const edges = [
      [sign.left + 3, down],
      [sign.right - 3, down],
      [across, sign.top + 3],
      [across, sign.bottom - 3],
    ]
    const parts = [...document.querySelectorAll('.flowbar__bar, .flowbar__readout')].map((part) => part.getBoundingClientRect())
    return {
      whole: sign.width > 0 && edges.every(([x, y]) => place.contains(document.elementFromPoint(x, y))),
      bars: parts.length > 0,
      onTheBar: parts.filter((part) => part.left < sign.right && part.right > sign.left && part.top < sign.bottom && part.bottom > sign.top).length,
    }
  })

test('on a plain diagram the microphone stands before Send and a spoken sentence goes as the message a person would have typed; the list of commands and the menu Agent have both commands', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openOnWorkspaceDiagram(page, SIZE, 'dark', undefined, PLAIN)
  expect(await ui<string>(page, 'appMode')).toBe('basic')
  // The button stands before Send in its row, and the two are whole in the chat.
  const foot = await footOfTheChat(page)
  expect(foot.mic[2], 'the microphone ends before Send begins').toBeLessThanOrEqual(foot.send[0])
  expect(meet(foot.mic, foot.hint) || meet(foot.send, foot.hint), 'neither lies on the hint').toBe(false)

  // The sentence before the browser's question, "Go on" by its key, the sign.
  expect((await microphone(page)).calls).toBe(0)
  await turnOn(page)
  await expect(page.locator('[data-voice-mic]')).toHaveAttribute('aria-pressed', 'true')
  await signAtRest(page)
  expect(await signBesideTheFlowBar(page)).toEqual({ whole: true, bars: true, onTheBar: 0 })

  // One sentence goes once, word for word, and the agent answers in the chat.
  await say(page, server, SAID)
  await expect.poll(() => server.asked, { timeout: 30_000 }).toEqual([SAID])
  await expect(page.locator('[data-agent-turn] .agent__said-text').last()).toHaveText(SAID)
  await expect(page.locator('[data-agent-turn] .agent__answer').last()).toContainText(answerTo(SAID), { timeout: 20_000 })
  await say(page, server, 'Stop listening.')
  await expect(sign(page)).toHaveCount(0, { timeout: 20_000 })
  expect(await microphone(page)).toEqual({ calls: 1, open: 0 })
  expect(server.asked).toHaveLength(1)

  expect(await commandsOfTalking(page)).toEqual(['voice.listen', 'voice.hearing', 'voice.aloud', 'voice.choose', 'voice.answerOnce', 'voice.answerOnce.cartesia'])
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Agent', exact: true }).click()
  await bothRowsOfTheMenu(page)
  await noRealRecogniser(page)
  expect(errors).toEqual([])
})

test('in the simple interface on a plain diagram the chat has its microphone: a spoken sentence stands in the sign and in the box and is sent; the microphone stays on to AI factory and back', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openOnWorkspaceDiagram(page, SIZE, 'dark', undefined, SIMPLE_AND_PLAIN)
  expect(await ui<string>(page, 'appMode')).toBe('basic')
  await turnOn(page)
  await say(page, server, SAID)
  await page.waitForFunction(
    (said) => document.querySelector('[data-voice-sign] .voice-sign__words')?.textContent === `“${said}”` && document.querySelector<HTMLTextAreaElement>('[data-agent-message]')?.value === said,
    SAID,
    { timeout: 30_000 },
  )
  await expect.poll(() => server.asked, { timeout: 20_000 }).toEqual([SAID])

  // To AI factory and back by the top line: the sign says "Listening" through each, and the one track stays open.
  const interfaces = page.getByRole('tablist', { name: ROW_OF_INTERFACES, exact: true })
  for (const [name, app] of [[AI_FACTORY, 'factory'], [BASIC, 'basic']] as const) {
    await interfaces.getByRole('tab', { name, exact: true }).click()
    await expect.poll(() => ui<string>(page, 'appMode')).toBe(app)
    await expect(sign(page).locator('.voice-sign__state')).toHaveText('Listening')
    expect(await microphone(page)).toEqual({ calls: 1, open: 1 })
  }
  // What is said next goes into the same chat.
  await expect(box(page)).toBeVisible()
  await say(page, server, 'name it review')
  await expect.poll(() => server.asked, { timeout: 30_000 }).toEqual([SAID, 'name it review'])
  await expect(page.locator('[data-agent-turn] .agent__said-text')).toHaveText([SAID, 'name it review'])

  await page.locator('[data-testid="lean-top"]').getByRole('button', { name: MENU, exact: true }).click()
  await bothRowsOfTheMenu(page)
  await noRealRecogniser(page)
  expect(errors).toEqual([])
})

test('in the simple interface on a plain diagram where nothing can hear, a press asks for no microphone: the sentence under the box and the sign say why, and How the app hears opens the dialog', async ({ page }) => {
  const server = await standInServer(page)
  server.answers = false
  const errors = await openOnWorkspaceDiagram(page, SIZE, 'dark', undefined, SIMPLE_AND_PLAIN)
  await press(page, '[data-voice-mic]')
  await expect(sign(page)).toContainText('Nothing can hear yet')
  await expect(page.locator('.voice-fault [data-voice-fault]')).toContainText('Nothing can hear yet')
  await expect(page.locator('[data-voice-asking]')).toHaveCount(0)
  expect((await microphone(page)).calls).toBe(0)
  // The button of the sign opens the dialog, and the sentence leaves the sign and the box.
  await press(page, '[data-voice-sign] [data-voice-hearing]')
  await expect(rows(page)).toHaveAttribute('data-hearing', 'no-answer')
  await expect(sign(page)).toHaveCount(0)
  await expect(page.locator('.voice-fault')).toHaveCount(0)
  expect(server.asked).toEqual([])
  await noRealRecogniser(page)
  expect(errors).toEqual([])
})

for (const opensIn of [PLAIN, SIMPLE_AND_PLAIN, { app: 'factory', shell: 'full' }, { app: 'factory', shell: 'lean' }] satisfies OpensIn[]) {
  test(`at 1,024 px wide and the largest text the microphone and Send stand whole inside the chat, on neither each other nor the hint (${opensIn.app}, ${opensIn.shell})`, async ({ page }) => {
    await standInServer(page)
    await page.addInitScript(() => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step: '150' })))
    const errors = await openOnWorkspaceDiagram(page, { width: 1024, height: 768 }, 'dark', undefined, opensIn)
    await page.evaluate(() => document.fonts.ready)
    await viewAtRest(page)
    const foot = await footOfTheChat(page)
    for (const [name, part] of [['the microphone', foot.mic], ['Send', foot.send]] as const) {
      expect(part[0], `${name} begins inside the chat`).toBeGreaterThanOrEqual(foot.chat[0])
      expect(part[2], `${name} ends inside the chat`).toBeLessThanOrEqual(Math.min(foot.chat[2], foot.wide))
      expect(part[2] - part[0], `${name} has its width`).toBeGreaterThanOrEqual(24)
      expect(meet(part, foot.hint), `${name} lies on the hint`).toBe(false)
    }
    expect(meet(foot.mic, foot.send), 'the microphone lies on Send').toBe(false)
    await viewAtRest(page)
    expect(await footOfTheChat(page), 'read twice the same').toEqual(foot)
    expect(errors).toEqual([])
  })
}

/** The sign stands in plain sight: it is the top thing at its own middle. */
/** From here on the browser says that it allows the microphone, as it does once a person has answered its question: the made microphone asks none. */
const allowTheMicrophone = (page: Page): Promise<void> => page.context().grantPermissions(['microphone'])

const signOnTop = (page: Page) =>
  page.evaluate(() => {
    const sign = document.querySelector('[data-voice-sign]')
    const at = sign?.getBoundingClientRect()
    return at !== undefined && document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2)?.closest('[data-voice-sign]') === sign
  })

for (const opensIn of [PLAIN, SIMPLE_AND_PLAIN, { app: 'factory', shell: 'full' }, { app: 'factory', shell: 'lean' }] satisfies OpensIn[]) {
  // The dialog is Settings: after the list of commands alone the app listens again by itself (the next cases). In one of the four the microphone goes on by keys alone.
  const byKeys = opensIn.app === 'factory' && opensIn.shell === 'full'
  test(`a dialog that opens while the app listens ends the listening: no track is open and nothing reaches hearing while it stands, the sign says why once, nothing goes on when the dialog closes, and a press on the microphone goes on (${opensIn.app}, ${opensIn.shell}: Settings, then ${byKeys ? 'the command by keys' : 'the button'})`, async ({ page }) => {
    const server = await standInServer(page)
    const errors = await openOnWorkspaceDiagram(page, SIZE, 'dark', undefined, opensIn)
    const paused = async (): Promise<void> => {
      await expect(sign(page)).toHaveAttribute('data-voice-sign', 'paused')
      await expect(sign(page).locator('.voice-sign__state')).toHaveText('Paused: press the microphone to go on')
      await expect(sign(page).locator('[role="status"] p')).toHaveText(['It paused: a dialog opened.'])
    }

    // The microphone on, one sentence said and sent, the agent's answer read.
    await turnOn(page)
    await say(page, server, SAID)
    await expect.poll(() => server.asked, { timeout: 30_000 }).toEqual([SAID])
    await expect(page.locator('[data-agent-turn] .agent__answer').last()).toContainText(answerTo(SAID), { timeout: 20_000 })
    const heard = server.stretches.length
    expect(await microphone(page)).toEqual({ calls: 1, open: 1 })

    // The dialog by its key: every track is closed, the button is unlit and the sign of a pause says why.
    await page.keyboard.press('ControlOrMeta+,')
    await expect(page.locator('.k-dialog')).toBeVisible()
    await expect.poll(() => microphone(page)).toEqual({ calls: 1, open: 0 })
    await expect(page.locator('[data-voice-mic]')).toHaveAttribute('aria-pressed', 'false')
    await paused()
    // A voice in the room while the dialog stands: the tone alone, with no words for the recogniser.
    await page.evaluate(() => (window as unknown as { __mic: { say(ms: number): void } }).__mic.say(1200))

    // The dialog has gone: the sign says the same in plain sight, and nothing went on by itself.
    await page.keyboard.press('Escape')
    await expect(page.locator('.k-dialog')).toHaveCount(0)
    await paused()
    await expect.poll(() => signOnTop(page)).toBe(true)
    expect(await microphone(page)).toEqual({ calls: 1, open: 0 })

    // One press goes on, by the button or by the command: "Listening" comes with no sentence before it.
    if (byKeys) {
      await page.keyboard.press('ControlOrMeta+k')
      await page.keyboard.type('talk to the agent')
      await page.keyboard.press('Enter')
    } else await press(page, '[data-voice-mic]')
    await expect(page.locator('[data-voice-sign="on"] .voice-sign__state')).toHaveText('Listening')
    await expect(page.locator('[data-voice-asking]')).toHaveCount(0)
    await expect(sign(page).locator('[role="status"] p')).toHaveCount(0)

    // The counts say the rest: the tone under the dialog reached nothing, the next sentence is heard and sent.
    await say(page, server, 'name it review')
    await expect.poll(() => server.asked, { timeout: 30_000 }).toEqual([SAID, 'name it review'])
    expect(server.stretches).toHaveLength(heard + 1)
    expect(await microphone(page)).toEqual({ calls: 2, open: 1 })
    await noRealRecogniser(page)
    expect(errors).toEqual([])
  })
}

for (const opensIn of [PLAIN, SIMPLE_AND_PLAIN, { app: 'factory', shell: 'full' }, { app: 'factory', shell: 'lean' }] satisfies OpensIn[]) {
  // In one of the four every row is chosen by a click of the pointer, which runs it a moment after the list has closed; in another the list also comes by the slash.
  const byClick = opensIn === SIMPLE_AND_PLAIN
  const bySlash = opensIn.app === 'factory' && opensIn.shell === 'full'
  test(`the list of commands that opens while the app listens pauses it and the app listens again by itself when the list has closed; a row that opens a dialog does not go on, and the row Talk to the agent is ticked and turns the microphone off (${opensIn.app}, ${opensIn.shell}: rows by ${byClick ? 'a click' : 'Enter'}${bySlash ? ', the list by the slash too' : ''})`, async ({ page }) => {
    const server = await standInServer(page)
    const errors = await openOnWorkspaceDiagram(page, SIZE, 'dark', undefined, opensIn)
    const list = async (words = '', key = 'ControlOrMeta+k'): Promise<void> => {
      await page.keyboard.press(key)
      await expect(page.locator('.k-dialog')).toBeVisible()
      await page.keyboard.type(words)
    }
    /** Runs the lit row of the list: by Enter, or by the pointer. */
    const choose = (): Promise<void> => (byClick ? press(page, '.palette__row.is-active') : page.keyboard.press('Enter'))
    const held = async (): Promise<void> => {
      await expect(sign(page)).toHaveAttribute('data-voice-sign', 'paused')
      await expect(sign(page).locator('.voice-sign__state')).toHaveText('Paused')
      await expect(sign(page).locator('[role="status"] p')).toHaveText(['It goes on when the list closes.'])
      await expect(sign(page).locator('.voice-sign__dot')).toHaveCount(0)
    }
    const listens = async (): Promise<void> => {
      await expect(page.locator('.k-dialog')).toHaveCount(0)
      await expect(page.locator('[data-voice-sign="on"] .voice-sign__state')).toHaveText('Listening')
      await expect(page.locator('[data-voice-asking]')).toHaveCount(0)
    }
    const pausedByADialog = async (): Promise<void> => {
      await expect(sign(page).locator('.voice-sign__state')).toHaveText('Paused: press the microphone to go on')
      await expect(sign(page).locator('[role="status"] p')).toHaveText(['It paused: a dialog opened.'])
    }

    // The microphone on and allowed by the browser, one sentence said and sent, the agent's answer read.
    await turnOn(page)
    await allowTheMicrophone(page)
    await say(page, server, SAID)
    await expect.poll(() => server.asked, { timeout: 30_000 }).toEqual([SAID])
    await expect(page.locator('[data-agent-turn] .agent__answer').last()).toContainText(answerTo(SAID), { timeout: 20_000 })
    const heard = server.stretches.length
    let calls = 1
    expect(await microphone(page)).toEqual({ calls, open: 1 })

    // The list by its key: every track is closed, the sign says a pause that will end, and the row is ticked: a turn would turn the microphone off.
    await list('talk to the agent')
    await expect.poll(() => microphone(page)).toEqual({ calls, open: 0 })
    await expect(page.locator('[data-voice-mic]')).toHaveAttribute('aria-pressed', 'false')
    await held()
    await expect(page.locator('.palette__row[data-command="voice.listen"] .palette__lead svg')).toHaveCount(1)
    // A voice in the room while the list stands: the tone alone, with no words for the recogniser.
    await page.evaluate(() => (window as unknown as { __mic: { say(ms: number): void } }).__mic.say(1200))

    // Esc: the app listens again with no press and no sentence before the browser's question.
    await page.keyboard.press('Escape')
    await listens()
    await expect(sign(page).locator('[role="status"] p')).toHaveCount(0)
    await expect.poll(() => microphone(page)).toEqual({ calls: (calls += 1), open: 1 })
    // The tone under the list reached nothing; the next sentence is heard and sent.
    await say(page, server, 'name it review')
    await expect.poll(() => server.asked, { timeout: 30_000 }).toEqual([SAID, 'name it review'])
    expect(server.stretches).toHaveLength(heard + 1)
    await expect(page.locator('[data-agent-turn] .agent__answer').last()).toContainText(answerTo('name it review'), { timeout: 20_000 })

    if (bySlash) {
      // From the message box Esc goes back to the drawing, where the slash opens the list.
      await box(page).click()
      await page.keyboard.press('Escape')
      await list('', '/')
      await expect.poll(() => microphone(page)).toEqual({ calls, open: 0 })
      await held()
      await page.keyboard.press('Escape')
      await listens()
      await expect.poll(() => microphone(page)).toEqual({ calls: (calls += 1), open: 1 })
    }

    // A row that opens no dialog: it runs, and the app listens again.
    await list('zoom to fit')
    await held()
    await choose()
    await listens()
    await expect.poll(() => microphone(page)).toEqual({ calls: (calls += 1), open: 1 })

    // A row that opens a dialog: nothing goes on, under the dialog and after it; it is the pause of a dialog.
    await list('settings')
    await choose()
    await expect(page.locator('.k-dialog__title')).toHaveText('Settings')
    await pausedByADialog()
    expect(await microphone(page)).toEqual({ calls, open: 0 })
    await page.keyboard.press('Escape')
    await expect(page.locator('.k-dialog')).toHaveCount(0)
    await pausedByADialog()
    await expect.poll(() => signOnTop(page)).toBe(true)
    expect(await microphone(page)).toEqual({ calls, open: 0 })
    await press(page, '[data-voice-mic]')
    await listens()
    await expect.poll(() => microphone(page)).toEqual({ calls: (calls += 1), open: 1 })

    // The row "Talk to the agent" from a listening: the microphone is off, no sign is left, and nothing is asked for after it.
    await list('talk to the agent')
    await held()
    await choose()
    await expect(page.locator('.k-dialog')).toHaveCount(0)
    await expect(sign(page)).toHaveCount(0)
    await expect(page.locator('[data-voice-mic]')).toHaveAttribute('aria-pressed', 'false')
    // With the microphone off the list starts nothing as it closes.
    await list()
    await page.keyboard.press('Escape')
    await expect(page.locator('.k-dialog')).toHaveCount(0)
    await expect(sign(page)).toHaveCount(0)
    expect(await microphone(page)).toEqual({ calls, open: 0 })
    await noRealRecogniser(page)
    expect(errors).toEqual([])
  })
}

test('while Try it listens the sign behind the dialog says so, and says Paused again when the trial has ended', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openOnWorkspaceDiagram(page, SIZE, 'dark', undefined, PLAIN)
  await turnOn(page)
  await say(page, server, SAID)
  await expect.poll(() => server.asked, { timeout: 30_000 }).toEqual([SAID])
  await expect(page.locator('[data-agent-turn] .agent__answer').last()).toContainText(answerTo(SAID), { timeout: 20_000 })
  const pausedByADialog = async (): Promise<void> => {
    await expect(sign(page).locator('.voice-sign__state')).toHaveText('Paused: press the microphone to go on')
    await expect(sign(page).locator('[role="status"] p')).toHaveText(['It paused: a dialog opened.'])
  }

  // "How the app hears…" through the list: its row opens a dialog, so nothing goes on.
  await openHearingByKeys(page)
  await pausedByADialog()
  expect(await microphone(page)).toEqual({ calls: 1, open: 0 })

  // "Try it" opens a track of its own: for as long the sign behind the dialog says so and nothing in it says paused.
  const trial = rows(page).locator('[data-hearing-trial]')
  await trial.getByRole('button', { name: 'Try it' }).focus()
  await page.keyboard.press('Enter')
  await expect(trial.getByRole('button').first()).toHaveText('Go on')
  await page.keyboard.press('Enter')
  await expect(trial.locator('.hearing__lit')).toHaveText('Listening: say a sentence')
  await expect(sign(page).locator('.voice-sign__state')).toHaveText('“Try it” is listening')
  await expect(sign(page).locator('[role="status"] p')).toHaveCount(0)
  await expect(sign(page)).not.toContainText('Paused')
  expect(await microphone(page)).toEqual({ calls: 2, open: 1 })

  // The sentence is written down in the dialog: the trial's track is closed and the sign says again what it said.
  await say(page, server, 'The builder hands its work to the reviewer.')
  await expect(trial.locator('[data-hearing-heard]')).toHaveText('“The builder hands its work to the reviewer.”', { timeout: 20_000 })
  await pausedByADialog()
  expect(await microphone(page)).toEqual({ calls: 2, open: 0 })
  await expect(box(page)).toHaveValue('')
  expect(server.asked).toEqual([SAID])

  // The dialog gone, one press on the microphone goes on.
  await page.keyboard.press('Escape')
  await expect(rows(page)).toHaveCount(0)
  await press(page, '[data-voice-mic]')
  await expect(page.locator('[data-voice-sign="on"] .voice-sign__state')).toHaveText('Listening')
  expect(await microphone(page)).toEqual({ calls: 3, open: 1 })
  await noRealRecogniser(page)
  expect(errors).toEqual([])
})

test('after the list of commands the browser is asked for a microphone by nothing but a press where it would ask the person again, or where the row chosen opens a dialog that is drawn late: while the list of tutorials loads for a second no track is open and nothing reaches the message box; the list closed by Esc listens again where the browser allows it (basic, full)', async ({ page }) => {
  const server = await standInServer(page)
  // The list of tutorials is a part of its own that is fetched when it is first opened: here it comes a second late.
  const late: string[] = []
  await page.route(/TutorialsList/, async (route) => {
    late.push(new URL(route.request().url()).pathname)
    await new Promise((done) => setTimeout(done, 1000))
    await route.continue()
  })
  const errors = await openOnWorkspaceDiagram(page, SIZE, 'dark', undefined, PLAIN)
  const list = async (words = ''): Promise<void> => {
    await page.keyboard.press('ControlOrMeta+k')
    await expect(page.locator('.k-dialog')).toBeVisible()
    await page.keyboard.type(words)
  }
  const listens = async (): Promise<void> => {
    await expect(page.locator('.k-dialog')).toHaveCount(0)
    await expect(page.locator('[data-voice-sign="on"] .voice-sign__state')).toHaveText('Listening')
  }
  const pausedByADialog = async (): Promise<void> => {
    await expect(sign(page).locator('.voice-sign__state')).toHaveText('Paused: press the microphone to go on')
    await expect(sign(page).locator('[role="status"] p')).toHaveText(['It paused: a dialog opened.'])
  }
  await turnOn(page)
  expect(await microphone(page)).toEqual({ calls: 1, open: 1 })

  // The browser would ask again (the made microphone left no leave behind): after the list nothing asks it, and a press does.
  await list()
  await expect.poll(() => microphone(page)).toEqual({ calls: 1, open: 0 })
  await page.keyboard.press('Escape')
  await expect(page.locator('.k-dialog')).toHaveCount(0)
  await pausedByADialog()
  await expect.poll(() => signOnTop(page)).toBe(true)
  expect(await microphone(page)).toEqual({ calls: 1, open: 0 })
  await press(page, '[data-voice-mic]')
  await listens()
  await expect.poll(() => microphone(page)).toEqual({ calls: 2, open: 1 })

  // The browser allows it from here on. The list closed by Esc: the app listens again by itself.
  await allowTheMicrophone(page)
  await list()
  await expect.poll(() => microphone(page)).toEqual({ calls: 2, open: 0 })
  await page.keyboard.press('Escape')
  await listens()
  await expect.poll(() => microphone(page)).toEqual({ calls: 3, open: 1 })

  // The row Tutorials: the list has gone and its dialog is drawn a second later. A voice in the room meanwhile.
  await list('tutorials')
  await expect(page.locator('.palette__row.is-active')).toHaveAttribute('data-command', 'help.tutorials')
  await expect.poll(() => microphone(page)).toEqual({ calls: 3, open: 0 })
  expect(late).toEqual([])
  const chosen = Date.now()
  await page.keyboard.press('Enter')
  await page.evaluate(() => (window as unknown as { __mic: { say(ms: number): void } }).__mic.say(600))
  await expect(page.locator('.k-dialog__title')).toHaveText('Tutorials')
  expect(late.length).toBeGreaterThan(0)
  expect(Date.now() - chosen).toBeGreaterThanOrEqual(1000)

  // Nothing was asked of the browser while it loaded: no track, nothing heard, nothing in the box. It is the pause of a dialog.
  expect(await microphone(page)).toEqual({ calls: 3, open: 0 })
  await pausedByADialog()
  await expect(box(page)).toHaveValue('')
  expect(server.stretches).toEqual([])
  expect(server.asked).toEqual([])

  // The dialog closed: nothing goes on by itself, and a press does.
  await page.keyboard.press('Escape')
  await expect(page.locator('.k-dialog')).toHaveCount(0)
  await pausedByADialog()
  expect(await microphone(page)).toEqual({ calls: 3, open: 0 })
  await press(page, '[data-voice-mic]')
  await listens()
  await expect.poll(() => microphone(page)).toEqual({ calls: 4, open: 1 })
  await expect(box(page)).toHaveValue('')
  expect(server.asked).toEqual([])
  await noRealRecogniser(page)
  expect(errors).toEqual([])
})

test('in Settings “How the app hears” is one closed line of the tab “Agent”: the server is asked what can hear only while its rows show, and “Try it” holds no microphone behind the closed line', async ({ page }) => {
  await standInServer(page)
  const errors = await openOnWorkspaceDiagram(page)
  await page.keyboard.press('Escape')
  let asked = 0
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/voice') asked += 1
  })
  const line = hearsLine(page)
  const part = rows(page)

  // Settings opened where it always opens, then its tab "Agent" with the line closed: nothing is asked.
  await page.keyboard.press('ControlOrMeta+Comma')
  await toSettingsTab(page, 'Agent')
  await expect(line).toHaveAttribute('aria-expanded', 'false')
  // Two frames on, the browser has told what is in sight.
  await twoFrames(page)
  expect(asked).toBe(0)

  // The line opened: asked once.
  await openSettingsHeading(page, 'How the app hears')
  await expect(part).toHaveAttribute('data-hearing', 'answers')
  expect(asked).toBe(1)

  // "Try it" holds one track while its rows show, and none once the line is closed over them.
  const trial = part.locator('[data-hearing-trial]')
  await trial.getByRole('button', { name: 'Try it' }).focus()
  await page.keyboard.press('Enter')
  await expect(trial.getByRole('button').first()).toHaveText('Go on')
  await page.keyboard.press('Enter')
  await expect(trial.locator('.hearing__lit')).toHaveText('Listening: say a sentence')
  expect(await microphone(page)).toEqual({ calls: 1, open: 1 })
  await line.focus()
  await page.keyboard.press('Enter')
  await expect(line).toHaveAttribute('aria-expanded', 'false')
  await expect.poll(async () => (await microphone(page)).open).toBe(0)

  // Opened again, the rows ask once more: a Whisper program may have been started meanwhile.
  await twoFrames(page)
  const askedWhileClosed = asked
  await page.keyboard.press('Enter')
  await expect(line).toHaveAttribute('aria-expanded', 'true')
  await expect.poll(() => asked).toBe(askedWhileClosed + 1)
  await expect(trial.getByRole('button')).toHaveText('Try it')
  expect(errors).toEqual([])
})

test('after a look for agents, at the largest interface text, the tab “Agent” of Settings is fuller than its room with “How the app hears” closed: it scrolls by less than one closed line, and the keyboard brings its last line into sight whole', async ({ page }) => {
  await standInServer(page)
  // The Agent tab of the side panel has looked for agents: "Connections" shows its three lists.
  const errors = await openOnWorkspaceDiagram(page)
  await page.keyboard.press('Escape')
  const largest = TEXT_STEPS[TEXT_STEPS.length - 1].step
  for (let larger = 1; larger < TEXT_STEPS.length; larger++) await page.evaluate(() => window.__app.runCommand('settings.textLarger'))
  await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe(largest)
  await page.keyboard.press('ControlOrMeta+Comma')
  await toSettingsTab(page, 'Agent')
  const panel = page.locator('.k-dialog.settings [role="tabpanel"]:visible')
  await expect(panel.locator('.settings__part-head')).toHaveText([CONNECTIONS_TITLE, 'How the app hears', AGENT_VOICE_TITLE, AGENT_STYLE_TITLE])
  await expect(panel.locator('[data-settings-part="connections"] .settings__flag-row')).toHaveCount(3)
  await expect(hearsLine(page)).toHaveAttribute('aria-expanded', 'false')

  // The tab is fuller than its room by less than the height that one closed line takes with the gap over it.
  const { over, oneLine } = await panel.evaluate((tab) => {
    const hears = tab.querySelector('[data-settings-part="appHears"]')!
    return { over: tab.scrollHeight - tab.clientHeight, oneLine: Math.round(hears.nextElementSibling!.getBoundingClientRect().top - hears.getBoundingClientRect().top) }
  })
  expect(over).toBeGreaterThan(0)
  expect(over).toBeLessThan(oneLine)

  // The keyboard reaches the last line, and the browser brings it into sight whole.
  const last = panel.getByRole('button', { name: AGENT_STYLE_TITLE, exact: true })
  for (let tabs = 0; tabs < 40 && !(await last.evaluate((button) => button === document.activeElement)); tabs++) await page.keyboard.press('Tab')
  await expect(last).toBeFocused()
  expect(
    await last.evaluate((button) => {
      const room = button.closest('[role="tabpanel"]')!.getBoundingClientRect()
      const part = button.closest('[data-settings-part]')!.getBoundingClientRect()
      return part.top >= room.top && part.bottom <= room.bottom
    }),
  ).toBe(true)
  expect(errors).toEqual([])
})
