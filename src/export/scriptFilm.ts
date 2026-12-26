import type { TakeScript } from '../record/takeScripted'
import { stageHasArrived } from './arrived'
import type { VideoFormat } from './video'

/**
 * The film of a script, for a page that makes files for a server: the page acts the timed view steps of the
 * script on its own stage, and lays the drawing that a step bears as a tab lays a version that it was sent
 * (../remote/layVersion.ts), while the recorder records (../record/takeScripted.ts), then makes the film of that
 * take as Save of a person makes it where nothing is ticked: in the size as recorded, with no pointer, no
 * tools of the canvas and no label. The take is kept nowhere. The stage stays as the last step left it: the
 * page that acts a script is one that nobody looks at.
 *
 * What records, what acts, what lays and what encodes is asked for when a film is made, not when this file is read.
 */

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Acts `script` on the stage of this page and makes the film of it in this kind of file. The same script gives
 * the same pictures; every change is a cut. Rejects with an Error that bears a `status` where a step was not
 * done (400, with the step, the action and the page's word) and where the stage did not come to rest after
 * one or before the first (504): no film is made then. Rejects as the film itself does where it says why there
 * is none.
 */
export async function filmOfScript(script: TakeScript, kind: VideoFormat): Promise<Blob> {
  const [{ takeOfScript }, { beginTake }, { applyAndTell }, { layVersion }, { filmTake }] = await Promise.all([
    import('../record/takeScripted'),
    import('../record/recorder'),
    import('../remote/uiActions'),
    import('../remote/layVersion'),
    import('./recording'),
  ])
  const take = await takeOfScript(script, { begin: beginTake, act: (actions) => applyAndTell(actions), lay: (state) => layVersion(state) !== null, atRest: stageHasArrived, pause })
  return filmTake(take, { kind })
}
