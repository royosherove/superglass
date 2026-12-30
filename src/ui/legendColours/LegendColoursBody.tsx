import { useState } from 'react'
import type { FormEvent } from 'react'
import { LEGEND_COLOURS_MOST } from '../../api/colourLegendRows'
import { COLOUR_WORDS_MOST, layLegend } from '../../commands/defs/legendOfLines'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button, Dialog, TextField } from '../kit'
import { colourRows, listsLines } from './colourRows'
import { ADD, CANCEL, CHANGE, FIELD_HOLDS, fieldNamed, tooManySaid, WINDOW_SAYS, WINDOW_TITLE, wornSaid } from './legendColoursWords'
import './legendColours.css'

/** Closes this window where it is still the one in front: a window that was opened since stays open. */
const close = (): void => {
  if (useUI.getState().dialog === 'legendColours') useUI.getState().openDialog(null)
}

const FORM = 'legend-colours-form'

/**
 * The window of "Add a legend of the colours…": a row for each fill in use, with how many shapes wear it and an
 * empty field for its words; what a legend that stands says is in the fields already. Enter in a field or the
 * button lays the legend of the rows that have words. A legend that could not be laid leaves the window open, with
 * what was typed.
 */
export default function LegendColoursBody() {
  const [opened] = useState(() => {
    const drawing = useDoc.getState().doc
    const rows = colourRows(drawing)
    return { rows, stood: rows.some((row) => row.words !== ''), lines: listsLines(drawing) }
  })
  const [words, setWords] = useState(() => opened.rows.map((row) => row.words))
  const said = opened.rows.flatMap(({ colour }, at) => (words[at].trim() === '' ? [] : [{ colour, words: words[at].trim() }]))
  const tooMany = said.length > LEGEND_COLOURS_MOST

  const lay = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (said.length === 0 || tooMany) return
    // A single style of line that the legend lists already stays in it.
    if (await layLegend({ colours: said, connectors: opened.lines ? true : undefined })) close()
  }

  return (
    <Dialog
      open
      onClose={close}
      title={WINDOW_TITLE}
      description={WINDOW_SAYS}
      footer={
        <>
          <Button onClick={close}>{CANCEL}</Button>
          <Button variant="primary" type="submit" form={FORM} disabled={said.length === 0 || tooMany}>
            {opened.stood ? CHANGE : ADD}
          </Button>
        </>
      }
    >
      <form id={FORM} className="legend-colours" onSubmit={(e) => void lay(e)}>
        {opened.rows.map((row, at) => (
          <div key={row.colour} className="legend-colours__row">
            <span className="legend-colours__patch" style={{ background: row.seen }} aria-hidden />
            <span className="legend-colours__name">
              {row.name}
              <span className="legend-colours__worn">{wornSaid(row.count)}</span>
            </span>
            <TextField
              value={words[at]}
              onChange={(value) => setWords((before) => before.map((one, index) => (index === at ? value : one)))}
              placeholder={FIELD_HOLDS}
              aria-label={fieldNamed(row.name, row.count)}
              maxLength={COLOUR_WORDS_MOST}
            />
          </div>
        ))}
        {tooMany && (
          <p className="legend-colours__bound" role="status">
            {tooManySaid(said.length, LEGEND_COLOURS_MOST)}
          </p>
        )}
      </form>
    </Dialog>
  )
}
