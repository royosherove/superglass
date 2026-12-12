/*
 * What the tests of AltGr stand on: the ways a browser off a Mac may report a key pressed with AltGr, and the
 * presses of a few keyboards, written once. AltGr is the key right of the space bar that types a third character
 * on many keyboards; Windows takes the Ctrl and Alt left of the space bar for it too.
 */

/** What a browser says is held beside the key. */
export const ALT_GR_REPORTED = {
  /** Ctrl, Alt and the state "AltGraph", with the character that AltGr types. */
  withCtrlAndAlt: { ctrlKey: true, altKey: true, modifierAltGraph: true },
  /** The state "AltGraph" alone, with that character: Chrome, Edge and Firefox on Windows today. */
  stateAlone: { modifierAltGraph: true },
  /** Ctrl and Alt with no such state and the key's own character: the left Ctrl and Alt where they type nothing. */
  leftKeys: { ctrlKey: true, altKey: true },
} as const satisfies Record<string, KeyboardEventInit>

export type AltGrReported = keyof typeof ALT_GR_REPORTED

interface AltGrPress {
  /** The character that the keyboard types with AltGr. */
  typed: string
  /** The character of the key without AltGr. */
  plain: string
  code: string
}

export const ALT_GR_PRESSES = {
  polishC: { typed: 'ć', plain: 'c', code: 'KeyC' },
  polishN: { typed: 'ń', plain: 'n', code: 'KeyN' },
  czechBrace: { typed: '}', plain: 'n', code: 'KeyN' },
  czechBracket: { typed: '[', plain: 'f', code: 'KeyF' },
  germanBracket: { typed: '[', plain: '8', code: 'Digit8' },
  czechLessThan: { typed: '<', plain: ',', code: 'Comma' },
  czechGreaterThan: { typed: '>', plain: '.', code: 'Period' },
  usInternationalQuestion: { typed: '¿', plain: '/', code: 'Slash' },
} as const satisfies Record<string, AltGrPress>

/** The key press of one of those keys as a browser of that kind reports it. */
export function altGrPress(press: keyof typeof ALT_GR_PRESSES, reported: AltGrReported): KeyboardEventInit {
  const { typed, plain, code } = ALT_GR_PRESSES[press]
  return { key: reported === 'leftKeys' ? plain : typed, code, ...ALT_GR_REPORTED[reported] }
}
