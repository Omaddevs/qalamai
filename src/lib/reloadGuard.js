// While the AI is writing something the person paid for, the page must not reload itself to a new
// version (AppErrorBoundary does that when a chunk of the old build is gone): the work would be lost.
import { useEffect } from 'react'

let holds = 0

/** True while some screen asked not to be reloaded. */
export const reloadHeld = () => holds > 0

/** Asks for no automatic reload; returns the function that lets go. */
export function holdReload() {
  holds++
  let done = false
  return () => {
    if (!done) {
      done = true
      holds--
    }
  }
}

/** Holds automatic reloads while `active`. */
export function useNoReload(active) {
  useEffect(() => (active ? holdReload() : undefined), [active])
}
