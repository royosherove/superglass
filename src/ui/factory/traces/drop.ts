import { HEAD, headKind, isRefusal, TRACE_LIMITS } from '../../../factory/traces'
import type { RefusalWhy } from '../../../factory/traces'
import { openFromFile } from '../../../persistence'
import { useUI } from '../../../store/uiStore'
import { openFile, openRead, readOnDrawing, refuseWith } from './open'

/**
 * A file let go on the app, in AI factory (docs/traces.md): what it is, is told from what is in it, never from
 * its name. The first 1,024 characters say whether it is a diagram, a run or a trace; a file whose head does
 * not tell is asked of the reader. A diagram is never parsed here: it goes to `openFromFile` as it always did.
 * A trace or a run file goes the way of every recorded run. Nothing of the file is sent anywhere.
 */

/** What a dropped file turned out to be: a diagram (the caller opens it as today), a trace or a run (taken care of here), or neither. */
export type Dropped = 'diagram' | 'trace' | 'neither'

/** The refusals that say nothing of what the file IS: for a dropped file the caller's own words stand, as before this feature. */
const SAYS_NOTHING: ReadonlySet<RefusalWhy> = new Set<RefusalWhy>(['none', 'empty', 'notText', 'tooLarge'])

/** Tells a dropped file, and opens it where it is a trace or a run file. */
export async function takeDropped(file: File): Promise<Dropped> {
  let head: string
  try {
    // A character is four bytes at the most: enough bytes for the characters the head is told by.
    head = (await file.slice(0, HEAD * 4).text()).slice(0, HEAD)
  } catch {
    return 'neither'
  }
  const kind = headKind(head)
  if (kind === 'diagram') return 'diagram'
  if (kind === 'trace' || kind === 'run') {
    await openFile(file)
    return 'trace'
  }
  // The head did not tell: the reader is asked, under the limit.
  if (file.size > TRACE_LIMITS.text) return 'neither'
  let text: string
  try {
    text = await file.text()
  } catch {
    return 'neither'
  }
  const read = readOnDrawing(text, file.name)
  if (!isRefusal(read)) {
    openRead(read)
    return 'trace'
  }
  if (read.why === 'diagram') return 'diagram'
  if (SAYS_NOTHING.has(read.why)) return 'neither'
  // A kind that is named and not read yet: one toast that says what it is.
  refuseWith(read.say, text)
  return 'trace'
}

function carriesFiles(e: DragEvent): boolean {
  return !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')
}

/** Every file that is held is a picture, as far as the browser says before the drop: a picture belongs on the stage. */
function onlyPictures(e: DragEvent): boolean {
  const files = Array.from(e.dataTransfer?.items ?? []).filter((item) => item.kind === 'file')
  return files.length > 0 && files.every((item) => item.type.startsWith('image/'))
}

/**
 * Observe's Trace dock and its tab take a trace file too: the two places a person aims at. Their own `dragover`
 * and `drop`, which the window's refusal passes over (it leaves a handled event alone). Pictures are left to the
 * stage, and nothing is taken in Basic or while a capture is in progress. Answers the way to stop listening.
 */
export function takeDrops(el: HTMLElement): () => void {
  const mine = (e: DragEvent): boolean => carriesFiles(e) && useUI.getState().appMode === 'factory' && !useUI.getState().exporting && !onlyPictures(e)
  const onOver = (e: DragEvent): void => {
    if (!mine(e) || !e.dataTransfer) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }
  const onDrop = (e: DragEvent): void => {
    if (!mine(e)) return
    e.preventDefault()
    const file = Array.from(e.dataTransfer?.files ?? []).find((one) => !one.type.startsWith('image/'))
    if (!file) return
    void takeDropped(file).then((what) => {
      // A diagram let go here opens as it does on the stage.
      if (what === 'diagram') void openFromFile(file)
      else if (what === 'neither') void openFile(file)
    })
  }
  el.addEventListener('dragover', onOver)
  el.addEventListener('drop', onDrop)
  return () => {
    el.removeEventListener('dragover', onOver)
    el.removeEventListener('drop', onDrop)
  }
}
