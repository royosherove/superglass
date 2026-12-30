import { browserKey, savedTabJson, writeTabItem } from '../../store/browserMemory'
import { isVersion } from './newer'
import { isShown } from './releaseNews'

/**
 * The version that this page's own press is installing. The tab keeps it over the load of the page that ends the
 * update, so that the page can say which version runs now; that is said once.
 */

const PRESSED_KEY = browserKey('update.pressed')

export interface PressedHere {
  version: string
  /** What is left for the person to do. */
  then: readonly string[]
}

/** What this page load knows by itself, for a tab that can keep nothing: undefined before its first press. */
let here: PressedHere | null | undefined

/** As the tab keeps it, held to its form. */
function kept(): PressedHere | null {
  const said = savedTabJson(PRESSED_KEY)
  if (typeof said !== 'object' || said === null) return null
  const { version, then } = said as Record<string, unknown>
  if (typeof version !== 'string' || !isVersion(version) || !Array.isArray(then) || then.length > 4 || !then.every((one): one is string => isShown(one, 400))) return null
  return { version, then }
}

export const pressedHere = (): PressedHere | null => (here === undefined ? kept() : here)

/** Keeps it, or with null forgets it. */
export function keepPressed(pressed: PressedHere | null): void {
  here = pressed
  writeTabItem(PRESSED_KEY, pressed && JSON.stringify(pressed))
}
