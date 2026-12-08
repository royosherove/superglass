export { useDoc, getDoc, historyStep } from './docStore'
export type { DocState, Fragment, SettingsPatch } from './docStore'
export { useUI } from './uiStore'
export type {
  DialogId,
  EditingTarget,
  GestureKind,
  PlacingSpec,
  Theme,
  Toast,
  Tool,
  UIState,
  ViewMode,
  ViewPreset,
} from './uiStore'
export { startStoreSync } from './sync'
export * from './selectors'
