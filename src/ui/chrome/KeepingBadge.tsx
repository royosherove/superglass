import { AppWindow, CircleDashed, FileCheck, FolderCheck, FolderSync, TriangleAlert } from 'lucide-react'
import { useRef, useState } from 'react'
import { runCommand } from '../../commands/registry'
import { Button, Tooltip } from '../kit'
import type { Keeping } from './keeping'
import { useCommand } from './useCommand'
import { useWhereKept } from './useKeeping'
import { wordsAreAway } from './wholeWords'

/** One picture per place, so the place can be told at a glance and when the words have given way. */
function KeepingIcon({ state }: { state: Keeping }) {
  if (state.tone === 'risk') return <TriangleAlert />
  if (state.place === 'workspace') return state.tone === 'safe' ? <FolderCheck /> : <FolderSync />
  if (state.place === 'file') return <FileCheck />
  if (state.untouched) return <CircleDashed />
  return <AppWindow />
}

/**
 * Beside the diagram's name: where the diagram on the stage is kept and whether it is safe (finding files-6).
 * Always there, so a warning that matters stays for as long as it is true. Pressing it saves the diagram to a
 * file, which is the way out of every state that is not safe.
 *
 * Where the bar has no room for the words beside the name, the picture stands alone (`wholeWords.ts`,
 * chrome.css) and the tooltip opens with the words, so nothing is said only by a picture.
 */
export function KeepingBadge() {
  const state = useWhereKept()
  const save = useCommand('file.save')
  const button = useRef<HTMLButtonElement>(null)
  /** Whether only the picture was showing when the pointer or the keyboard last came to it. */
  const [pictureOnly, setPictureOnly] = useState(false)

  /** Looked at when the tooltip is about to be wanted, so it is true of the bar as it is now. */
  const lookAtWords = () => setPictureOnly(wordsAreAway(button.current))

  return (
    <Tooltip
      content={
        pictureOnly ? (
          <>
            <span className="chrome-tip__lead">{state.label}</span>
            {state.detail}
          </>
        ) : (
          state.detail
        )
      }
      shortcut={save.chord}
      side="bottom"
    >
      <Button
        variant="ghost"
        size="sm"
        icon={<KeepingIcon state={state} />}
        className="chrome-keeping"
        data-tone={state.tone}
        data-place={state.place}
        // The words first, so speech and voice control match what is on screen; then what pressing it does.
        aria-label={`${state.label}. Save the diagram to a file`}
        disabled={save.registered && !save.enabled}
        ref={button}
        onPointerEnter={lookAtWords}
        onFocus={lookAtWords}
        onClick={() => runCommand('file.save')}
      >
        {state.label}
      </Button>
    </Tooltip>
  )
}
