import type { Roadmap } from '../../api/roadmap'
import { roadmapHtml, roadmapMarkdown } from '../../api/roadmapText'
import { copyText } from '../agent/copy'

/**
 * Puts the roadmap on the clipboard in ONE write of two kinds: the Markdown as plain text, and a real table as
 * HTML, so that pasted into a mail or a document it is a table a client reads and not rows of pipes. Where the
 * browser cannot write two kinds, the Markdown alone. Resolves to whether it got there.
 */
export async function copyRoadmap(roadmap: Roadmap): Promise<boolean> {
  const text = roadmapMarkdown(roadmap)
  if (typeof ClipboardItem !== 'function' || typeof navigator.clipboard?.write !== 'function') return copyText(text)
  try {
    const kinds = { 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([roadmapHtml(roadmap)], { type: 'text/html' }) }
    await navigator.clipboard.write([new ClipboardItem(kinds)])
    return true
  } catch {
    return copyText(text)
  }
}
