import { useUI } from '../store/uiStore'
import { AppMark } from './chrome/AppMark'
import { AppMenus } from './chrome/AppMenus'
import { DocumentTitle } from './chrome/DocumentTitle'
import { ModeSwitch } from './chrome/ModeSwitch'
import { TopActions } from './chrome/TopActions'
import { ConnectStatus } from './connect/ConnectStatus'
import { InterfaceSwitch } from './factory/InterfaceSwitch'
import { Divider } from './kit'
import { ModeButtons } from './modes/ModeButtons'
import './chrome/chrome.css'

/**
 * The top bar: app mark and menus on the left, the diagram's name in the middle, and on the right the two
 * switches (which interface: AI factory or Basic; then 2D / 3D) followed by the handful of actions worth a
 * permanent button.
 *
 * The interface switch is there in both interfaces, since it is the way from each to the other
 * (docs/design/ai-factory-core.md, 1.3); it is the factory shell's control, and gives up its own words when the
 * bar is short of room: they are the first words to go, before any of the diagram's (wholeWords.ts).
 *
 * The two sides share the leftover width equally, which keeps the name in the middle of the window for as long
 * as there is room; as the window narrows the bar gives up words, then folds the menus into one (chrome.css).
 * The bar says which interface it is in, because the two have menus of different widths and fold them at
 * different ones.
 */
export function TopBar() {
  const appMode = useUI((s) => s.appMode)
  return (
    <div className="chrome-top" data-interface={appMode}>
      <div className="chrome-top__side chrome-top__side--left">
        <AppMark />
        <AppMenus />
        {/* Whether an agent the person runs themselves can connect: in the room the bar leaves free, and the first to give way. */}
        <ConnectStatus />
      </div>
      <div className="chrome-top__centre">
        <DocumentTitle />
      </div>
      <div className="chrome-top__side chrome-top__side--right">
        {/* "Present" in both interfaces, the other two in AI factory alone: left of the interface switch, since right of it the bar is the same in both. */}
        <ModeButtons />
        <InterfaceSwitch />
        <ModeSwitch />
        <Divider vertical className="chrome-top__rule" />
        <TopActions />
      </div>
    </div>
  )
}
