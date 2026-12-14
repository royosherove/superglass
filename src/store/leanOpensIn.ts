import { browserKey, savedChoice, saveText } from './browserMemory'
import { leanInUse } from './shellChoice'
import { useUI } from './uiStore'
import type { AppMode } from './uiStore'

/*
 * WHICH OF THE APP'S TWO INTERFACES THE SIMPLE UI (UI-v2) IS IN. In the simple UI a person works on a plain
 * diagram, Basic, unless they ask for AI factory: a browser that never was in the simple UI comes to Basic, by
 * the page's start or by the switch from the classic UI (but for a switch made while a phase holds the stage:
 * the phase is kept, and with it the interface the person is in). From then on this browser keeps which of the two the
 * simple UI was last in, under a key of the simple UI's own, written as the simple UI goes to one and as a
 * person leaves it: a page that starts in the simple UI opens there, and a switch between the classic UI and
 * the simple one keeps the place a person is in.
 *
 * What the classic UI opens in is the store's own key (./uiStore.ts): nothing here writes it, so an interface
 * is laid here round the store's setter. And nothing is read as this file loads: the page's start says when.
 */

const KEY = browserKey('lean.interface')
const INTERFACES: readonly AppMode[] = ['basic', 'factory']
/** The plain diagram: where the simple UI is until a person asks for AI factory. */
const PLAIN: AppMode = 'basic'
/** What the browser's memory answers where it keeps none of the two. */
const NEVER = 'never'

/** The interface the simple UI was last in, in this browser; null where it never was in use here. */
function lastIn(): AppMode | null {
  const kept = savedChoice<AppMode | typeof NEVER>(KEY, INTERFACES, NEVER)
  return kept === NEVER ? null : kept
}

/** While the simple UI is in use, this browser keeps the interface it is in. */
function keep(): void {
  const { appMode } = useUI.getState()
  if (leanInUse() && lastIn() !== appMode) saveText(KEY, appMode)
}

function lay(appMode: AppMode): void {
  useUI.setState({ appMode })
}

/** What a page's address names of where it opens: its `app` and its `view`, as they are written there. */
export interface NamedByAddress {
  app: string | null
  view: string | null
}

/**
 * The page's start, once the interface in use is read. A page that starts in the simple UI opens where the
 * simple UI was last, and in Basic where it never was. An address that names an interface, which the start has
 * laid by then, or a view, which is AI factory's, is opened as named for this load alone: nothing is kept of it.
 *
 * @returns what ends the keeping that begins here: from the start on, the interface the simple UI goes to is kept
 */
export function openLeanInterface(named: NamedByAddress): () => void {
  if (leanInUse() && !INTERFACES.some((one) => one === named.app)) {
    if (named.view !== null) lay('factory')
    else {
      lay(lastIn() ?? PLAIN)
      keep()
    }
  }
  return useUI.subscribe((now, before) => {
    if (now.appMode !== before.appMode) keep()
  })
}

/**
 * A person's switch brought the simple UI: the first time in this browser to Basic, and every later time the
 * place a person is in is kept. Before a room nothing moves: what is shown there is what the simple UI is in.
 * Nor where a phase holds the stage: a person who looks at the drawing as of one of its phases keeps that phase
 * and the interface they are in.
 */
export function leanCameBySwitch(): void {
  const { presenting, phaseHolds } = useUI.getState()
  if (lastIn() === null && !presenting && phaseHolds === null) lay(PLAIN)
  keep()
}

/** A person's switch is about to leave the simple UI: this browser keeps where it was, also where the page's address had named it for one load. */
export function leanIsLeftBySwitch(): void {
  keep()
}
