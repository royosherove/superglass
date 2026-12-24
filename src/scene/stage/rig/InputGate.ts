import type { StageControls } from '../StageControls'

/**
 * Whether the user may move the camera right now. Three things can say no, independently:
 *
 * - a caller of `bridge.camera.setInputEnabled(false)` (a gesture owns the pointer, an export is rendering);
 * - a change of mode or projection that has to run to the end;
 * - a press that landed on something of the stage's own (the view cube) and must not become a camera drag.
 *
 * The gate keeps the three apart and tells camera-controls the outcome at once, synchronously.
 */
export class InputGate {
  private readonly controls: StageControls
  private wanted = true
  private locked = false
  private pressBlocked = false
  private releasePress: (() => void) | null = null

  constructor(controls: StageControls) {
    this.controls = controls
  }

  /** True when wheel and keyboard-driven input should be acted on (a blocked press only concerns that press). */
  get open(): boolean {
    return this.wanted && !this.locked
  }

  setWanted(wanted: boolean): void {
    this.wanted = wanted
    this.apply()
  }

  setLocked(locked: boolean): void {
    if (this.locked === locked) return
    this.locked = locked
    this.apply()
  }

  /** Ignores the press in progress, until the button comes up. */
  blockPress(): void {
    if (this.pressBlocked) return
    this.pressBlocked = true
    this.apply()
    const release = () => {
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      this.releasePress = null
      this.pressBlocked = false
      this.apply()
    }
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    this.releasePress = release
  }

  /** The press in progress is over though its end was never heard. */
  pressIsOver(): void {
    this.releasePress?.()
  }

  dispose(): void {
    this.releasePress?.()
  }

  private apply(): void {
    const enabled = this.wanted && !this.locked && !this.pressBlocked
    // camera-controls cancels the drag in progress when it is switched off, so only touch it on a real change.
    if (this.controls.enabled !== enabled) this.controls.enabled = enabled
  }
}
