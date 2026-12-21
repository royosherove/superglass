// The keyboard's ways about a page of the running app, for the walk of the tutorials (../walk-tutorials.mjs):
// the physical keys of a chord, a command by the key the page gives for it (else the palette), one act of a
// task's `keys`, a row of a menu, a button of a card, a row of the list of tutorials and the tab it opens. All by
// real keys, as a person does: nothing here runs a command by its id or writes a store, and nothing here holds
// an expectation. What the walk READS of a page is ./tutorials-page.mjs.
import { COMMANDS, HOOKS, holds, LIMITS, look, say } from './tutorials-page.mjs'

/** The physical keys of a US keyboard for a chord as the app's registry writes it ('Mod+ArrowRight', '=', 'Shift+/'). */
const PUNCTUATION = { '[': 'BracketLeft', ']': 'BracketRight', '/': 'Slash', ',': 'Comma', '.': 'Period', '-': 'Minus', '=': 'Equal', '`': 'Backquote', ';': 'Semicolon', "'": 'Quote', '\\': 'Backslash' }
const MODIFIERS = { mod: 'ControlOrMeta', ctrl: 'Control', alt: 'Alt', shift: 'Shift' }
function physicalKeys(chord) {
  const parts = String(chord).split('+').map((part) => part.trim()).filter(Boolean)
  const key = parts.pop() ?? ''
  const held = parts.map((part) => MODIFIERS[part.toLowerCase()] ?? part)
  const code = /^[a-zA-Z]$/.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : (PUNCTUATION[key] ?? key)
  return [...held, code].join('+')
}

/** The chords that work now for a command, as the page gives them: the first is the one the card prints. */
export async function keysFor(page, command) {
  try {
    return await page.evaluate((id) => window.__app.tutorials.keysFor(id), command)
  } catch {
    return []
  }
}

/** A command's title, as the palette lists it. Null where the page has no such command. */
export const titleOf = (page, command) => page.evaluate((id) => window.__app.allCommands().find((one) => one.id === id)?.title ?? null, command)

/*
 * A PACE, the optional last parameter of `pressCommand`, `byPalette` and `carryOut`: how fast a hand goes that is
 * watched (the recorder of the tutorials' clips films these very helpers). In milliseconds: the time from one
 * typed letter of a text to the next (`letter(text)`), a rest once the list of commands has opened (`opened`) and a rest
 * before Enter (`beforeEnter`). A pace may also be told two moments of a command done by the list of commands:
 * `whenOpened()` once the list stands open and has had its rest, `whenTyped()` once the title is typed and its row
 * was looked for. A pace gives the ones it has. With no pace every helper goes as fast as the page takes it: the
 * walk gives none.
 */
const rest = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
/** How long a watched hand leaves the page between two letters at the least, in milliseconds: a picture can then be taken of each. */
const BREATH = 20

/**
 * Types a text. At a pace each letter goes down at its own moment by the clock, so that what a press costs does not
 * make the text later than the pace says, but for the breath between two letters; with none, as fast as the page
 * takes it.
 */
async function typeText(page, text, pace) {
  if (!pace?.letter) return page.keyboard.type(text)
  const step = pace.letter(text)
  const from = Date.now()
  for (const [i, letter] of [...text].entries()) {
    await rest(Math.max(i === 0 ? 0 : BREATH, from + i * step - Date.now()))
    await page.keyboard.type(letter)
  }
}

/** Presses the key the page gives for a command. Where it has none there: the palette's way. Answers what it pressed; null where it could not. */
export async function pressCommand(page, command, pace = null) {
  const keys = await keysFor(page, command)
  if (keys.length === 0) return byPalette(page, command, pace)
  await page.keyboard.press(physicalKeys(keys[0]))
  return `the key ${keys[0]}`
}

/** A command by the palette: the palette's key, the command's title typed, Enter on its row. Answers what it pressed; null where it could not. */
export async function byPalette(page, command, pace = null) {
  const title = await titleOf(page, command)
  const palette = await keysFor(page, COMMANDS.palette)
  if (title === null || palette.length === 0) return null
  await page.keyboard.press(physicalKeys(palette[0]))
  if (!(await holds(page, () => window.__app.useUI.getState().dialog === 'palette'))) return null
  if (pace?.opened) await rest(pace.opened)
  await pace?.whenOpened?.()
  await typeText(page, title, pace)
  // The row for it is the one in hand, or the arrows find it: a list of its own, read from the page.
  const inHand = (id) => {
    const row = document.querySelector('[role="dialog"] [role="option"][aria-selected="true"], [role="dialog"] [data-active][data-command]')
    return row?.getAttribute('data-command') === id
  }
  for (let presses = 0; presses < 8 && !(await holds(page, inHand, command, presses === 0 ? 3000 : 400)); presses++) await page.keyboard.press('ArrowDown')
  await pace?.whenTyped?.()
  if (pace?.beforeEnter) await rest(pace.beforeEnter)
  await page.keyboard.press('Enter')
  return `the palette (${palette[0]}, “${title}”, Enter)`
}

/** Carries out one act of a task's `keys`, as a person with a keyboard does. Answers what it pressed; null where it could not. */
export async function carryOut(page, act, pace = null) {
  if ('run' in act) return pressCommand(page, act.run, pace)
  if ('type' in act) {
    await typeText(page, act.type, pace)
    return `typed “${act.type}”`
  }
  if ('press' in act) {
    await page.keyboard.press(act.press)
    return `the key ${act.press}`
  }
  if ('select' in act) {
    const names = [act.select].flat().map((name) => String(name).trim().toLowerCase())
    const selectionIs = (wanted) => {
      const { useUI, useDoc } = window.__app
      const nodes = useDoc.getState().doc.nodes
      const { nodeIds, edgeIds } = useUI.getState().selection
      const marked = nodeIds.map((id) => (nodes[id]?.label ?? '').trim().toLowerCase())
      return edgeIds.length === 0 && marked.length === wanted.length && wanted.every((name) => marked.includes(name))
    }
    const shapes = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)
    // Each by the key the page gives for it now (with single-key shortcuts off: the palette's way).
    let presses = 0
    let how = null
    for (let count = 1; count <= names.length; count++) {
      const wanted = names.slice(0, count)
      if (count > 1 && (await pressCommand(page, COMMANDS.add)) === null) return null
      for (let i = 0; i < shapes && !(await holds(page, selectionIs, wanted, i === 0 && count === 1 ? 50 : 400)); i++) {
        how = await pressCommand(page, COMMANDS.next)
        if (how === null) return null
        presses++
      }
    }
    return (await holds(page, selectionIs, names, 2000)) ? `${how ?? 'no key: it was marked already'}${presses > 1 ? `, ${presses} times` : ''}` : null
  }
  return null
}

/* -------------------------------------------------------------------------- the menus */

/** Opens a menu of the bar by the keyboard and moves to a row of it. Answers the rows of the open menu; null where it could not. */
export async function toMenuRow(page, menu, row) {
  const bar = await keysFor(page, COMMANDS.menus)
  if (bar.length === 0) return null
  await page.keyboard.press(physicalKeys(bar[0]))
  const openIs = (name) => (document.querySelector('button[aria-haspopup="menu"][aria-expanded="true"]')?.textContent ?? '').replace(/\s+/g, ' ').trim() === name
  if (!(await holds(page, () => document.querySelector('[role="menu"]') !== null, null, 4000))) return null
  for (let presses = 0; presses < 14 && !(await holds(page, openIs, menu, 300)); presses++) await page.keyboard.press('ArrowRight')
  if (!(await holds(page, openIs, menu, 300))) return null
  const rows = () => [...(document.querySelectorAll('[role="menu"]')[document.querySelectorAll('[role="menu"]').length - 1]?.querySelectorAll('[role^="menuitem"]') ?? [])].map((item) => (item.textContent ?? '').replace(/\s+/g, ' ').trim())
  const onRow = (name) => {
    const menus = document.querySelectorAll('[role="menu"]')
    const active = menus[menus.length - 1]?.querySelector('[data-active]')
    return (active?.textContent ?? '').replace(/\s+/g, ' ').trim().startsWith(name)
  }
  const listed = await page.evaluate(rows)
  if (row !== null) {
    for (let presses = 0; presses <= listed.length && !(await holds(page, onRow, row, 300)); presses++) await page.keyboard.press('ArrowDown')
    if (!(await holds(page, onRow, row, 300))) return null
  }
  return listed
}

/** Escape until no menu is open, four presses at the most. */
export async function closeMenus(page) {
  for (let presses = 0; presses < 4 && (await page.evaluate(() => document.querySelector('[role="menu"]') !== null)); presses++) await page.keyboard.press('Escape')
}

/** The rows of File, Recent diagrams, read by the keyboard. Null where the menu did not open. */
export async function recentDiagrams(page) {
  let rows = await toMenuRow(page, 'File', 'Recent diagrams')
  if (rows !== null) {
    await page.keyboard.press('ArrowRight')
    rows = (await holds(page, () => document.querySelectorAll('[role="menu"]').length >= 2, null, 3000))
      ? await page.evaluate(() => [...([...document.querySelectorAll('[role="menu"]')].pop()?.querySelectorAll('[role^="menuitem"], [role="note"]') ?? [])].map((item) => (item.textContent ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 12))
      : null
  }
  await closeMenus(page)
  return rows
}

/* ------------------------------------------------------ the keyboard to a button of a card */

/** Whether the keyboard is on a button of the card, by the button's name. Runs in the page. */
export const keyboardOnButton = (name) => document.activeElement?.getAttribute('data-tutorial-button') === name

/**
 * Moves the keyboard to a button of a card on the stage that does not take the keyboard by itself (the card
 * at a tutorial's end, the offer of a first run), as a person does: the key that goes from bar to bar, then
 * Tab. The card's buttons follow a bar's controls in the order of Tab, so from each control the key lands on
 * two steps of Tab are tried (never from the stage itself, where Tab marks the next shape).
 */
export async function byBars(page, card, which) {
  /** What has the keyboard now: read at once, never asked "within so many milliseconds" (a page that draws a playing run in software answers a look in a tenth of a second and more). */
  const read = () =>
    page
      .evaluate((selector) => {
        const active = document.activeElement
        return { inCard: !!active?.closest(selector), button: active?.getAttribute('data-tutorial-button') ?? null, onControl: !!active && active !== document.body && active.tagName !== 'CANVAS' }
      }, card)
      .catch(() => ({ inCard: false, button: null, onControl: false }))
  /** One key, and the state it is pressed for: the keyboard has moved. False where it did not, at the limit. */
  const press = async (key) => {
    await page.evaluate(() => (window.__walkFocus = document.activeElement)).catch(() => {})
    await page.keyboard.press(key)
    return holds(page, () => document.activeElement !== window.__walkFocus, null, LIMITS.small)
  }
  const bars = await keysFor(page, COMMANDS.bars)
  let now = await read()
  for (let presses = 0; bars.length > 0 && presses < 12 && !now.inCard; presses++) {
    if (!(await press(physicalKeys(bars[0])))) break
    now = await read()
    for (let steps = 0; steps < 2 && !now.inCard && now.onControl; steps++) {
      if (!(await press('Tab'))) break
      now = await read()
    }
  }
  for (let presses = 0; presses < 8 && now.inCard && now.button !== which; presses++) {
    if (!(await press('Tab'))) break
    now = await read()
  }
  return now.inCard && now.button === which
}

/**
 * At a tutorial's END: the keyboard to a button of its card, as the card itself says it: the key of the list
 * moves the keyboard into the card, as it does while a task is in hand, and Tab goes on from the card's first
 * button. No other way is tried: a card whose key no longer brings the keyboard to its buttons fails by that.
 */
export async function toEndButton(page, which) {
  const list = await keysFor(page, COMMANDS.list)
  if (list.length === 0) return false
  await page.keyboard.press(physicalKeys(list[0]))
  if (!(await holds(page, (card) => !!document.activeElement?.closest(card), HOOKS.card, LIMITS.small))) return false
  return byBars(page, HOOKS.card, which)
}

/**
 * Moves the keyboard into the card and on to one of its buttons (by its `data-tutorial-button`), as a person
 * does while a task is in hand: the key of the list, then Tab. Answers `there` (the keyboard is on the button),
 * `byKey` (the key alone moved it into the card) and what had the keyboard after the key (`after`).
 *
 * Where a name is open to type and the key left the keyboard in it, the walk does what a person can still do
 * (Escape closes the name, the key again), so that what comes after is walked; `byKey` stays false and the
 * step says so by a name of its own. No Tab is pressed while the keyboard is not in the card: on the stage Tab
 * marks the next shape.
 */
export async function toCardButton(page, button) {
  const inCard = (card) => !!document.activeElement?.closest(card)
  const has = async () => {
    const seen = await look(page)
    return { keyboard: seen?.keyboard ?? 'nothing', holder: seen?.holder ?? null, nameOpen: seen?.ui.editing === true, dialog: seen?.ui.dialog ?? null }
  }
  const list = await keysFor(page, COMMANDS.list)
  const key = list[0] ?? null
  if (key === null) return { there: false, byKey: false, key, after: await has() }
  let byKey = true
  let after = null
  // The same key moves the keyboard back out of the card: it is pressed only where the keyboard is not there.
  if (!(await holds(page, inCard, HOOKS.card, 100))) {
    await page.keyboard.press(physicalKeys(key))
    byKey = await holds(page, inCard, HOOKS.card, 1500)
    after = await has()
    if (!byKey) {
      // The key opened the list instead (no task was in hand): closed again by the same key.
      if (after.dialog === 'tutorials') {
        await page.keyboard.press(physicalKeys(key))
        await holds(page, () => window.__app.useUI.getState().dialog === null, null, 2000)
      }
      if (!after.nameOpen) return { there: false, byKey, key, after }
      await page.keyboard.press('Escape')
      await holds(page, () => window.__app.useUI.getState().editing === null, null, 2000)
      await page.keyboard.press(physicalKeys(key))
      if (!(await holds(page, inCard, HOOKS.card, 1500))) return { there: false, byKey, key, after }
    }
  }
  const buttons = await page.evaluate((card) => document.querySelectorAll(`${card} button`).length, HOOKS.card).catch(() => 0)
  for (let presses = 0; presses < buttons && !(await holds(page, keyboardOnButton, button, 300)) && (await holds(page, inCard, HOOKS.card, 100)); presses++) await page.keyboard.press('Tab')
  return { there: await holds(page, keyboardOnButton, button, 400), byKey, key, after: after ?? (await has()) }
}

/** How the keyboard came to a button of the card, or why it did not, in one line. */
export function sayWay(way) {
  if (way.key === null) return 'the page gives no key for the list'
  if (way.byKey) return way.there ? `the key ${way.key}, then Tab` : `the key ${way.key} moved the keyboard into the card; Tab did not come to the button: the keyboard is on ${way.after.keyboard}`
  const stayed = `the key ${way.key} left the keyboard on ${way.after.keyboard}${way.after.holder ? ` (a ${way.after.holder})` : ''}${way.after.nameOpen ? ', where a name is open to type' : ''}${way.after.dialog ? `; the dialog ${way.after.dialog} opened` : ''}`
  return `${stayed}${way.after.nameOpen ? (way.there ? '; with the name closed by Escape the same key moved it into the card' : '; with the name closed by Escape it still did not come to the button') : ''}`
}

/* ------------------------------------- the list of tutorials, and the tab a row opens */

/**
 * In a page that holds a person's drawing, with the list open by a door: Enter on the row of a tutorial.
 * `meanwhile` is what the walk does between the press and the page (the tab is there by then; its page may be
 * held back). Answers the page that opens, or why none did.
 */
export async function throughTheList(context, page, id, door, meanwhile = null) {
  if (!(await holds(page, () => window.__app.useUI.getState().dialog === 'tutorials', null, LIMITS.small))) return { opened: null, why: `the list did not open from ${door}` }
  // The rows come a moment after the dialog is in the store (the list is a part of the app that loads at its
  // first opening), and the keyboard with them: both are waited for before a row is counted or a key pressed.
  const rowsOf = (rows) => [...document.querySelectorAll(rows)].map((row) => row.getAttribute('data-tutorial'))
  const onARow = (list) => !!document.activeElement?.closest(list) && document.activeElement.hasAttribute('data-tutorial')
  const onRow = (wantedId) => document.activeElement?.getAttribute('data-tutorial') === wantedId
  const offRow = (leftId) => document.activeElement?.getAttribute('data-tutorial') !== leftId
  if (!(await holds(page, (rows) => document.querySelectorAll(rows).length > 0, HOOKS.rows, LIMITS.small))) return { opened: null, why: `the list opened from ${door} with no row in it` }
  if (!(await holds(page, onARow, HOOKS.list, LIMITS.small))) return { opened: null, why: 'the keyboard did not come to a row of the list' }
  const listedRows = await page.evaluate(rowsOf, HOOKS.rows)
  if (!listedRows.includes(id)) return { opened: null, why: `the list has no row for ${id}: ${listedRows.join(', ')}` }
  // The list starts on the row that was left last, which may stand below the one wanted: up or down, a row a press.
  for (let presses = 0; presses < listedRows.length && !(await page.evaluate(onRow, id)); presses++) {
    const at = await page.evaluate(() => document.activeElement?.getAttribute('data-tutorial') ?? null)
    await page.keyboard.press(listedRows.indexOf(at) > listedRows.indexOf(id) ? 'ArrowUp' : 'ArrowDown')
    if (!(await holds(page, offRow, at, LIMITS.small))) break
  }
  if (!(await holds(page, onRow, id, LIMITS.small))) return { opened: null, why: `the keyboard is not on the row of the tutorial: it is on ${say(await page.evaluate(() => document.activeElement?.getAttribute('data-tutorial') ?? document.activeElement?.tagName ?? 'nothing'))}` }
  const coming = context.waitForEvent('page', { timeout: LIMITS.page }).catch(() => null)
  await page.keyboard.press('Enter')
  if (meanwhile) await meanwhile()
  const opened = await coming
  return opened ? { opened, why: null } : { opened: null, why: 'Enter on the row opened no page' }
}

/**
 * Holds the page of a tutorial's tab back at the server's door: the tab is there and its page is not, for as
 * long as the walk says. `reached(limit)` answers whether the tab has asked for its page; `letThrough()` lets
 * that page and every later one pass, and answers how long the first was held, in milliseconds.
 */
export async function holdTutorialPages(context) {
  let open = () => {}
  const gate = new Promise((resolve) => (open = resolve))
  let arrive = () => {}
  const arrived = new Promise((resolve) => (arrive = resolve))
  let since = null
  let heldFor = null
  await context.route(/[?&]tutorial=/, async (route) => {
    if (route.request().isNavigationRequest()) {
      since ??= Date.now()
      arrive(true)
      await gate
    }
    await route.continue().catch(() => {})
  })
  return {
    reached: (limit) => Promise.race([arrived, new Promise((resolve) => setTimeout(() => resolve(false), limit))]),
    letThrough: () => {
      if (since !== null) heldFor ??= Date.now() - since
      open()
      return heldFor
    },
  }
}
