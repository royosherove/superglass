/**
 * What a scroll up and down over the diagram does while no key is held: a
 * person's own choice, which may be to zoom in and out. Pure: the values, the
 * default, and which of the three messages that are said once an event calls for.
 *
 * - `zoom`: every scroll zooms about the pointer, whatever the device.
 * - `pan`: every scroll pans, a mouse wheel's too.
 * - `byDevice`: a mouse wheel zooms and two fingers on a track pad pan, as far as the events tell the two apart.
 */
export type Scroll = 'zoom' | 'pan' | 'byDevice'

/** The values, in the order a person is offered them. */
export const SCROLLS: readonly Scroll[] = ['zoom', 'pan', 'byDevice']

/**
 * No browser tells a Magic Mouse or a wheel made smooth by its driver from a track pad, so this is the one
 * default under which scrolling zooms with any mouse and nothing set.
 */
export const DEFAULT_SCROLL: Scroll = 'zoom'

/** What the stage took a scroll's device for (`wheelKind` of src/scene/stage/input.ts). */
export type ScrollDevice = 'trackpad' | 'mouse'

/** What a scroll did: it zoomed, it panned by both its parts, or it panned sideways alone. */
export type ScrollDid = 'zoom' | 'pan' | 'sideways'

/**
 * A message said once in a browser, to the person a choice surprises: `zoomed` when a scroll that looks like a
 * track pad's zooms under the default, `panned` when one pans by the device, `wheelPanned` when a mouse wheel
 * pans because every scroll does.
 */
export type ScrollMessage = 'zoomed' | 'panned' | 'wheelPanned'

/** The messages, each with the choice its sentence names as the way out. */
export const MESSAGE_NAMES: Readonly<Record<ScrollMessage, Scroll>> = {
  // Not `pan`: under it the same person's mouse would pan too.
  zoomed: 'byDevice',
  panned: 'zoom',
  wheelPanned: 'byDevice',
}

/** The message a scroll calls for, if any: what the choice made it do against what its device seemed to be. */
export function messageOwed(choice: Scroll, device: ScrollDevice, did: ScrollDid): ScrollMessage | null {
  if (choice === 'zoom') return did === 'zoom' && device === 'trackpad' ? 'zoomed' : null
  if (choice === 'byDevice') return did === 'pan' ? 'panned' : null
  return device === 'mouse' ? 'wheelPanned' : null
}
