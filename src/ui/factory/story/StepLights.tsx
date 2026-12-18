import { Button } from '../../kit'
import { lightSelection, lightsOff } from './actions'
import { LIGHTS_TITLE } from './commands'
import { LIGHTS_OFF, LIT_AT_STEP } from './storyWords'
import { CommandButton } from './TellingOptions'

/**
 * What the step in hand lights beside the work (`ScenarioStep.lights`): one line that names it, one button
 * that makes the selection the lights of the diagram on the stage, off with why while nothing is selected,
 * and, while the step lights anything, one that takes every light off. The step changes, the drawing never does.
 * The line and the buttons share a row where they fit: a step that lights nothing takes two lines of the tab.
 */
export function StepLights({ line, lit }: { line: string; lit: boolean }) {
  return (
    <div className="story-lights" role="group" aria-label={LIT_AT_STEP}>
      <span className="story-moves__label">{LIT_AT_STEP}</span>
      <div className="story-lights__row">
        <span className="story-lights__names">{line}</span>
        <CommandButton size="sm" command="story.lights" otherwise={lightSelection}>
          {LIGHTS_TITLE}
        </CommandButton>
        {lit && (
          <Button size="sm" onClick={lightsOff}>
            {LIGHTS_OFF}
          </Button>
        )}
      </div>
    </div>
  )
}
