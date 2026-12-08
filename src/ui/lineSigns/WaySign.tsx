import { isMixed } from '../inspector/mixed'
import type { MaybeMixed } from '../inspector/mixed'
import { SignPicture } from './SignPicture'

/**
 * The icon of the way the selected hand-offs are taken for, before the words that say it: the icon of the one
 * outcome they all ask for. Nothing for "any way that has no connector of its own", which has no icon, and
 * nothing for hand-offs that do not agree.
 */
export function WaySign({ on }: { on: MaybeMixed<string> }) {
  return isMixed(on) || on === '' ? null : <SignPicture outcome={on} />
}
