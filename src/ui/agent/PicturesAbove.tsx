import { TriangleAlert, X } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import { flushSync } from 'react-dom'
import { closeLarge, showLarge, useShownLarge } from '../explain/shownLarge'
import type { ShownLarge } from '../explain/shownLarge'
import { showLarger } from '../explain/words'
import type { FileToFind } from '../../remote/agent'
import { Button, IconButton, StatusLine, Tooltip } from '../kit'
import { focusAgentChat } from './actions'
import { agent, useAgent } from './agent'
import { sendAsFile } from './files'
import type { WaitingPicture } from './pictures'
import './pictures.css'
import { PutAway } from './States'
import { folderInUse, harnessInUse } from './store'
import { asFileNotPicture, PICTURE_TO_SEND, PICTURES_WAIT, removePicture, USE_ITS_PATH, useItsPathOf, waitingName, waitingTitle } from './words'
import { messageBox, typeInto, typesACharacter } from './wordsIntoBox'

const NONE: readonly WaitingPicture[] = []

/**
 * While the large view shows the pictures that wait, a person may begin to write what the agent should do with
 * them. A character typed then closes the view and is the message's first: it is laid in the message box, and the
 * keyboard goes with it. The window hears the key before the view does: the view is a dialog, which keeps every
 * key from the app, and its "Close" holds the keyboard. Space stays "Close"'s and the arrows stay the view's.
 */
function useLettersCloseTheLargeView(large: readonly ShownLarge[], strip: RefObject<HTMLElement | null>): void {
  const shown = useShownLarge((s) => s.shown?.pictures === large)
  useEffect(() => {
    if (!shown) return
    const typed = (key: KeyboardEvent): void => {
      const panel = strip.current?.closest('[data-agent-panel]')
      const box = panel ? messageBox(panel) : null
      if (box === null || !typesACharacter(key)) return
      key.preventDefault()
      key.stopPropagation()
      // The view is gone, and has given the keyboard back to its thumbnail, before the letter is laid: the box keeps it.
      flushSync(closeLarge)
      typeInto(box, key.key, agent.setDraft)
    }
    window.addEventListener('keydown', typed, true)
    return () => window.removeEventListener('keydown', typed, true)
  }, [shown, strip])
}

/** Beside a waiting picture that came from a file: one press sends that file with the message in place of the picture. */
function UseItsPath({ picture, file, folder }: { picture: string; file: FileToFind; folder: boolean }) {
  return (
    <Tooltip content={asFileNotPicture(file.name, folder)}>
      <Button size="sm" variant="ghost" aria-label={useItsPathOf(file.name)} onClick={() => void sendAsFile(picture, file)}>
        {USE_ITS_PATH}
      </Button>
    </Tooltip>
  )
}

/**
 * The pictures that wait to go with the next message, above the message box: a thumbnail for each, which a
 * press shows large before it leaves, "Use its path…" where it came from a file, and its x; a grey square for each picture the door is still reading; and
 * under the row ONE sentence at the most: why a paste brought nothing or not all of it, else what the agent in
 * use says of pictures. NOTHING where no picture waits, none is read and no trouble stands: the composer's
 * nodes are then what they were. Every press that takes a thing off ends with the keyboard in the box, so that
 * the next paste is the chat's again; and so does Esc on any button here (a thumbnail, its x, "Put away"), as on
 * every button of the foot (./Composer.tsx hears it). A letter typed while the large view of these pictures stands
 * open closes it and begins the message.
 */
export function PicturesAbove({ diagram }: { diagram: string }) {
  const waiting = useAgent((s) => s.pictures[diagram] ?? NONE)
  const reading = useAgent((s) => s.readingPictures[diagram] ?? 0)
  const trouble = useAgent((s) => s.pictureTrouble[diagram] ?? null)
  const inUse = useAgent((s) => harnessInUse(s))
  const folder = useAgent((s) => folderInUse(s, diagram) !== null)
  const strip = useRef<HTMLDivElement>(null)
  const large = useMemo(() => waiting.map((picture) => ({ src: picture.data, alt: PICTURE_TO_SEND })), [waiting])
  useLettersCloseTheLargeView(large, strip)
  if (waiting.length === 0 && reading === 0 && trouble === null) return null
  const note = waiting.length > 0 ? (inUse?.pictureNote ?? null) : null
  return (
    <div ref={strip} className="agent__pictures">
      {(waiting.length > 0 || reading > 0) && (
        <ul className="agent__pictures-wait" aria-label={PICTURES_WAIT}>
          {waiting.map((picture, at) => (
            <li key={picture.key}>
              <Tooltip content={waitingTitle(at + 1, waiting.length, picture, inUse?.name ?? null)}>
                <button type="button" className="agent__pictures-show" aria-label={showLarger(waitingName(at + 1, waiting.length))} onClick={() => showLarge(large, at)}>
                  <img src={picture.data} alt="" decoding="async" draggable={false} />
                </button>
              </Tooltip>
              {picture.file && <UseItsPath picture={picture.key} file={picture.file} folder={folder} />}
              <IconButton
                size="sm"
                icon={<X />}
                label={removePicture(at + 1)}
                onClick={() => {
                  agent.removePicture(picture.key)
                  // The button is about to go: the keyboard moves to the box, where the next paste is the chat's.
                  focusAgentChat()
                }}
              />
            </li>
          ))}
          {Array.from({ length: reading }, (_, at) => (
            <li key={`reading-${at}`} className="agent__pictures-reading" aria-hidden="true" />
          ))}
        </ul>
      )}
      {trouble !== null ? (
        <StatusLine tone="danger" className="agent__pictures-said" action={<PutAway toBox onPutAway={agent.putPictureTroubleAway} />}>
          {trouble}
        </StatusLine>
      ) : (
        note !== null && (
          <StatusLine icon={<TriangleAlert />} className="agent__pictures-said">
            {note}
          </StatusLine>
        )
      )}
    </div>
  )
}
