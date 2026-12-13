// Auto check-in (2%Ai fork): while an agent works on a task, the app asks it
// "how's it going?" every N seconds, so a long build keeps talking to you.
// It goes through the same steer path as a message typed during a run: the
// agent reads it after its current step and answers in a line.

export const CHECK_IN_CHOICES = [0, 30, 60, 120] as const
export type CheckInSeconds = (typeof CHECK_IN_CHOICES)[number]

export const CHECK_IN_TEXT =
  "Quick check-in: how's it going? In at most three short lines say what you finished, what you are doing now, what comes next, and any problem or question for me. Then keep working."

/** Sent once when a run starts with check-ins on: the agent keeps the user
 *  informed on its own between the timed check-ins. */
export const KEEP_INFORMED_TEXT =
  "Keep me informed while you work on this: after each major step, post a one-line update (what you did, what is next). Tell me right away about any problem, anything you changed, and anything you need from me. Keep going without waiting for a reply unless you are blocked."

/** The next choice when the button is pressed: off, 30 s, 60 s, 2 min, off... */
export function nextCheckIn(current: number): CheckInSeconds {
  const i = CHECK_IN_CHOICES.indexOf(current as CheckInSeconds)
  if (i < 0) return CHECK_IN_CHOICES[1]
  return CHECK_IN_CHOICES[(i + 1) % CHECK_IN_CHOICES.length]
}

export function checkInLabel(seconds: number): string {
  if (seconds <= 0) return 'Check-in off'
  return seconds >= 120 ? `Check-in every ${seconds / 60} min` : `Check-in every ${seconds} s`
}

/** Whether a check-in should go out now. Never piles up: nothing is sent while
 *  an earlier steer message is still waiting for the agent to read it. */
export function shouldCheckIn(s: { seconds: number; isGenerating: boolean; canSteer: boolean; queued: number }): boolean {
  return s.seconds > 0 && s.isGenerating && s.canSteer && s.queued === 0
}
