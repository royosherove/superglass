import { TriangleAlert } from 'lucide-react'
import { useId } from 'react'
import { WEB_STANDS } from '../../api/webStands'
import type { AgentHarness } from '../../remote/agent'
import { Select, StatusLine } from '../kit'
import { FieldContext } from '../kit/fieldContext'
import { useWebReach, webCost } from './webReach'
import { noWebWords, WEB_WORDS } from './webWords'
import './webRow.css'

/** The select's name: the row's word alone would not say what is chosen. */
const WEB_FIELD = 'What the agent may read of the web'

const OPTIONS = WEB_STANDS.map((stand) => ({ value: stand, label: WEB_WORDS[stand].name, description: WEB_WORDS[stand].does }))

/**
 * What the agent may read of the web (docs/agent.md, "The web"): a row under the folder's with one select of
 * three stands, "Links I paste" until the person chooses another. Each stand says in the open list what the
 * agent may then do, and the stand in use says it to a resting pointer.
 *
 * For an agent the server gives no web the select is switched off and shows "No web"; why is its description
 * and what a resting pointer is told, as for a model or an effort that cannot be chosen. One line under the
 * select says what the stand in use can cost: the whole web by itself, and any of the web together with a
 * folder that is set for the diagram (./webReach.ts, `webCost`). While files wait to go with the next message
 * (`withFiles`) and the whole web is chosen, the line says that the message goes with its links alone.
 */
export function WebRow({ harness, folderSet, withFiles = false }: { harness: AgentHarness | null; folderSet: boolean; withFiles?: boolean }) {
  const whyId = useId()
  const stand = useWebReach((s) => s.stand)
  const choose = useWebReach((s) => s.choose)
  const given = harness?.web === true
  const cost = given ? webCost(stand, folderSet, withFiles) : null
  const why = harness === null || given ? '' : noWebWords(harness.name)
  return (
    <div className="agent__web" data-agent-setting="web" title={given ? WEB_WORDS[stand].does : why || undefined}>
      <span className="agent__pick-name" aria-hidden="true">
        Web
      </span>
      <FieldContext.Provider value={{ labelId: whyId, hintId: whyId }}>
        <Select aria-label={WEB_FIELD} placeholder={WEB_WORDS.none.name} disabled={!given} value={given ? stand : null} onChange={choose} options={given ? OPTIONS : []} />
      </FieldContext.Provider>
      <span id={whyId} hidden data-agent-why="">
        {why}
      </span>
      {cost !== null && (
        <div className="agent__web-cost" data-agent-web-cost="">
          <StatusLine icon={<TriangleAlert />}>{cost}</StatusLine>
        </div>
      )}
    </div>
  )
}
