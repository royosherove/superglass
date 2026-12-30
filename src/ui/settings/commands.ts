import type { CommandDef } from '../../commands/meta'
import { useUI } from '../../store/uiStore'
import { CARD_STAY_PART, CARD_STAY_TITLE } from './CardStayPart'
import { CONNECTIONS_PART_ID, CONNECTIONS_TITLE } from './connectionsWords'
import { LINE_TEXT_SIZE_PART_ID } from './LineTextSizePart'
import { openSettingsAt } from './openAt'
import { scrollCommands } from './scrollCommands'
import { PACKS_TAB, THIS_DRAWING_HEADING } from './tabs'
import { textSizeCommands } from './textSizeCommands'
import { SETTINGS_FOR_THIS_DRAWING, SETTINGS_TITLE, TAB_PACKS, TEXT_SIZES_IN_DRAWING } from './words'
import { ZONE_WALLS_PART, ZONE_WALLS_TITLE } from './ZoneWallPart'

/** The command that opens Settings: what leads to the dialog runs it or names it by this. */
export const OPEN_SETTINGS = 'file.settings'

/** The command that opens Settings at its part "Zone walls". */
export const OPEN_ZONE_WALLS = 'settings.zoneWalls'

/** The command that opens Settings at its part "Card of a shape". */
export const OPEN_CARD_STAY = 'settings.cardStay'

/** The command that opens Settings at its part "Connections". */
export const OPEN_CONNECTIONS = 'settings.connections'

/** The command that opens Settings at its tab "Packs". */
export const OPEN_ICON_PACKS = 'settings.iconPacks'

/** The command that opens Settings at the text sizes of a drawing. */
export const OPEN_DRAWING_TEXT_SIZES = 'settings.drawingTextSizes'

/** The command that opens Settings at what is saved with the drawing. */
export const OPEN_THIS_DRAWING = 'settings.thisDrawing'

/**
 * Nothing else is in the way: no dialog is open, or Settings itself (its key closes it again), the list of
 * commands (a row chosen there runs once the list has closed) or the shortcuts sheet, whose button leads here.
 */
function free(): boolean {
  const open = useUI.getState().dialog
  return open === null || open === 'settings' || open === 'palette' || open === 'shortcuts'
}

/** Opens Settings, or closes it when it is open. */
function toggleSettings(): void {
  const ui = useUI.getState()
  ui.openDialog(ui.dialog === 'settings' ? null : 'settings')
}

/**
 * "Settings…". Its chord is the app's wherever it is pressed, in a field and in a
 * dialog too: a browser that knows Cmd+, opens its own settings on it. While presenting it is silent like every
 * key that is not a clicker's, and still kept from the browser.
 */
export function settingsCommands(): CommandDef[] {
  return [
    {
      id: OPEN_SETTINGS,
      title: SETTINGS_TITLE,
      group: 'File',
      keys: ['Mod+,'],
      // Only what finds a dialog: "pan", "rotate", "turn" and "drag" are other commands' words.
      keywords: 'preferences options mouse pointer track pad trackpad gestures',
      allowInInputs: true,
      allowInDialogs: true,
      run: toggleSettings,
      enabled: free,
      // No "pan", "rotate" or "drag" here either: the list finds a row by its second line too.
      meta: { hint: 'Mouse gestures, zone walls, start and end flags, text size' },
    },
    {
      // A person who types what they see finds the setting: Settings opens at the part, the keyboard on its first row.
      id: OPEN_ZONE_WALLS,
      title: `${ZONE_WALLS_TITLE}…`,
      group: 'File',
      keywords: 'wall size thicker thinner',
      run: () => openSettingsAt(ZONE_WALLS_PART),
      enabled: free,
      meta: { hint: 'How large the walls of a zone are drawn: Settings opens at that part' },
    },
    {
      // The part stands last in Settings and its heading has one of a person's words for this card: the others find it here.
      id: OPEN_CARD_STAY,
      title: `${CARD_STAY_TITLE}…`,
      group: 'File',
      keywords: 'card hover minimap small map tooltip stays',
      run: () => openSettingsAt(CARD_STAY_PART.id),
      enabled: free,
      meta: { hint: 'How long a shape’s card and its small map stay: goes to that part of Settings' },
    },
    {
      // The part's heading is its own word: typed whole it leads with the command, and until then the command stands behind what was found (a family of
      // ../../commands/palette/stepsAside.ts: "conn" is on its way to the connector's tool). "agent", "model" and "effort" lead to the chat's own three commands.
      id: OPEN_CONNECTIONS,
      title: `${CONNECTIONS_TITLE}…`,
      group: 'File',
      run: () => openSettingsAt(CONNECTIONS_PART_ID),
      enabled: free,
      meta: { hint: 'What answers in the chat: Settings opens at that part' },
    },
    {
      // The tab has no row of a menu: a person finds it here, by its name, by the title it had (../../commands/oldTitles.ts) or by a word for a pack (wordings of ../../commands/palette/alsoSaid.ts). Until
      // "pack" or "packs" is typed whole it stands behind what was found (a family of ../../commands/palette/stepsAside.ts): "pac" is on its way to the shape "Package", and "ico" to an icon set.
      id: OPEN_ICON_PACKS,
      title: `${TAB_PACKS}…`,
      group: 'File',
      run: () => openSettingsAt(PACKS_TAB),
      enabled: free,
      meta: { hint: 'What is installed, where it is kept and how to add more: Settings opens at that tab' },
    },
    ...textSizeCommands(free),
    {
      // The three sizes stand behind the heading of what is saved with the drawing, under its look: Settings opens with that heading open and the keyboard in the
      // size of the text on lines, the size of the text on shapes right over it. "text size" asks
      // for it and for the command of the interface's text alike (wordings of ../../commands/palette/alsoSaid.ts): it is listed after the four of that text and so stands right under theirs.
      id: OPEN_DRAWING_TEXT_SIZES,
      title: `${TEXT_SIZES_IN_DRAWING}…`,
      group: 'File',
      run: () => openSettingsAt(LINE_TEXT_SIZE_PART_ID),
      enabled: free,
      meta: { hint: 'How large the text on lines, shapes and layers is, in Settings' },
    },
    {
      // What is saved with the drawing stands behind one heading of the tab "Look": Settings opens with that heading open and the keyboard on its line, so
      // that no arrow key changes the drawing before a person went to a choice. Until its title is typed it stands behind what was found (a family of ../../commands/palette/stepsAside.ts).
      id: OPEN_THIS_DRAWING,
      title: `${SETTINGS_FOR_THIS_DRAWING}…`,
      group: 'File',
      run: () => openSettingsAt(THIS_DRAWING_HEADING),
      enabled: free,
      meta: { hint: 'Look and text sizes saved with this drawing: Settings opens there' },
    },
    ...scrollCommands(),
  ]
}
