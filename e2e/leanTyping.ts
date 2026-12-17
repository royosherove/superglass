import type { Page } from '@playwright/test'
import { ui } from './helpers.ts'

/*
 * THE KIT OF THE SPECS OF A TYPED LETTER IN THE SIMPLE UI (e2e/lean-typing*.spec.ts): the addresses, the
 * selectors of the list of shapes, the ids of commands and the readers of the page that more than one subject of
 * those specs reads, each with the names that its comment says beside it. A new subject of typed letters is a
 * new spec that reads this kit; a name that one subject alone reads stays in its spec.
 */

/** A plain diagram in the simple UI, with a few shapes on it. */
export const PLAIN_WITH_SHAPES = 'shell=lean&app=basic&sample=tiny&mode=2d'
/** Build of AI factory in the simple UI, on the same drawing; and the plain diagram in the advanced UI. */
export const BUILD_WITH_SHAPES = 'shell=lean&sample=tiny&mode=2d'
export const ADVANCED_WITH_SHAPES = 'shell=full&app=basic&sample=tiny&mode=2d'
/** The command that gives the typed letters to the shortcuts, and back. */
export const LETTERS = 'view.shell.letters'
export const LINE = '[data-testid="lean-tools"]'
/** The list of shapes: its panel, its field, its rows and its names. */
export const LIST = '.lean-shapes'
export const FIELD = `${LIST} input`
export const ROWS = `${LIST} [role="option"]`
export const NAMES = `${LIST} .lean-shapes__names .lean-shapes__group:not(.lean-shapes__door)`
/** The field of a shape's name while it is open on the drawing. */
export const NAME = '[data-testid="label-editor"] textarea'
/** The sentence of the foot line. */
export const SENTENCE = '.app__status .chrome-status__hint'

export const inHand = (page: Page) => ui<string>(page, 'tool')
export const placing = (page: Page) => ui<unknown>(page, 'placing')
export const label = (page: Page, id: string): Promise<string> => page.evaluate((node) => window.__app.useDoc.getState().doc.nodes[node].label as string, id)

/** What the letters of a word would turn if they ran as shortcuts: the tool in the hand, the kind in it, the view, the drawing's settings, a run that plays. */
export const turnedByShortcuts = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const { tool, placing, viewMode } = window.__app.useUI.getState()
    return JSON.stringify([tool, placing, viewMode, window.__app.useDoc.getState().doc.settings, window.__app.factory.useRun.getState().playing])
  })
export const plays = (page: Page): Promise<boolean> => page.evaluate(() => window.__app.factory.useRun.getState().playing as boolean)
export const ticked = (page: Page): Promise<boolean> => page.evaluate((id) => window.__app.allCommands().find((command: { id: string }) => command.id === id).checked() as boolean, LETTERS)

/** Commands by their ids: the chat (src/ui/agent), the list of commands (src/commands/defs/help.ts), Settings (src/ui/settings/commands.ts), the interface hidden and shown, single-key shortcuts, the advanced bars in the simple UI (src/ui/lean/leanCommands.ts). */
export const CHAT = 'agent.chat'
export const FIND_A_COMMAND = 'help.palette'
export const OPEN_SETTINGS = 'file.settings'
export const HIDE_THE_INTERFACE = 'view.ui'
export const SINGLE_KEYS = 'help.singleKeys'
export const ADVANCED_BARS = 'view.shell.bars'

export const run = (page: Page, command: string): Promise<boolean> => page.evaluate((id) => window.__app.runCommand(id) as boolean, command)

export const titleOf = (page: Page, id: string): Promise<string> => page.evaluate((command) => window.__app.allCommands().find((one: { id: string }) => one.id === command).title as string, id)
/** The key of the list of commands as the foot's button “Find” prints it, its caps joined as a sentence joins them. */
export const findKey = async (page: Page): Promise<string> => (await page.locator('.lean-foot__find .k-kbd__key').allTextContents()).join(process.platform === 'darwin' ? '' : '+')
