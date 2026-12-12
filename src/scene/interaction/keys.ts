/** Keyboard rules of the stage that are not commands. */

const MODIFIER_KEYS = new Set(['Shift', 'Alt', 'Meta', 'Control'])

export function isModifierKey(e: KeyboardEvent): boolean {
  return MODIFIER_KEYS.has(e.key)
}
