import { Spinner } from '../../ui/kit'
import type { ExportWhat } from '../index'
import { useEntryText } from './hooks'
import { firstLines } from './settings'

export interface TextPreviewProps {
  /** What the text is of: the story, the results, the trace or the factory. */
  what: Exclude<ExportWhat, 'diagram'>
  /** An export is running: the text is not written again meanwhile. */
  paused: boolean
}

/**
 * Text has no options: the right-hand side shows the first lines of the text itself, as the file will have
 * them. They can be scrolled and selected; the whole text is the download.
 */
export function TextPreview({ what, paused }: TextPreviewProps) {
  const { text, busy, error } = useEntryText(what, paused)
  const shown = text === null ? null : firstLines(text)
  return (
    <div className="xd__text" aria-busy={busy}>
      {busy && <Spinner size="sm" label="Writing the text" />}
      {error && <span className="xd__preview-note">{error}</span>}
      {shown && shown.lines === '' && <span className="xd__preview-note">Nothing is written for this yet: the file would be empty.</span>}
      {shown && shown.lines !== '' && (
        // Focusable, so the keyboard can scroll it.
        <pre className="xd__text-lines" tabIndex={0} aria-label="The first lines of the text">
          {shown.lines}
        </pre>
      )}
      {shown && shown.more > 0 && <span className="xd__text-more">{shown.more === 1 ? 'and 1 more line' : `and ${shown.more.toLocaleString('en-US')} more lines`}</span>}
    </div>
  )
}
