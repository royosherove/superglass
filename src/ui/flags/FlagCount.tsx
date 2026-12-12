import { runCommand } from '../../commands/registry'
import { standsOnStage } from '../../flags/flagRules'
import type { Run } from '../../flags/flagRules'
import { CHIP_LABEL, CLEAR_TITLE, clearLabel, countSaid, NEXT_SHORT, nextLabel } from '../../flags/words'
import { invalidate } from '../../scene/bridge'
import { useDoc } from '../../store/docStore'
import { flagsIn, useFlags } from '../../store/flags'
import { useCommand } from '../chrome/useCommand'
import { Button } from '../kit'
import { useSignPlace } from '../layerSign/usePlace'
import { FLAGS_CLEAR, FLAGS_NEXT } from './ids'
import { Pennant } from './Pennant'
import './flags.css'

/**
 * The count of what others changed: ONE red chip at the top of the stage, in the middle, only while the
 * drawing in front has a flag (a flag stays until it is clicked or the flags are cleared). A
 * press on the count goes to the next change; "Clear flags" takes them all; each says its key where its
 * command has one.
 *
 * WHERE IT STANDS is the rule of the sign that says the layer in hand (../layerSign/usePlace.ts), which stands
 * at the same home: the top middle of the free part of the stage, straight under whatever stands there that a
 * person reads or presses (a message of the app, a card or a bar of the stage, the bar over a selection). The
 * style sheet reads the two values that rule writes. When the count has come or moved it asks the stage for one
 * drawing: the flags on the changed shapes keep clear of it (./countBox.ts).
 *
 * A PAGE WITH NO FLAGS MOUNTS NOTHING: the chip's own part, with what it reads of the drawing, is rendered
 * only where there are runs.
 */
export function FlagCount() {
  const drawing = useDoc((state) => state.doc.id)
  const runs = useFlags((state) => state.runs[drawing])
  return runs === undefined ? null : <FlagChip runs={runs} />
}

function FlagChip({ runs }: { runs: readonly Run[] }) {
  const flags = flagsIn(runs)
  const away = useDoc((state) => flags.filter((flag) => standsOnStage(flag.changed, state.doc) !== 'here').length)
  const next = useCommand(FLAGS_NEXT)
  const clear = useCommand(FLAGS_CLEAR)
  const place = useSignPlace(flags.length > 0, invalidate)
  if (flags.length === 0) return null
  return (
    <div ref={place} className="flag-count" role="group" aria-label={CHIP_LABEL}>
      <Button className="flag-count__next" variant="ghost" shortcut={next.chord} title={next.title} aria-label={nextLabel(flags.length, away)} data-command={FLAGS_NEXT} onClick={() => runCommand(FLAGS_NEXT)}>
        <Pennant />
        <strong className="flag-count__count">{countSaid(flags.length, away)}</strong>
        <span className="flag-count__go">{NEXT_SHORT}</span>
      </Button>
      <Button className="flag-count__clear" variant="ghost" shortcut={clear.chord} aria-label={clearLabel(flags.length)} data-command={FLAGS_CLEAR} onClick={() => runCommand(FLAGS_CLEAR)}>
        {CLEAR_TITLE}
      </Button>
    </div>
  )
}
