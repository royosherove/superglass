import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { loadSample } from '../../../samples'
import { bridge } from '../../../scene/bridge'
import { holdReadOnly, useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { holdStill } from '../holdStill'
import { StillStage } from '../StillStage'

/**
 * A page to look at the still stage, served by the development server alone (still.html beside this file): no
 * build of the app holds it. `?sample=<id>` names the example of the app that it shows. The handle on the
 * window is for the browser case that presses, drags and scrolls here (e2e/still-stage.spec.ts).
 */
const address = new URLSearchParams(window.location.search)
const doc = loadSample(address.get('sample') ?? 'tiny')
if (!doc) throw new Error('No example of that name.')
// `?start=<name>`: the saved view of that name is the drawing's start view, as if its file said so.
const start = doc.views.find((view) => view.name === address.get('start'))
if (start) start.start = true
holdStill(doc)
// `?mode=3d`: the 3D view, for an example that says no start view.
if (address.get('mode') === '3d') useUI.getState().setViewMode('3d')
Object.assign(window, { __still: { useDoc, useUI, bridge, holdReadOnly } })

createRoot(document.getElementById('still')!).render(
  <StrictMode>
    <StillStage />
  </StrictMode>,
)
