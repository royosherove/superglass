import { getCommand, runCommand } from '../../commands/registry'
import { ways } from '../../extend/ways'
import { useUI } from '../../store/uiStore'
import { useKinds } from '../extend/follow'
import { Button, Dialog } from '../kit'
import { EXTEND_GUIDE_TITLE } from './guideCommand'
import { CLOSE, doorFor, guideSays, whoMakesSays } from './guideWords'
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
 * What a person can add of their own: one row for each way of the table (`../../extend/ways`), with what it is,
 * who makes it and one button to where it is added. It lists nothing that is installed and keeps nothing.
 */
export default function ExtendGuideBody() {
  // The rows of the kinds follow the registry: a kind that comes while the dialog is open brings its row.
  useKinds()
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
              {door !== undefined && (
                <Button onClick={() => goTo(row.door)} aria-label={doorFor(door, row.name)} data-extend-door={row.door}>
                  {door}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </Dialog>
  )
}
