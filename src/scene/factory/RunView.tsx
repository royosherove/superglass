import { useFrame } from '@react-three/fiber'
import { useUI } from '../../store/uiStore'
import { Callouts } from './Callouts'
import { Caption } from './Caption'
import { ConnectorTags } from './ConnectorTags'
import { readStageFrame } from './frame'
import { LegendPlate } from './LegendPlate'
import { RunDriver } from './RunDriver'
import { RunItems } from './RunItems'
import { StationBadges } from './StationBadges'
import { WaitSigns } from './WaitSigns'
import { WaitTies } from './WaitTies'

/**
 * The run of the AI factory interface on the stage (docs/design/ai-factory-core.md, section 5, and
 * docs/design/ai-factory-spec.md, section 6): the clock of the playback, the work, the tags on connectors,
 * what the shapes show, the signs of what work waits for and the ties no connector carries, the callouts, the
 * caption and, in a picture and while presenting, the legend. Mounted in SceneCanvas beside PacketsView.
 *
 * The scene does not know which view is open: everything here is drawn from `stagePicture()`,
 * `stationLook(id)`, `connectorLook(id)`, `useRun` and the lens in use. In the Basic interface none of it is
 * mounted. With no run on the stage there is no work; what the drawing itself says (a shape's numbers, a
 * connector's tags, a finding's plate) is drawn all the same, where the runtime says it shows.
 */
export function RunView() {
  const factory = useUI((s) => s.appMode === 'factory')
  return factory ? <Run /> : null
}

function Run() {
  // Before everything else of the run in a frame: the size of the frame about to be drawn, the stage's or an export's.
  useFrame(({ gl, size }) => readStageFrame(gl, size), -3)
  return (
    <>
      <RunDriver />
      <RunItems />
      <ConnectorTags />
      <StationBadges />
      <WaitSigns />
      <WaitTies />
      <Callouts />
      <Caption />
      <LegendPlate />
    </>
  )
}
