/**
 * What a person reads for a shape theme: an icon set. The commands' titles and what they say after a change
 * (./themes.ts), the second line of the canvas's command (./canvas.ts), the View menu's row
 * (src/ui/chrome/menuSpec.ts), the Design tab's field (src/ui/inspector/DiagramSections.tsx) and the rail's field
 * (src/ui/rail/ThemeSwitcher.tsx) read the words here. No import: the file is words.
 */

/** The thing's name: a field's label, the View menu's row, and the first words of each set's command and of what is said after a change. */
export const ICON_SET = 'Icon set'

/** The step to the next set: its command's title, the last row of the menu's list and the tip of the field's button. */
export const NEXT_ICON_SET = 'Next icon set'

/** The word the thing had before. The list of commands still takes it for the name of the thing's commands: "theme" typed whole leads with them, as it did while their titles said it. */
export const OLD_NAME = 'theme'

/** The words the titles had before, as keywords of each command, and of the canvas's, whose second line said them: "shape theme" still finds every one of them. */
export const OLD_WORDS = `shape ${OLD_NAME}`
