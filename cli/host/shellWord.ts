import { LINE_PLACE } from '../../src/api/connect'

/**
 * What stands in a line to copy where a word cannot be said, for each thing that such a line names: one plain
 * word of capital letters and hyphens, which says what belongs there. Every shell hands such a word on as it is.
 */
export const PLACE = {
  folder: 'YOUR-FOLDER',
  launcher: 'THE-LAUNCHER-OF-THIS-INSTALLATION',
  script: LINE_PLACE.script.word,
  chromium: 'THE-CLI-JS-OF-PLAYWRIGHT-CORE',
} as const

/** One word for a shell: made in src/api/shellWord.ts, which the page reads too, and handed on here. */
export { quoted } from '../../src/api/shellWord'
