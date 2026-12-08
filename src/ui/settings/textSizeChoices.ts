import { useSyncExternalStore } from 'react'
import { browserKey, declaredKey, removeItem, savedFields, saveJson } from '../../store/browserMemory'
import { isUsual, readTextSize, sizesOf, USUAL } from './textSizeChoice'
import type { TextSize, TextStep } from './textSizeChoice'

/**
 * A person's own choice of how large the window's words are (./textSizeChoice.ts), as this browser keeps it: one
 * object under one key, and the page's root laid by it. It is theirs and not the drawing's: nothing of it is
 * saved in a drawing, and at the usual size nothing is kept and nothing is written on the page.
 */

const KEY = browserKey('textSize')

/** On the page's root while a larger step is in force: which one, for a sheet or a test that asks. */
const STEP_ATTRIBUTE = 'data-text-size'

let inUse: TextSize | null = null
/** Who draws by the choice: told whenever it changes. */
const readers = new Set<() => void>()

/** The choice in use: the browser's memory is read once, and the answer is the same object until a choice changes it. */
export function textSizeInUse(): TextSize {
  inUse ??= readTextSize(savedFields(KEY))
  return inUse
}

/** Tells a reader of the choice whenever it changes; the answer ends the telling. */
export function onTextSizeChange(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}

/** The choice in use, for a component that draws by it: drawn again when the choice changes. */
export function useTextSize(): TextSize {
  return useSyncExternalStore(onTextSizeChange, textSizeInUse)
}

/** Whoever draws by the choice hears that it changed. */
function tell(): void {
  for (const reader of [...readers]) reader()
}

/**
 * Writes the choice on the page's root: the five text sizes of the sheets set anew, in whole px, and the step
 * beside them. At the usual size all of it is taken away, so that the page is the one the sheets alone make.
 */
function lay(size: TextSize): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const usual = isUsual(size)
  for (const [name, px] of Object.entries(sizesOf(size.step))) {
    if (usual) root.style.removeProperty(`--text-${name}`)
    else root.style.setProperty(`--text-${name}`, `${px}px`)
  }
  if (usual) root.removeAttribute(STEP_ATTRIBUTE)
  else root.setAttribute(STEP_ATTRIBUTE, size.step)
  // What the properties leave behind when the last of them goes: an attribute with nothing in it. Asked of the
  // attribute itself: a browser writes it late, and one that was never written out cannot be taken away.
  if (root.getAttribute('style') === '') root.removeAttribute('style')
}

// A page that opens with a larger size is large at its first frame: this module is loaded before anything is
// drawn. At the usual size the root is not touched.
if (!isUsual(textSizeInUse())) lay(textSizeInUse())

// A second window of this browser follows a choice made in the first: the browser tells every other window which
// key changed (none when all it kept was cleared), never the window that wrote. What is kept is read anew.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', ({ key }) => {
    if (declaredKey(key) !== KEY && key !== null) return
    inUse = null
    lay(textSizeInUse())
    tell()
  })
}

/** The choice from now on: on the page at once, kept while it is not the usual size, nothing kept once it is, and whoever draws by it is told. */
function put(size: TextSize): void {
  inUse = size
  if (isUsual(size)) removeItem(KEY)
  else saveJson(KEY, size)
  lay(size)
  tell()
}

/** Makes the choice, at once. */
export function chooseTextSize(step: TextStep): void {
  if (textSizeInUse().step !== step) put({ ...textSizeInUse(), step })
}

/** Back to the usual size: nothing is kept in this browser and nothing is left on the page. */
export function resetTextSize(): void {
  if (!isUsual(textSizeInUse())) put(USUAL)
}
