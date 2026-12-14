import { useEffect, useRef, useState } from 'react'
import { getCommand, runCommand } from '../../commands/registry'
import { NAME } from '../../name.mjs'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button, Tooltip } from '../kit'
import { KeepingBadge } from './KeepingBadge'
import { NameField } from './NameField'
import { useCommand } from './useCommand'
import { useFocusBack } from './useFocusBack'
import { useWholeWords, wordsAreCut } from './wholeWords'

/** The diagram's name as it is shown; the browser tab's title follows it. For whoever draws the name: the top bar's title, and the simple UI's top line. */
export function useDiagramName(): string {
  // A file from elsewhere may carry no name at all; there must still be something to read and to click.
  const name = useDoc((s) => s.doc.name.trim() || 'Untitled diagram')

  // The browser tab carries the name too, so the diagram can be found among other tabs and windows.
  useEffect(() => {
    document.title = `${name} – ${NAME.display}`
  }, [name])

  return name
}

/**
 * The field of "Rename", in the name's place: it keeps the new name and lowers the flag. It is laid for the diagram
 * that is on the stage: where another comes there while the field stands, the field goes, and what was typed is
 * kept on no other diagram. `onEnded` is told how the edit ended (see `useFocusBack`) before the field goes.
 */
export function DiagramNameField({ name, className, onEnded }: { name: string; className: string; onEnded?: (byKey: boolean) => void }) {
  const [id] = useState(() => useDoc.getState().doc.id)

  useEffect(
    () =>
      useDoc.subscribe((now) => {
        if (now.doc.id !== id) useUI.getState().setRenamingDocument(false)
      }),
    [id],
  )

  return (
    <NameField
      name={name}
      label="Diagram name"
      className={className}
      onFinish={(next, byKey) => {
        if (next && useDoc.getState().doc.id === id) useDoc.getState().renameDocument(next)
        onEnded?.(byKey)
        useUI.getState().setRenamingDocument(false)
      }}
    />
  )
}

/**
 * The diagram's name in the middle of the top bar, followed by where the diagram is kept. Click the name (or run
 * "Rename", which raises `useUI.renamingDocument`) to edit it in place: Enter or clicking away keeps the new
 * name, Esc puts the old one back.
 *
 * The name is the one thing the middle of the bar is for: the words beside it show only while both fit whole
 * (`wholeWords.ts`), and a name that is still too long for the bar can be read in full in its tooltip.
 */
export function DocumentTitle() {
  const name = useDiagramName()
  const renaming = useUI((s) => s.renamingDocument === true)
  const rename = useCommand('file.rename')
  const { button, began, ended } = useFocusBack(renaming)
  const title = useRef<HTMLDivElement>(null)
  /** Whether the name was cut short when the pointer or the keyboard last came to it: then its tooltip says it in full. */
  const [cut, setCut] = useState(false)

  useWholeWords(title)

  const startRenaming = () => {
    // Through the command when there is one, so anything it does besides raising the flag happens too.
    if (getCommand('file.rename')) runCommand('file.rename')
    else useUI.getState().setRenamingDocument(true)
  }

  /** Looked at when the tooltip is about to be wanted, so it is true of the bar as it is now. */
  const lookAtName = () => setCut(wordsAreCut(button.current))

  return (
    <div className="chrome-title" ref={title}>
      {renaming ? (
        <DiagramNameField name={name} className="chrome-title__field" onEnded={ended} />
      ) : (
        <Tooltip
          content={
            cut ? (
              <>
                <span className="chrome-tip__lead">{name}</span>
                Rename this diagram
              </>
            ) : (
              'Rename this diagram'
            )
          }
          shortcut={rename.chord}
          side="bottom"
        >
          <Button
            variant="ghost"
            className="chrome-title__name"
            // The visible name first, so speech and voice control match what is on screen.
            aria-label={`${name}. Rename diagram`}
            disabled={rename.registered && !rename.enabled}
            ref={button}
            onPointerEnter={lookAtName}
            onFocus={lookAtName}
            onClick={(e) => {
              began(e)
              startRenaming()
            }}
          >
            {name}
          </Button>
        </Tooltip>
      )}
      {/* Where this diagram is kept and whether it is safe: always there, beside the name it is about. */}
      <KeepingBadge />
    </div>
  )
}
