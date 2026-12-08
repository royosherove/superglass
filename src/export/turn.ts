/**
 * One turn of the page: what follows runs in a task of its own, behind whatever the page had waiting (a person's
 * Cancel, a paint). A message and no timer: a tab that is not in front fires its timers about once a second.
 */
export function aTurnOfThePage(): Promise<void> {
  return new Promise((go) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      go()
    }
    port2.postMessage(null)
  })
}
