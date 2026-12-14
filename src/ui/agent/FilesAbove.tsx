import { X } from 'lucide-react'
import { fileNameOfPath } from '../../api/chatFiles'
import { IconButton, StatusLine, Tooltip } from '../kit'
import { focusAgentChat } from './actions'
import { agent, useAgent } from './agent'
import './files.css'
import { PutAway } from './States'
import { fileLiesAt, FILES_WAIT, LOOKING_FOR_FILES, removeFile, STOP_LOOKING } from './words'

const NONE: readonly string[] = []

/**
 * The files that wait to go with the next message, above the message box: a chip for each, which is the file's
 * name and its x, and under the row ONE sentence at the most: why a chosen file was not added. A resting pointer
 * is told where the file lies, and so is a screen reader after the name. While the server looks for chosen
 * files a waiting line stands above the chips, with an x that gives the search up. NOTHING where no file waits,
 * no search runs and no sentence stands: the composer's nodes are then what they were. A press that takes a thing
 * off ends with the keyboard in the message box, as for the pictures that wait (./PicturesAbove.tsx).
 */
export function FilesAbove({ diagram }: { diagram: string }) {
  const waiting = useAgent((s) => s.files[diagram] ?? NONE)
  const trouble = useAgent((s) => s.fileTrouble[diagram] ?? null)
  const looking = useAgent((s) => s.lookingForFiles[diagram] !== undefined)
  if (waiting.length === 0 && trouble === null && !looking) return null
  return (
    <div className="agent__files">
      {looking && (
        <StatusLine
          busy
          className="agent__files-looking"
          action={
            <IconButton
              size="sm"
              icon={<X />}
              label={STOP_LOOKING}
              onClick={() => {
                agent.giveUpFiles()
                // The line is about to go: the keyboard moves to the box, where the message is written.
                focusAgentChat()
              }}
            />
          }
        >
          {LOOKING_FOR_FILES}
        </StatusLine>
      )}
      {waiting.length > 0 && (
        <ul className="agent__files-wait" aria-label={FILES_WAIT}>
          {waiting.map((path) => {
            const name = fileNameOfPath(path)
            return (
              <li key={path} className="agent__file" data-agent-file="">
                <Tooltip content={path}>
                  <span className="agent__file-name">{name}</span>
                </Tooltip>
                <span className="agent__sr">{fileLiesAt(path)}</span>
                <IconButton
                  size="sm"
                  icon={<X />}
                  label={removeFile(name)}
                  onClick={() => {
                    agent.removeFile(path)
                    // The button is about to go: the keyboard moves to the box, where the message is written.
                    focusAgentChat()
                  }}
                />
              </li>
            )
          })}
        </ul>
      )}
      {trouble !== null && (
        <StatusLine tone="danger" className="agent__files-said" action={<PutAway toBox onPutAway={agent.putFileTroubleAway} />}>
          {trouble}
        </StatusLine>
      )}
    </div>
  )
}
