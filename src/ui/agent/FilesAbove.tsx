import { X } from 'lucide-react'
import { fileNameOfPath } from '../../api/chatFiles'
import { showBare } from '../../api/fields'
import { useEffect } from 'react'
import { Button, IconButton, StatusLine, Tooltip } from '../kit'
import { focusAgentChat } from './actions'
import { agent, useAgent } from './agent'
import { chooseItsFolder, hearFolders, lineOfWaiting } from './files'
import './files.css'
import { PutAway } from './States'
import { folderInUse, sameFile } from './store'
import type { WaitingFile } from './store'
import { CHAT_WORKS_THERE, chooseTheirFolder, fileLiesAt, FILES_WAIT, LOOKING_FOR_FILES, removeFile, STOP_LOOKING, WAITS_FOR_FOLDER } from './words'

const NONE: readonly string[] = []
const NONE_WAIT: readonly WaitingFile[] = []

/**
 * The files that wait to go with the next message, above the message box: a chip for each, which is the file's
 * name and its x, and under the row ONE sentence at the most: why a chosen file was not added. A resting pointer
 * is told where the file lies, and so is a screen reader after the name. While the server looks for chosen
 * files a waiting line stands above the chips, with an x that gives the search up. A file that has no place yet
 * is a chip with a broken outline after the others, which says that it waits for its folder and writes its name
 * as the line beside it does (`showBare`: short, on one line, every mark that no person sees written out); where no sentence
 * stands, one line names such files and holds the button that chooses their folder. NOTHING where no file waits,
 * no search runs and no sentence stands: the composer's nodes are then what they were. A press that takes a thing
 * off ends with the keyboard in the message box, as for the pictures that wait (./PicturesAbove.tsx).
 */
export function FilesAbove({ diagram }: { diagram: string }) {
  const waiting = useAgent((s) => s.files[diagram] ?? NONE)
  const noPlace = useAgent((s) => s.waitingFiles[diagram] ?? NONE_WAIT)
  const folder = useAgent((s) => folderInUse(s, diagram))
  const trouble = useAgent((s) => s.fileTrouble[diagram] ?? null)
  // A message that goes when it is sent again was stopped by a question, not by a fault.
  const asks = useAgent((s) => s.fileTrouble[diagram] !== undefined && s.fileAsks[diagram] === s.fileTrouble[diagram])
  const looking = useAgent((s) => s.lookingForFiles[diagram] !== undefined)
  // While the foot of a chat stands, a folder that the chat gets is looked through for the files that wait.
  useEffect(() => hearFolders(), [])
  if (waiting.length === 0 && noPlace.length === 0 && trouble === null && !looking) return null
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
      {waiting.length + noPlace.length > 0 && (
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
          {noPlace.map((file) => (
            <li key={sameFile(file)} className="agent__file agent__file--waits" data-agent-file-waits="">
              <Tooltip content={WAITS_FOR_FOLDER}>
                <span className="agent__file-name">{showBare(file.name)}</span>
              </Tooltip>
              <span className="agent__sr">{WAITS_FOR_FOLDER}</span>
              <IconButton
                size="sm"
                icon={<X />}
                label={removeFile(file.name)}
                onClick={() => {
                  agent.removeWaiting(file)
                  // The button is about to go: the keyboard moves to the box, where the message is written.
                  focusAgentChat()
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {trouble !== null ? (
        <StatusLine tone={asks ? 'muted' : 'danger'} className="agent__files-said" action={<PutAway toBox onPutAway={agent.putFileTroubleAway} />}>
          {trouble}
        </StatusLine>
      ) : (
        noPlace.length > 0 &&
        !looking && (
          <StatusLine
            className="agent__files-ask"
            action={
              <Tooltip content={CHAT_WORKS_THERE}>
                <Button size="sm" onClick={() => void chooseItsFolder()}>
                  {chooseTheirFolder(noPlace.length)}
                </Button>
              </Tooltip>
            }
          >
            {lineOfWaiting(noPlace, folder)}
          </StatusLine>
        )
      )}
    </div>
  )
}
