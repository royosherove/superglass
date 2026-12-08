import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { BOX, ONE_MORE_NOT_ADDED, SAID, SAY_WHAT_TO_DO, WAITING, open, paste, send } from './agent/pictures.ts'
import { nodeCount } from './helpers.ts'
import { press } from './voice/standIn.ts'

/*
 * Who holds the keyboard in the agent's chat, with a real pointer and real keys. A person who is writing a message
 * has the keyboard on a button of the chat's panel more often than they know (after a look at a picture, after a
 * press on Send, on the microphone, on "Copy"): what they type or paste then is the message's and goes into the
 * message box, the keyboard with it, and the drawing takes no key and no shape of it. The page, the paste and the
 * stand-in's server are e2e/agent/pictures.ts's.
 */

test('Esc on the x of a waiting picture and on “Put away” gives the keyboard to the message box: a picture pasted right after is the chat’s, and the fourth’s sentence stays', async ({ page }) => {
  const { errors } = await open(page)
  const shapes = await nodeCount(page)
  expect(await paste(page)).toBe(true)
  const thumbnail = page.locator(WAITING)
  await expect(thumbnail).toHaveCount(1)
  // The x of the one picture is the first stop of Shift+Tab from the box.
  await page.locator(BOX).focus()
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByRole('button', { name: 'Remove picture 1' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator(BOX)).toBeFocused()
  expect(await paste(page, {}, 'keyboard'), 'the paste is prevented').toBe(true)
  await expect(thumbnail).toHaveCount(2)
  // A third, and a fourth that is refused: Esc on "Put away" leaves its sentence where it stands.
  expect(await paste(page)).toBe(true)
  await expect(thumbnail).toHaveCount(3)
  expect(await paste(page)).toBe(true)
  await expect(page.locator(SAID)).toHaveText(ONE_MORE_NOT_ADDED)
  await page.getByRole('button', { name: 'Put away' }).focus()
  await page.keyboard.press('Escape')
  await expect(page.locator(BOX)).toBeFocused()
  await expect(page.locator(SAID)).toHaveText(ONE_MORE_NOT_ADDED)
  expect(await nodeCount(page)).toBe(shapes)
  expect(errors).toEqual([])
})

test('words pasted with the keyboard on a waiting picture, on its x or on “Put away” go into the message box, and the keyboard with them: the drawing takes nothing', async ({ page }) => {
  const { errors } = await open(page)
  const shapes = await nodeCount(page)
  expect(await paste(page)).toBe(true)
  const thumbnail = page.locator(WAITING)
  await expect(thumbnail).toHaveCount(1)
  const box = page.locator(BOX)
  await box.focus()
  await page.keyboard.type('Build ')
  await thumbnail.focus()
  expect(await paste(page, { nothing: true, words: 'a gate' }, 'keyboard'), 'the paste on the thumbnail is prevented').toBe(true)
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('Build a gate')
  await page.getByRole('button', { name: 'Remove picture 1' }).focus()
  expect(await paste(page, { nothing: true, words: ' after' }, 'keyboard'), 'the paste on the x is prevented').toBe(true)
  await expect(box).toHaveValue('Build a gate after')
  // Two more, and a fourth that is refused: "Put away" stands.
  expect(await paste(page)).toBe(true)
  expect(await paste(page)).toBe(true)
  expect(await paste(page)).toBe(true)
  await expect(page.locator(SAID)).toHaveText(ONE_MORE_NOT_ADDED)
  await page.getByRole('button', { name: 'Put away' }).focus()
  expect(await paste(page, { nothing: true, words: ' the builder' }, 'keyboard'), 'the paste on “Put away” is prevented').toBe(true)
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('Build a gate after the builder')
  // A picture pasted there is the chat's, as it was; the drawing has no shape more.
  await expect(thumbnail).toHaveCount(3)
  expect(await nodeCount(page)).toBe(shapes)
  expect(errors).toEqual([])
})

test('words pasted with the keyboard on the microphone, on Send or on a thing to ask go into the message box, and the keyboard with them: the drawing takes nothing', async ({ page }) => {
  const { errors } = await open(page)
  const shapes = await nodeCount(page)
  const box = page.locator(BOX)
  await box.focus()
  await page.keyboard.type('Build ')
  await page.locator('[data-voice-mic]').focus()
  expect(await paste(page, { nothing: true, words: 'a gate' }, 'keyboard'), 'the paste on the microphone is prevented').toBe(true)
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('Build a gate')
  await page.locator('[data-agent-send]').focus()
  expect(await paste(page, { nothing: true, words: ' after' }, 'keyboard'), 'the paste on Send is prevented').toBe(true)
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('Build a gate after')
  await page.locator('[data-agent-ask]').first().focus()
  expect(await paste(page, { nothing: true, words: ' the builder' }, 'keyboard'), 'the paste on a thing to ask is prevented').toBe(true)
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('Build a gate after the builder')
  expect(await nodeCount(page)).toBe(shapes)
  expect(errors).toEqual([])
})

test('a picture that comes with words of its own, pasted with the keyboard on a button of the foot, is attached and its words go into the message box', async ({ page }) => {
  const { errors } = await open(page)
  const shapes = await nodeCount(page)
  expect(await paste(page)).toBe(true)
  const thumbnail = page.locator(WAITING)
  await expect(thumbnail).toHaveCount(1)
  const box = page.locator(BOX)
  await box.focus()
  await page.keyboard.type('First: ')
  // On the thumbnail: the picture waits as the second, and the words stand in the box where its cursor stood.
  await thumbnail.focus()
  expect(await paste(page, { words: 'Review the merge' }, 'keyboard'), 'the paste on the thumbnail is prevented').toBe(true)
  await expect(thumbnail).toHaveCount(2)
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('First: Review the merge')
  // On the x, an address alone beside the picture is the picture's own: the picture waits and nothing is typed.
  await page.getByRole('button', { name: 'Remove picture 1' }).focus()
  expect(await paste(page, { words: 'https://example.com/arch.png' }, 'keyboard'), 'the paste on the x is prevented').toBe(true)
  await expect(thumbnail).toHaveCount(3)
  await expect(box).toHaveValue('First: Review the merge')
  expect(await nodeCount(page)).toBe(shapes)
  expect(errors).toEqual([])
})

test('Esc on a waiting picture gives the keyboard to the message box: a picture pasted right after is the chat’s, and the drawing takes nothing', async ({ page }) => {
  const { errors } = await open(page)
  const shapes = await nodeCount(page)
  expect(await paste(page)).toBe(true)
  const thumbnail = page.locator(WAITING)
  await expect(thumbnail).toHaveCount(1)
  // The large view, then Esc: the keyboard is back on the thumbnail. A second Esc leaves the thumbnail for the box.
  await press(page, WAITING)
  await expect(page.getByTestId('explain-large')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(thumbnail).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator(BOX)).toBeFocused()
  // A paste made now, wherever the keyboard is, is the chat's: a second picture waits, and the drawing has no shape more.
  expect(await paste(page, {}, 'keyboard'), 'the paste is prevented').toBe(true)
  await expect(thumbnail).toHaveCount(2)
  expect(await nodeCount(page)).toBe(shapes)
  expect(errors).toEqual([])
})

/**
 * What a letter that worked the drawing's keys would have changed: the diagram's shapes and layers, the tool in
 * hand, and the run on the stage (its playhead leaves the start when a run is played).
 */
const drawing = (page: Page): Promise<Record<string, unknown>> =>
  page.evaluate(() => {
    const { useDoc, useUI, factory } = window.__arch3d
    const { doc } = useDoc.getState()
    const { tool, placing } = useUI.getState()
    const { playing, time } = factory.useRun.getState()
    return { shapes: Object.keys(doc.nodes).length, layers: doc.layers.length, tool, placing: placing !== null, playing, time }
  })

/** The two ways a person closes a picture's large view. */
const CLOSED_BY = [
  ['Esc', (page: Page) => page.keyboard.press('Escape')],
  ['the pointer on “Close”', (page: Page) => press(page, '.explain-viewer__close')],
] as const

// A person pastes a picture, looks at it large, closes the large view and types what the agent should do: the
// keyboard stands on the thumbnail then, where nothing can be typed, and the letters are the message's.
for (const [closedBy, close] of CLOSED_BY) {
  test(`letters typed after a look at a waiting picture, its large view closed by ${closedBy}, go into the message box, and no key of the drawing fires`, async ({ page }) => {
    const { server, errors } = await open(page)
    expect(await paste(page)).toBe(true)
    const thumbnail = page.locator(WAITING)
    await expect(thumbnail).toHaveCount(1)
    const before = await drawing(page)
    await press(page, WAITING)
    await expect(page.getByTestId('explain-large')).toBeVisible()
    await close(page)
    await expect(page.getByTestId('explain-large')).toHaveCount(0)
    await expect(thumbnail).toBeFocused()
    // Ten letters that are each a key of the drawing where the drawing hears them, then a Space and the rest.
    await page.keyboard.type('fake:hello add a queue')
    const box = page.locator(BOX)
    await expect(box).toBeFocused()
    await expect(box).toHaveValue('fake:hello add a queue')
    await expect(page.getByTestId('explain-large')).toHaveCount(0)
    expect(await drawing(page), 'the shapes, the layers, the tool in hand and the run are what they were').toEqual(before)
    expect(server.turns).toHaveLength(0)
    expect(errors).toEqual([])
  })
}

test('a letter typed with the keyboard on the x of a waiting picture, on the microphone and on Send goes into the message box where its cursor stood; Space and Return still press the button', async ({ page }) => {
  const { server, errors } = await open(page)
  expect(await paste(page)).toBe(true)
  await expect(page.locator(WAITING)).toHaveCount(1)
  const before = await drawing(page)
  const box = page.locator(BOX)
  await box.focus()
  await page.keyboard.type('Build queue')
  // The cursor between the two words: what is typed on a button is laid there, as the keyboard would lay it.
  for (let i = 0; i < 'queue'.length; i++) await page.keyboard.press('ArrowLeft')
  for (const [button, letter] of [
    [page.getByRole('button', { name: 'Remove picture 1' }), 'a'],
    [page.locator('[data-voice-mic]'), 'l'],
    [page.locator('[data-agent-send]'), 'o'],
  ] as const) {
    await button.focus()
    await page.keyboard.press(letter)
    await expect(box).toBeFocused()
  }
  await expect(box).toHaveValue('Build aloqueue')
  expect(await drawing(page)).toEqual(before)
  // Space on the x is the button's own: the picture is taken off, and the keyboard is in the box as after every such press.
  await page.getByRole('button', { name: 'Remove picture 1' }).focus()
  await page.keyboard.press('Space')
  await expect(page.locator(WAITING)).toHaveCount(0)
  await expect(box).toHaveValue('Build aloqueue')
  // Return on Send is the button's own too: the message goes as it stands.
  await page.locator('[data-agent-send]').focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => server.turns.length).toBe(1)
  expect(server.turns[0].message).toBe('Build aloqueue')
  expect(errors).toEqual([])
})

test('a press where Send stands dead leaves the cursor in the message box: what is typed next is the message’s, and no key of the drawing fires', async ({ page }) => {
  const { server, errors } = await open(page)
  // A picture and no word yet: Send stands dead, and the line under the box asks for the words.
  expect(await paste(page)).toBe(true)
  await expect(page.locator(WAITING)).toHaveCount(1)
  await expect(page.locator('#agent-composer-hint')).toHaveText(SAY_WHAT_TO_DO)
  await expect(page.locator('[data-agent-send]')).toBeDisabled()
  const before = await drawing(page)
  const box = page.locator(BOX)
  await expect(box).toBeFocused()
  await press(page, '[data-agent-send]')
  await expect(box).toBeFocused()
  // From a button of the foot the press brings the cursor to the box as well.
  await page.locator(WAITING).focus()
  await press(page, '[data-agent-send]')
  await expect(box).toBeFocused()
  await page.keyboard.type('fake:hello')
  await expect(box).toHaveValue('fake:hello')
  expect(await drawing(page), 'the shapes, the layers, the tool in hand and the run are what they were').toEqual(before)
  expect(server.turns).toHaveLength(0)
  expect(errors).toEqual([])
})

// A person looks at a picture they SENT, closes its large view and types their next message: the keyboard stands on
// the picture's square in the conversation then, where nothing can be typed either, and the letters are the message's.
for (const [closedBy, close] of CLOSED_BY) {
  test(`letters typed after a look at a sent picture, its large view closed by ${closedBy}, go into the message box, and no key of the drawing fires`, async ({ page }) => {
    const { server, errors } = await open(page)
    expect(await paste(page)).toBe(true)
    expect(await paste(page)).toBe(true)
    await expect(page.locator(WAITING)).toHaveCount(2)
    await send(page, server, 'What do these pictures show?')
    await expect(page.locator('[data-agent-turn="done"]')).toHaveCount(1)
    const square = page.locator('[data-agent-turn] button.agent__said-picture').first()
    await square.scrollIntoViewIfNeeded()
    const before = await drawing(page)
    await press(page, '[data-agent-turn] button.agent__said-picture')
    await expect(page.getByTestId('explain-large')).toBeVisible()
    await close(page)
    await expect(page.getByTestId('explain-large')).toHaveCount(0)
    await expect(square).toBeFocused()
    await page.keyboard.type('fake:hello add a queue')
    const box = page.locator(BOX)
    await expect(box).toBeFocused()
    await expect(box).toHaveValue('fake:hello add a queue')
    await expect(page.getByTestId('explain-large')).toHaveCount(0)
    expect(await drawing(page), 'the shapes, the layers, the tool in hand and the run are what they were').toEqual(before)
    expect(server.turns).toHaveLength(1)
    expect(errors).toEqual([])
  })
}

test('letters typed with the keyboard on “Copy” under an answer, and on “New chat” in the chat’s head, go into the message box; Return on “Copy” still copies', async ({ page }) => {
  const { server, errors } = await open(page)
  await send(page, server, 'What does this factory do?')
  const copy = page.locator('[data-agent-copy]')
  await expect(copy).toHaveCount(1)
  const before = await drawing(page)
  // Return on "Copy" is the button's own, and the keyboard stays on it: what is typed next is the next message.
  await page.context().grantPermissions(['clipboard-write'])
  await copy.focus()
  await page.keyboard.press('Enter')
  await expect(copy).toHaveText('Copied')
  await expect(copy).toBeFocused()
  await page.keyboard.type('fake:hello add a queue')
  const box = page.locator(BOX)
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('fake:hello add a queue')
  // The chat's head is the panel's too: a letter on "New chat" is laid where the cursor stood, and no chat is cleared.
  await page.locator('[data-agent-new-chat]').focus()
  await page.keyboard.type('s')
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('fake:hello add a queues')
  await expect(copy).toHaveCount(1)
  expect(await drawing(page), 'the shapes, the layers, the tool in hand and the run are what they were').toEqual(before)
  expect(server.turns).toHaveLength(1)
  expect(errors).toEqual([])
})

test('words pasted with the keyboard on “Copy” under an answer go into the message box, and a picture pasted there waits above the box: the drawing takes neither', async ({ page }) => {
  const { server, errors } = await open(page)
  await send(page, server, 'What does this factory do?')
  const copy = page.locator('[data-agent-copy]')
  await expect(copy).toHaveCount(1)
  const shapes = await nodeCount(page)
  const box = page.locator(BOX)
  await box.focus()
  await page.keyboard.type('Build ')
  await copy.focus()
  expect(await paste(page, { nothing: true, words: 'a gate' }, 'keyboard'), 'the paste of words on “Copy” is prevented').toBe(true)
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('Build a gate')
  await copy.focus()
  expect(await paste(page, {}, 'keyboard'), 'the paste of a picture on “Copy” is prevented').toBe(true)
  await expect(page.locator(WAITING)).toHaveCount(1)
  expect(await nodeCount(page)).toBe(shapes)
  expect(server.turns).toHaveLength(1)
  expect(errors).toEqual([])
})

test('Esc on the microphone, on Send and on a thing to ask gives the keyboard to the message box: what is typed next is the message’s, and no key of the drawing fires', async ({ page }) => {
  const { server, errors } = await open(page)
  const before = await drawing(page)
  const box = page.locator(BOX)
  await box.focus()
  await page.keyboard.type('fake:hello')
  for (const [button, typed] of [
    [page.locator('[data-voice-mic]'), ' add'],
    [page.locator('[data-agent-send]'), ' a'],
    [page.locator('[data-agent-ask]').first(), ' queue'],
  ] as const) {
    await button.focus()
    await page.keyboard.press('Escape')
    await expect(box).toBeFocused()
    await page.keyboard.type(typed)
  }
  await expect(box).toHaveValue('fake:hello add a queue')
  expect(await drawing(page), 'the shapes, the layers, the tool in hand and the run are what they were').toEqual(before)
  expect(server.turns).toHaveLength(0)
  expect(errors).toEqual([])
})

test('a press of the pointer on the microphone where nothing can hear, and on “Copy”, made while a person writes, leaves the keyboard in the message box: what is typed next is the message’s', async ({ page }) => {
  const { server, errors } = await open(page)
  server.answers = false
  await send(page, server, 'What does this factory do?')
  await expect(page.locator('[data-agent-copy]')).toHaveCount(1)
  const before = await drawing(page)
  const box = page.locator(BOX)
  await box.focus()
  await page.keyboard.type('fake:hello')
  // The microphone says why it stays off; the person types their message instead.
  await press(page, '[data-voice-mic]')
  await expect(page.locator('.voice-fault [data-voice-fault]')).toContainText('Nothing can hear yet')
  await expect(box).toBeFocused()
  await page.keyboard.type(' add a')
  await press(page, '[data-agent-copy]')
  await expect(box).toBeFocused()
  await page.keyboard.type(' queue')
  await expect(box).toHaveValue('fake:hello add a queue')
  expect(await drawing(page), 'the shapes, the layers, the tool in hand and the run are what they were').toEqual(before)
  expect(server.turns).toHaveLength(1)
  expect(errors).toEqual([])
})

for (const [answer, key] of [
  ['“Go on”', 'Enter'],
  ['“Not now”', 'Escape'],
] as const) {
  test(`the sentence before the browser’s question, answered ${answer}, gives the keyboard back to the message box of a person who was writing`, async ({ page }) => {
    const { server, errors } = await open(page)
    const before = await drawing(page)
    const box = page.locator(BOX)
    await box.focus()
    await page.keyboard.type('fake:hello')
    await press(page, '[data-voice-mic]')
    await expect(page.locator('[data-voice-asking]')).toBeVisible()
    await page.keyboard.press(key)
    await expect(page.locator('[data-voice-asking]')).toHaveCount(0)
    await expect(box).toBeFocused()
    await page.keyboard.type(' add a queue')
    await expect(box).toHaveValue('fake:hello add a queue')
    expect(await drawing(page), 'the shapes, the layers, the tool in hand and the run are what they were').toEqual(before)
    expect(server.turns).toHaveLength(0)
    expect(errors).toEqual([])
  })
}

test('letters typed while the large view of a waiting picture stands open close it and are the message, whole: its first word is not lost, and no key of the drawing fires', async ({ page }) => {
  const { server, errors } = await open(page)
  expect(await paste(page)).toBe(true)
  await expect(page.locator(WAITING)).toHaveCount(1)
  const before = await drawing(page)
  await press(page, WAITING)
  await expect(page.getByTestId('explain-large')).toBeVisible()
  await expect(page.locator('.explain-viewer__close')).toBeFocused()
  await page.keyboard.type('fake:hello add a queue')
  await expect(page.getByTestId('explain-large')).toHaveCount(0)
  const box = page.locator(BOX)
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('fake:hello add a queue')
  await expect(page.locator(WAITING)).toHaveCount(1)
  expect(await drawing(page), 'the shapes, the layers, the tool in hand and the run are what they were').toEqual(before)
  expect(server.turns).toHaveLength(0)
  expect(errors).toEqual([])
})

test('a picture pasted with the keyboard on a live Send gives the keyboard to the message box, as its words would: what is typed next is the message’s, and no key of the drawing fires', async ({ page }) => {
  const { server, errors } = await open(page)
  const before = await drawing(page)
  const box = page.locator(BOX)
  await box.focus()
  await page.keyboard.type('fake:hello')
  await expect(page.locator('[data-agent-send]')).toBeEnabled()
  // Send stands dead while the picture is read: the browser would hand the keyboard of a button that goes dead to the page.
  await page.locator('[data-agent-send]').focus()
  expect(await paste(page, {}, 'keyboard'), 'the paste on Send is prevented').toBe(true)
  await expect(page.locator(WAITING)).toHaveCount(1)
  await expect(box).toBeFocused()
  await page.keyboard.type(' add a queue')
  await expect(box).toHaveValue('fake:hello add a queue')
  expect(await drawing(page), 'the shapes, the layers, the tool in hand and the run are what they were').toEqual(before)
  expect(server.turns).toHaveLength(0)
  expect(errors).toEqual([])
})
