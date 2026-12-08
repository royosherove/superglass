import type { ReactNode } from 'react'
import { isOwn } from '../../../../factory/build'
import type { EdgeFactory, ID } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { chordOf } from '../../../inspector/bind'
import { common, isMixed } from '../../../inspector/mixed'
import { Button, cx, Field, Popover, Tooltip } from '../../../kit'
import type { Side } from '../../../kit'
import { WaySign } from '../../../lineSigns/WaySign'
import { CALL_FREES_LABEL, CALL_FREES_SHORT, CALL_FREES_SHORTEST, callWaitsSentence } from '../../../../factory/words/callWaits'
import { areStoreCalls, carriesWords, isIdle, useConnectors, whenShortWords } from '../panel/connectorRows'
import { CarriesField, ReadsWritesField, RoleField, TimesField, WhenField } from '../panel/ConnectorRunSections'
import { Ink, KindChip } from '../panel/fields'
import '../panel/connectors.css'

/**
 * The run properties of the selected connectors worth changing at the connector itself, for the left end of the
 * floating selection toolbar (docs/design/ai-factory-build.md, 3.5): what it is, as the four looks; then for a
 * hand-off when it is taken and what it carries, for a call how many times and whether it lets go, and for a
 * call into a store whether it reads or writes. They are the fields of the rows of "In a run"
 * (panel/ConnectorRunSections.tsx) mounted a second time, grey and ink alike. What opens, opens on the side
 * of the bar that `opens` names (`src/ui/factory/slots.ts`, `InspectorSections.ConnectorQuick`).
 *
 * The bar draws the group named "In a run" round whatever stands here and parts it from the colours with a
 * hairline (`src/ui/inspector/toolbar/RunQuick.tsx`), so this returns the controls and no group of its own.
 */

interface ChipProps {
  /** The row's name: "When". */
  name: string
  /** What it holds, in a word or two. */
  value: ReactNode
  own: boolean
  side: Side
  children: ReactNode
}

/** A row of the panel as one button on the bar: its name and what it holds; a press opens the row's field. */
function Chip({ name, value, own, side, children }: ChipProps) {
  return (
    <Popover
      side={side}
      align="start"
      label={name}
      className="bc-pop"
      trigger={({ open }) => (
        <Button className={cx('bc-chip', own ? 'is-own' : 'is-usual', open && 'is-open')}>
          <span className="bc-chip__name">{name}</span>
          <span className="bc-chip__value">{value}</span>
        </Button>
      )}
    >
      <Field label={name} stack>
        {children}
      </Field>
    </Popover>
  )
}

export function ConnectorQuick({ edgeIds, opens }: { edgeIds: readonly ID[]; opens: 'above' | 'below' }): ReactNode {
  const of = useConnectors(edgeIds)
  if (!of) return null
  const away: Side = opens === 'above' ? 'top' : 'bottom'
  const own = (key: keyof EdgeFactory) => of.edges.some((edge) => isOwn(edge, key))
  const parks = common(of.now, (each) => each.parks)
  const carries = carriesWords(of)
  // At a shape that takes no part nothing travels, whatever the connector is said to be: as in the panel, the
  // fields of its role are not offered, and the pictures' tooltips say why.
  const role = isIdle(of) ? null : of.role
  return (
    <div className="bc-quick" data-opens={opens}>
      <Ink own={own('role')}>
        <RoleField of={of} pictures shortcut={chordOf('build.role.next')} />
      </Ink>
      {role === 'flow' && (
        <>
          <Chip
            name="When"
            own={own('on')}
            side={away}
            value={
              <>
                <WaySign on={common(of.now, (each) => each.on)} />
                {whenShortWords(of)}
              </>
            }
          >
            <WhenField of={of} />
          </Chip>
          <Chip
            name="Carries"
            own={own('carries')}
            side={away}
            value={
              <>
                {carries.kind && <KindChip kind={carries.kind} />}
                {carries.words}
              </>
            }
          >
            <CarriesField of={of} />
          </Chip>
        </>
      )}
      {role === 'call' && (
        <>
          {areStoreCalls(of) && (
            <Ink own={own('carries')}>
              <ReadsWritesField of={of} />
            </Ink>
          )}
          <Ink own={own('times')}>
            <TimesField of={of} prefix="×" unit="" />
          </Ink>
          <Tooltip content={`${CALL_FREES_LABEL}. ${callWaitsSentence(parks === true)}`} side={away}>
            <Button
              className="bc-toggle"
              aria-label={CALL_FREES_SHORT}
              aria-pressed={isMixed(parks) ? 'mixed' : parks}
              onClick={() => useDoc.getState().updateEdges(of.ids, { factory: { parks: parks !== true } })}
            >
              {/* Both forms stand here and the stylesheet shows one: the one word from the bar's first step on (connectors.css). */}
              <span className="bc-toggle__whole">{CALL_FREES_SHORT}</span>
              <span className="bc-toggle__brief">{CALL_FREES_SHORTEST}</span>
            </Button>
          </Tooltip>
        </>
      )}
    </div>
  )
}
