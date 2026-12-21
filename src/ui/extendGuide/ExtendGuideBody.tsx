import { Check, ChevronDown, Copy, Download } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { extendPrompt } from '../../api/extendPrompt'
import { getCommand, runCommand } from '../../commands/registry'
import { ways } from '../../extend/ways'
import type { WayRow } from '../../extend/ways'
import { useUI } from '../../store/uiStore'
import { connect, useConnect } from '../connect/store'
import { useKinds } from '../extend/follow'
import { Button, Dialog } from '../kit'
import { Icon } from '../kit/Icon'
import { useCopy } from '../kit/useCopy'
import { EXTEND_GUIDE_TITLE } from './guideCommand'
import { byItselfSays, CLOSE, COPY_PROMPT, copyFor, doorFor, EXAMPLES, examplesOf, examplesOfSays, guideSays, pageSays, SAVE_EXAMPLE, saveFor, whoMakesSays } from './guideWords'
import type { RowExample } from './guideWords'
import { saveExample } from './saveExample'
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
 * The quiet button of an example that is one file of a kind: it hands that file to the person, who changes it
 * and adds it. The dialog and the row stay as they are, and the focus stays on the button.
 */
function SaveExample({ name, file }: { name: string; file: NonNullable<RowExample['file']> }) {
  return (
    <Button variant="ghost" size="sm" icon={<Download />} className="xg__save" aria-label={saveFor(name)} onClick={() => void saveExample(file)} data-extend-save>
      {SAVE_EXAMPLE}
    </Button>
  )
}

/**
 * The examples of one way under a heading, each with what it shows and where it is found, and with a button
 * that saves it where it is one file of a kind: read when they are first drawn.
 */
function Examples({ way, head }: { way: string; head: string }) {
  const [found, setFound] = useState<readonly RowExample[]>([])
  useEffect(() => {
    let shown = true
    // An example that cannot be read is left out: the row still says what it cannot be.
    void examplesOf(way).then(
      (rows) => shown && setFound(rows),
      () => undefined,
    )
    return () => {
      shown = false
    }
  }, [way])
  if (found.length === 0) return null
  return (
    <>
      <h4 className="xg__examples-head">{head}</h4>
      <ul className="xg__examples" data-extend-examples={way}>
        {found.map((example) => (
          <li key={example.name} className="xg__example" data-extend-example>
            <span className="xg__example-name">{example.name}</span>
            {example.shows !== undefined && <span>{example.shows}</span>}
            {example.found !== undefined && <span className="xg__found">{example.found}</span>}
            {example.file !== undefined && <SaveExample name={example.name} file={example.file} />}
          </li>
        ))}
      </ul>
    </>
  )
}

/**
 * What an open row adds under its words: its examples by name, then those of what it brings and is also made
 * alone, and the one line of what it cannot be. Words, and one button beside each example that can be saved
 * as a file. The examples are read when the row is opened.
 */
function RowMore({ row, id }: { row: WayRow; id: string }) {
  const page = pageSays(row)
  return (
    <div id={id} className="xg__more" data-extend-more>
      <Examples way={row.id} head={EXAMPLES} />
      {row.madeAlone?.map((part) => (
        <Examples key={part.id} way={part.id} head={examplesOfSays(part)} />
      ))}
      {page !== null && <p data-extend-page>{page}</p>}
      <p>{row.cannot}</p>
    </div>
  )
}

/** The two buttons of a row or of a line on it: one to where the last step is done, and the quiet one that copies a prompt. */
function Doors({ row }: { row: WayRow }) {
  const door = getCommand(row.door)?.title
  return (
    <div className="xg__doors">
      {door !== undefined && (
        <Button onClick={() => goTo(row.door)} aria-label={doorFor(door, row.name)} data-extend-door={row.door}>
          {door}
        </Button>
      )}
      <CopyPrompt row={row} />
    </div>
  )
}

/**
 * One row: what it is, who makes it, one button to where it is added and one that copies a prompt. Its name is
 * the button that opens it to its examples; it is closed whenever the dialog opens. What it brings and the chat
 * also makes alone has one line under these, with two buttons of its own.
 */
function Row({ row }: { row: WayRow }) {
  const [open, setOpen] = useState(false)
  const more = useId()
  return (
    <li className="xg__row" data-extend-way={row.id}>
      <div className="xg__text">
        <h3 className="xg__name">
          <button type="button" className="xg__opens" aria-expanded={open} aria-controls={open ? more : undefined} onClick={() => setOpen(!open)} data-extend-opens>
            {row.name}
            <Icon className="xg__chevron">
              <ChevronDown />
            </Icon>
          </button>
        </h3>
        <p className="xg__about">{row.about}</p>
        <p className="xg__who">{whoMakesSays(row)}</p>
      </div>
      <Doors row={row} />
      {row.madeAlone?.map((part) => (
        <div key={part.id} className="xg__also" data-extend-also={part.id}>
          <p className="xg__who">{byItselfSays(part)}</p>
          <Doors row={part} />
        </div>
      ))}
      {open && <RowMore row={row} id={more} />}
    </li>
  )
}

/**
 * What a person can add of their own: one row for each way of the table (`../../extend/ways`). It lists nothing
 * that is installed and keeps nothing.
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
        {ways().map((row) => (
          <Row key={row.id} row={row} />
        ))}
      </ul>
    </Dialog>
  )
}
