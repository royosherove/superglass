import { Fragment, useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { PlannedPack } from '../../extend/packs/install'
import { insideCurlyMarks } from '../../model/line'
import { Button, Checkbox, Dialog, TextField } from '../kit'
import { isImeKey } from '../kit/chord'
import { NameChip } from '../kit/NameChip'
import { bringsOf, packNameOf } from '../myShapes/packs'
import './installDialog.css'
import { canBeTicked, install, leave, look, tick, useInstall } from './installStore'
import type { Outcome } from './installStore'
import { ADDRESS, CAME_FROM, HOW_TO_WRITE, INSTALL, INSTALLED, INSTALLING, INSTALLING_SAYS, LOOK, LOOKING, LOOKING_SAYS, NOT_INSTALLED, NOT_NOW, PACK, REPLACES, replacedSays, SAME, TITLE } from './installWords'

/**
 * The name of a pack in its chip: what "My shapes…" and the card call a pack of that name and that folder. It is a
 * stranger's text, so it is laid as text, and never alone where it could be taken for a button: a tick box or
 * words of the app stand before it.
 */
function Named({ pack }: { pack: Pick<PlannedPack, 'id' | 'name'> }) {
  return <NameChip name={insideCurlyMarks(packNameOf(pack))} />
}

/** The names of several packs, each in its chip, with the commas that the app sets between them. */
function NamedAll({ packs }: { packs: readonly Pick<PlannedPack, 'id' | 'name'>[] }) {
  return packs.map((pack, at) => (
    <Fragment key={pack.id}>
      {at > 0 && ', '}
      <Named pack={pack} />
    </Fragment>
  ))
}

/** One of the server's sentences about a row, or the app's own, whole, as text. */
function Why({ children }: { children: string }) {
  return <span className="pack-install__why">{children}</span>
}

interface PlanRowProps {
  pack: PlannedPack
  ticked: boolean
  /** The ticks cannot be turned: it installs. */
  held: boolean
}

/**
 * A pack of the plan: a tick box named by the pack where an install would write it, what it brings, and under it
 * what the server says of it. A pack that is installed already or left out has no tick box and says why.
 */
function PlanRow({ pack, ticked, held }: PlanRowProps) {
  return (
    <li className="pack-install__row">
      {canBeTicked(pack) ? (
        <Checkbox checked={ticked} disabled={held} onChange={(on) => tick(pack.id, on)} label={<Named pack={pack} />} />
      ) : (
        <span className="pack-install__unticked">
          {PACK}
          <Named pack={pack} />
        </span>
      )}
      <span className="pack-install__brings">{bringsOf(pack.icons, pack.shapes)}</span>
      {pack.does === 'replace' && (
        <span className="pack-install__why">
          {REPLACES.before}
          <Named pack={{ id: pack.replaces ?? pack.id, name: '' }} />
          {REPLACES.after}
        </span>
      )}
      {pack.does === 'same' && <Why>{SAME}</Why>}
      {pack.why !== null && <Why>{pack.why}</Why>}
      {canBeTicked(pack) && pack.left.map((sentence, at) => <Why key={at}>{sentence}</Why>)}
    </li>
  )
}

/** What an install did where no pack of it is new: the packs that were replaced; or, where it stopped at a pack, those that were installed and those that were not, each of these with the server's sentence about it under its name. */
function Came({ outcome }: { outcome: Outcome }) {
  const { did, of } = outcome
  const packOf = (id: string): Pick<PlannedPack, 'id' | 'name'> => of.find((pack) => pack.id === id) ?? { id, name: '' }
  const installed = did.installed.map(packOf)
  if (did.stopped === null) {
    const says = replacedSays(installed.length)
    return (
      <p className="pack-install__came">
        {says.before}
        <NamedAll packs={installed} />
        {says.after}
      </p>
    )
  }
  return (
    <>
      {installed.length > 0 && (
        <p className="pack-install__came">
          {INSTALLED.before}
          <NamedAll packs={installed} />
          {INSTALLED.after}
        </p>
      )}
      {did.notInstalled.map(({ id, why }) => (
        <p key={id} className="pack-install__came">
          {NOT_INSTALLED}
          <Named pack={packOf(id)} />
          {why !== '' && <Why>{why}</Why>}
        </p>
      ))}
    </>
  )
}

/**
 * The dialog "Install packs from GitHub", over Settings: a person writes the address of a folder of packs, sees
 * what an install would do as a list with ticks, and says yes. The server is asked at a press of "Look" or at
 * the key of a new line in the field, never while a person types and not when the field is left. Every word of
 * an answer is laid as text. The dialog can be left at any moment: a look is called off, an install runs on.
 */
export default function InstallDialog() {
  const [address, setAddress] = useState('')
  const { looking, installing, refusal, plan, ticked, outcome } = useInstall()
  const hint = useId()
  const field = useRef<HTMLInputElement>(null)
  const rows = useRef<HTMLUListElement>(null)

  // After a refusal the keyboard is in the field; when a list comes, on its first tick box, or in the field where no row can be ticked.
  useEffect(() => {
    if (refusal) field.current?.focus()
  }, [refusal])
  useEffect(() => {
    if (plan) (rows.current?.querySelector<HTMLElement>('input') ?? field.current)?.focus()
  }, [plan])

  const busy = looking || installing
  const offers = plan?.packs.some(canBeTicked) ?? false
  const lookOnNewLine = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== 'Enter' || isImeKey(event.nativeEvent)) return
    event.preventDefault()
    look(address)
  }
  // The key of a new line is the key that looked, and when a list comes the keyboard is on its first tick box: in the list that key turns no tick. The blank key does, as in every browser.
  const newLineTicksNothing = (event: KeyboardEvent<HTMLUListElement>): void => {
    if (event.key === 'Enter') event.stopPropagation()
  }
  // A button that cannot act now is greyed and not switched off: a button switched off under the hand drops the keyboard to the page.
  const footer = (
    <>
      <Button onClick={leave}>{NOT_NOW}</Button>
      <Button variant={offers ? 'default' : 'primary'} aria-disabled={busy || address.trim() === '' || undefined} onClick={() => look(address)}>
        {looking ? LOOKING : LOOK}
      </Button>
      {offers && (
        <Button variant="primary" aria-disabled={installing || ticked.size === 0 || undefined} onClick={install}>
          {installing ? INSTALLING : INSTALL}
        </Button>
      )}
    </>
  )
  return (
    <Dialog open onClose={leave} title={TITLE} width={520} className="pack-install" footer={footer}>
      <TextField ref={field} data-autofocus aria-label={ADDRESS} aria-describedby={hint} value={address} onChange={setAddress} onKeyDown={lookOnNewLine} invalid={refusal?.marksField} spellCheck={false} autoComplete="off" autoCapitalize="off" />
      <p id={hint} className="pack-install__hint">
        {HOW_TO_WRITE}
      </p>
      <div role="alert" className="pack-install__refusal">
        {refusal?.says.map((sentence, at) => (
          <p key={at}>{sentence}</p>
        ))}
      </div>
      <div role="status" className="pack-install__status">
        {looking && <p>{LOOKING_SAYS}</p>}
        {installing && <p>{INSTALLING_SAYS}</p>}
        {outcome && <Came outcome={outcome} />}
      </div>
      {plan && (
        <>
          <p className="pack-install__from">
            {CAME_FROM.before}
            <span>{plan.from}</span>
            {plan.folder !== '' && (
              <>
                {CAME_FROM.between}
                <code>{plan.folder}</code>
              </>
            )}
            {CAME_FROM.after}
          </p>
          <ul ref={rows} className="pack-install__rows" onKeyDownCapture={newLineTicksNothing}>
            {plan.packs.map((pack) => (
              <PlanRow key={pack.id} pack={pack} ticked={ticked.has(pack.id)} held={installing} />
            ))}
          </ul>
          {plan.said.map((sentence, at) => (
            <p key={at} className="pack-install__says">
              {sentence}
            </p>
          ))}
        </>
      )}
    </Dialog>
  )
}
