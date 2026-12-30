import { isTextInput } from '../../commands/registry'
import { firstFew } from '../../drop/words'
import { fileWords } from '../../files/words'
import type { Stored } from '../../remote/files'
import { useUI } from '../../store/uiStore'
import { hasOpenPopup, inFloatingLayer } from '../../ui/kit/focus'
import { addingWords } from './dropFiles'
import { notify } from './notify'

/** The drawing's own reasons to take no file, which a drop says file by file: what it says once, at its end, of the files past the first few. */
const MORE_NOT_ADDED = { 'table-full': fileWords.tableFullMore, 'inside-full': fileWords.insideFullMore } as const
type NamedRefusal = keyof typeof MORE_NOT_ADDED
const NAMED_REFUSALS = Object.keys(MORE_NOT_ADDED) as NamedRefusal[]
const isNamed = (why: string | undefined): why is NamedRefusal => why !== undefined && Object.hasOwn(MORE_NOT_ADDED, why)

/** A drop while its files are added one after another, as the loop that adds them sees it. */
export interface UnderWay {
  /** Says the line of a drop of many files anew, so that it stands for as long as files are added. */
  says(): void
  /** Whether Esc was pressed since the adding began. */
  stopped(): boolean
  /**
   * Told of a file that the store refused. Answers whether the drop says it: a reason that many files of one drop
   * share is the drop's to say, any other is said by whoever asked the store.
   */
  refused(refusal: Extract<Stored, { ok: false }>): boolean
}

/**
 * Whether a key is another surface's than the drawing's, by the kit's own answers (src/ui/kit/focus.ts): it was
 * pressed in a field; inside a floating layer, which a menu, the list of a select, a popover and a dialog are (the
 * list of commands is a dialog); or on the button whose own menu or list is open.
 */
function ownedElsewhere(target: EventTarget | null): boolean {
  return isTextInput(target) || (target instanceof Element && (inFloatingLayer(target) || hasOpenPopup(target)))
}

/**
 * Begins the adding of the `files` files of one drop. Esc on the drawing ends it at its next file: the listener
 * stands on the window until `ends` is called and takes the key from nobody, so whatever else Esc does, it still
 * does; an Esc that another surface owns ends nothing. A drop of one file has no next file and is not listened
 * for. A drop of many files says the key in a line of its own (`addingWords`), which goes with the drop: nothing
 * of it is always shown. Of the files that the drawing refused, because its table is full or because it keeps no
 * more inside itself, the first few are said by their names as they come, and `ends` says once how many more
 * there were; of the files past the server's bound of a minute `ends` says once how many. The diagrams of a drop
 * are opened in the same way, with a line of their own (`openingWords`).
 */
export function dropUnderWay(files: number, line = addingWords(files)): UnderWay & { ends(): void } {
  let stopped = false
  /** The sentence of each file that the drawing refused, by why; and how many files the server refused at its bound. */
  const notAdded: Record<NamedRefusal, string[]> = { 'table-full': [], 'inside-full': [] }
  let pastTheBound = 0
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && !ownedElsewhere(event.target)) stopped = true
  }
  if (files > 1) window.addEventListener('keydown', onKey, true)
  return {
    says: () => {
      if (line) useUI.getState().toast(line)
    },
    stopped: () => stopped,
    refused: ({ error, why }) => {
      if (isNamed(why)) {
        notAdded[why].push(error)
        if (firstFew(notAdded[why]).more === 0) notify(error, 'error')
      }
      if (why === 'too-many') pastTheBound += 1
      return why !== undefined
    },
    ends: () => {
      window.removeEventListener('keydown', onKey, true)
      const ui = useUI.getState()
      const up = ui.toasts.find((toast) => toast.message === line)
      if (up) ui.dismissToast(up.id)
      for (const why of NAMED_REFUSALS) {
        const { more } = firstFew(notAdded[why])
        if (more > 0) notify(MORE_NOT_ADDED[why](more), 'error')
      }
      if (pastTheBound > 0) notify(fileWords.tooManyOf(pastTheBound), 'error')
    },
  }
}
