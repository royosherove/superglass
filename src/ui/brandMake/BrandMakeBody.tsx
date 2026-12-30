import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { onlySelectedNode } from '../../commands/context'
import { brandCalled } from '../../look/brandCalled'
import { brandFrom } from '../../look/brandFrom'
import { BRAND_LIMITS } from '../../look/brandRead'
import { cutTo } from '../../model/line'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button, Checkbox, Dialog, Field, TextField } from '../kit'
import { CANCEL, LEAVES, logoSaid, MAKE, moreSaid, NAME, NOTHING_TO_TAKE, REPLACE, standsSaid, TAKES, WINDOW_SAYS, WINDOW_TITLE } from './brandMakeWords'
import type { BrandStands } from './brandMakeWords'
import { namesOfShapes, saidToPerson } from './brandSayings'
import { makeBrand } from './makeBrand'
import './brandMake.css'

/** Closes this window where it is still the one in front. */
const close = (): void => {
  if (useUI.getState().dialog === 'brandMake') useUI.getState().openDialog(null)
}

const FORM = 'brand-make-form'
/** The most lines of what is taken, and of what is left. */
const MOST_LINES = 8
const COLOUR = /(#[0-9a-f]{6}\b)/i

/** A sentence with a patch before each colour that it names. */
function Line({ text }: { text: string }) {
  return <li>{text.split(COLOUR).map((part, at) => (COLOUR.test(part) ? <span key={at} className="brand-make__colour"><span className="brand-make__patch" style={{ background: part }} aria-hidden />{part}</span> : part))}</li>
}

function Lines({ title, lines }: { title: string; lines: readonly string[] }) {
  if (lines.length === 0) return null
  return (
    <section>
      <h3 className="brand-make__title">{title}</h3>
      <ul className="brand-make__lines">
        {lines.slice(0, MOST_LINES).map((line) => (
          <Line key={line} text={line} />
        ))}
        {lines.length > MOST_LINES && <li>{moreSaid(lines.length - MOST_LINES)}</li>}
      </ul>
    </section>
  )
}

/**
 * The window of "Make a brand of this drawing…": the name, and what the brand takes of the drawing and what it
 * leaves, before anything is kept. Enter or the button keeps it. A name that another brand has is said first, and
 * the button then replaces that one. A selected picture can come along as its logo.
 */
export default function BrandMakeBody() {
  const [opened] = useState(() => {
    const drawing = useDoc.getState().doc
    const worn = drawing.settings.brand
    const name = worn ? brandCalled(worn.name, worn.id) : cutTo(drawing.name.trim(), BRAND_LIMITS.name)
    const picture = onlySelectedNode()
    return { drawing, name, from: brandFrom(drawing, name || 'x'), picture: picture?.artSvg === undefined ? null : { svg: picture.artSvg, label: picture.label.trim() } }
  })
  const { drawing, from, picture } = opened
  const lines = useMemo(() => {
    const names = namesOfShapes(drawing)
    const said = (sentences: readonly string[] = []): string[] => sentences.map((sentence) => saidToPerson(sentence, names))
    return { took: said(from?.took), left: said(from?.left) }
  }, [drawing, from])
  const [name, setName] = useState(opened.name)
  const [withLogo, setWithLogo] = useState(false)
  const [asked, setAsked] = useState<{ name: string; stands: BrandStands } | null>(null)
  const [refused, setRefused] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const typed = name.trim()
  const stands = asked?.name === typed ? asked.stands : null

  const make = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (!from || typed === '' || busy) return
    setBusy(true)
    setRefused(null)
    try {
      const made = await makeBrand(from, typed, withLogo && picture ? picture.svg : undefined, stands)
      if (made === 'made') close()
      else if ('stands' in made) setAsked({ name: typed, stands: made.stands })
      else setRefused(made.refused)
    } finally {
      setBusy(false)
    }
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
          <Button variant="primary" type="submit" form={FORM} disabled={!from || typed === '' || busy}>
            {stands ? REPLACE : MAKE}
          </Button>
        </>
      }
    >
      <form id={FORM} className="brand-make" onSubmit={(e) => void make(e)}>
        {from ? (
          <>
            <Field label={NAME} stack>
              <TextField value={name} onChange={setName} maxLength={BRAND_LIMITS.name} autoFocus />
            </Field>
            {(stands || refused !== null) && (
              <p className="brand-make__says" role="alert">
                {refused ?? (stands && standsSaid(brandCalled(typed), stands))}
              </p>
            )}
            {picture && <Checkbox checked={withLogo} onChange={setWithLogo} label={logoSaid(picture.label)} />}
            <Lines title={TAKES} lines={lines.took} />
            <Lines title={LEAVES} lines={lines.left} />
          </>
        ) : (
          <p className="brand-make__says">{NOTHING_TO_TAKE}</p>
        )}
      </form>
    </Dialog>
  )
}
