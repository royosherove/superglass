import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { carriesFiles, droppedFiles } from '../../drop/carried'
import { useUI } from '../../store/uiStore'
import { agent } from './agent'
import { addFilesLetGo, whyNoFiles } from './files'

/**
 * Files dragged from a folder of the computer onto the Agent tab (docs/agent.md, "Files for a message"). The
 * root of the chat takes every drag that carries files, wherever on the tab the pointer is, so the browser never
 * opens a file that is let go there and the drawing beside the tab never hears of it. While the files are held
 * over a chat that takes files, the tab says so with a frame; let go, they go the road of "Add files to the
 * message" (./files.ts), which also says why where the chat takes none. Before the files are let go only their
 * count is read, and after it what the road asks of a chosen file: never a byte of what one holds. While someone
 * presents nothing is taken, as nothing is anywhere in the app.
 */

/** How many files are held, as far as the browser says before they are let go: some say none. */
function countOf(e: DragEvent): number {
  return Array.from(e.dataTransfer?.items ?? []).filter((item) => item.kind === 'file').length
}

/** The chat on the stage takes files, and its message box is on the tab. */
function tabTakesFiles(tab: HTMLElement): boolean {
  return whyNoFiles(agent.store.getState(), agent.chatKey()) === null && tab.querySelector('[data-agent-message]') !== null
}

/**
 * How many files are held over the chat whose root is `root`: null while none are, or while the chat takes none.
 * The count is 0 where the browser says none before the files are let go.
 */
export function useFilesHeld(root: RefObject<HTMLElement | null>): number | null {
  const [held, setHeld] = useState<number | null>(null)

  useEffect(() => {
    const tab = root.current
    if (!tab) return

    // Enter and leave fire for every element the pointer crosses inside the tab; the tab itself has been left
    // only when they balance out.
    let depth = 0
    const clear = () => {
      depth = 0
      setHeld(null)
    }
    const mine = (e: DragEvent): boolean => carriesFiles(e) && !useUI.getState().presenting

    const onEnter = (e: DragEvent) => {
      if (!mine(e)) return
      e.preventDefault()
      depth += 1
      setHeld(tabTakesFiles(tab) ? countOf(e) : null)
    }
    const onOver = (e: DragEvent) => {
      if (!mine(e) || !e.dataTransfer) return
      // Without this the browser refuses the drop: it is taken also where the chat takes no files, to say why.
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    }
    const onLeave = (e: DragEvent) => {
      if (!carriesFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) clear()
    }
    const onDrop = (e: DragEvent) => {
      if (!mine(e)) return
      e.preventDefault()
      clear()
      void addFilesLetGo(droppedFiles(e.dataTransfer))
    }
    // Enter and leave do not always pair up, so where the files really are has the last word: over the window
    // outside the tab, or let go there.
    const onElsewhere = (e: DragEvent) => {
      if (!(e.target instanceof Node && tab.contains(e.target))) clear()
    }
    // Dragged back out of the window altogether. Judged by position: not every browser says where a drag went.
    const onLeaveWindow = (e: DragEvent) => {
      const outside = e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight
      if (outside) clear()
    }
    // Escape ends a drag from a folder; where the browser hands the key over instead of saying that the files left, the key says so.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clear()
    }

    tab.addEventListener('dragenter', onEnter)
    tab.addEventListener('dragover', onOver)
    tab.addEventListener('dragleave', onLeave)
    tab.addEventListener('drop', onDrop)
    window.addEventListener('dragover', onElsewhere)
    window.addEventListener('drop', onElsewhere)
    window.addEventListener('dragleave', onLeaveWindow)
    window.addEventListener('keydown', onKey, true)
    return () => {
      tab.removeEventListener('dragenter', onEnter)
      tab.removeEventListener('dragover', onOver)
      tab.removeEventListener('dragleave', onLeave)
      tab.removeEventListener('drop', onDrop)
      window.removeEventListener('dragover', onElsewhere)
      window.removeEventListener('drop', onElsewhere)
      window.removeEventListener('dragleave', onLeaveWindow)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [root])

  return held
}
