import { useId, useMemo } from 'react'
import { commandUnavailable } from '../../../../commands/meta'
import { factoryGraph, openScenario, runNamed, useRun } from '../../../../factory'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { Button, Tooltip } from '../../../kit'
import { LuckStanding } from '../../lucks/LuckStanding'
import { loadRestsOn } from '../../quietDrawing/actions'
import { RUN_AGAIN } from '../../shellWords'
import { runOr, useShellCommand } from '../../useShellCommand'
import { numbersNobodySet } from '../model/numbers'

/**
 * The foot of the tab (docs/design/ai-factory-spec.md, 10.4): how far the numbers can be trusted, in one line.
 * "A model, not a forecast.", the luck the run on the stage was drawn with, and the way to draw it again; and,
 * only when it is so, that every shape runs on usual numbers. It is no section: it has no title and never folds.
 */
export function ModelFoot() {
  const doc = useDoc((s) => s.doc)
  useUI((s) => s.scenarioId)
  const run = useRun((s) => s.run)
  const seed = run?.seed
  const again = useShellCommand('run.again')
  const whyId = useId()
  const graph = factoryGraph()
  /**
   * Said only when nobody has set a number anywhere: then the whole run stands on usual numbers. Not where
   * nothing in the drawing says how work runs: there the head of "What if" says what the load rests on.
   */
  const usual = useMemo(() => {
    if (loadRestsOn(doc, run) !== null) return null
    try {
      const numbers = numbersNobodySet(doc, graph)
      return numbers.taking > 0 && numbers.unset === numbers.taking ? numbers.say : null
    } catch {
      // Not worked out: the line is left out, and the rest of the tab stands.
      return null
    }
  }, [doc, graph, run])
  // Why the run cannot be drawn again, in the command's own words: for one piece of work chance plays no part.
  // A reason of the registry has no full stop; printed as a sentence here, it gets one.
  const reason = again.registered && !again.enabled ? (commandUnavailable('run.again') ?? null) : null
  const why = reason === null || /[.!?]$/.test(reason) ? reason : `${reason}.`

  return (
    <footer className="sim-panel-foot">
      <p className="sim-panel-luck">
        <span>A model, not a forecast.</span>{' '}
        <Tooltip content="A run with the same number always comes out the same. Different chances draw every time and every outcome again.">
          <span className="sim-panel-seed">{runNamed(seed ?? openScenario().clock.seed)}.</span>
        </Tooltip>{' '}
        <Button
          size="sm"
          variant="ghost"
          className="sim-panel-again"
          shortcut={again.chord}
          disabled={!again.enabled}
          aria-describedby={why !== null ? whyId : undefined}
          onClick={() => runOr('run.again', () => useRun.getState().rerun({ reseed: true }))}
        >
          {RUN_AGAIN}
        </Button>
      </p>
      <LuckStanding where="tab" />
      {why !== null && (
        <p id={whyId} className="sim-panel-why">
          {why}
        </p>
      )}
      {usual !== null && <p className="sim-panel-note">{usual}</p>}
    </footer>
  )
}
