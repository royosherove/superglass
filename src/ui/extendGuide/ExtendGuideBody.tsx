import { Check, Copy } from 'lucide-react'
import { useEffect } from 'react'
import { extendPrompt } from '../../api/extendPrompt'
import { getCommand, runCommand } from '../../commands/registry'
import { ways } from '../../extend/ways'
import type { WayRow } from '../../extend/ways'
import { useUI } from '../../store/uiStore'
import { connect, useConnect } from '../connect/store'
import { useKinds } from '../extend/follow'
import { Button, Dialog } from '../kit'
import { useCopy } from '../kit/useCopy'
import { EXTEND_GUIDE_TITLE } from './guideCommand'
import { CLOSE, COPY_PROMPT, copyFor, doorFor, guideSays, whoMakesSays } from './guideWords'
import './extendGuide.css'

function close(): void {
  useUI.getState().openDialog(null)
}

/** Closes this dialog and opens the place where a row's last step is done: a command that opens a dialog waits for none to be open. */
function goTo(door: string): void {
  close()
  runCommand(door)
}

/**
 * The quiet button of a row: it copies the row's three lines for an agent of the person's own, with what the
 * server that answers says of itself, and says for a moment how the copy went. The lines are drawn nowhere.
 */
function CopyPrompt({ row }: { row: WayRow }) {
  const facts = useConnect((s) => s.facts)
  const { copied, says, copy } = useCopy(extendPrompt(row, facts))
  return (
    <Button
      variant="ghost"
      size="sm"
      icon={copied === 'yes' ? <Check /> : <Copy />}
      // How the copy went is the button's own words: a label would be heard in their place.
      aria-label={says === null ? copyFor(row.name) : undefined}
      onClick={() => void copy()}
      data-extend-copy
    >
      {says ?? COPY_PROMPT}
    </Button>
  )
}

/**
 * What a person can add of their own: one row for each way of the table (`../../extend/ways`), with what it is,
 * who makes it, one button to where it is added and one that copies a prompt. It lists nothing that is installed
 * and keeps nothing.
 */
export default function ExtendGuideBody() {
  // The rows of the kinds follow the registry: a kind that comes while the dialog is open brings its row.
  useKinds()
  // A prompt names the server that answers: one look where none is known of.
  useEffect(() => {
    if (useConnect.getState().facts === null) void connect.look(false)
  }, [])
  const footer = (
    <Button variant="primary" onClick={close} data-autofocus>
      {CLOSE}
    </Button>
  )
  return (
    <Dialog open onClose={close} title={EXTEND_GUIDE_TITLE} description={guideSays()} width={560} className="xg-dialog" footer={footer}>
      <ul className="xg" data-extend-guide>
        {ways().map((row) => {
          const door = getCommand(row.door)?.title
          return (
            <li key={row.id} className="xg__row" data-extend-way={row.id}>
              <div className="xg__text">
                <h3 className="xg__name">{row.name}</h3>
                <p className="xg__about">{row.about}</p>
                <p className="xg__who">{whoMakesSays(row)}</p>
              </div>
              <div className="xg__doors">
                {door !== undefined && (
                  <Button onClick={() => goTo(row.door)} aria-label={doorFor(door, row.name)} data-extend-door={row.door}>
                    {door}
                  </Button>
                )}
                <CopyPrompt row={row} />
              </div>
            </li>
          )
        })}
      </ul>
    </Dialog>
  )
}
