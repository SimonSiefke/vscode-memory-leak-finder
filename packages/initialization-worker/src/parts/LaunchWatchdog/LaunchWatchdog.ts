export interface LaunchWatchdog {
  readonly dispose: () => void
  readonly getPhase: () => string
  readonly setPhase: (phase: string) => void
}

interface LaunchWatchdogOptions {
  readonly intervalMs?: number
  readonly log?: (message: string) => void
  readonly now?: () => number
  readonly pid: number
}

const toSeconds = (milliseconds: number): number => Math.round(milliseconds / 1000)

// Reports the current launch phase while a launch takes unusually long, so a hang in CI
// shows where it stopped even when no timeout fires.
export const createLaunchWatchdog = ({
  intervalMs = 30_000,
  log = console.error,
  now = Date.now,
  pid,
}: LaunchWatchdogOptions): LaunchWatchdog => {
  const launchStart = now()
  let phase = 'starting'
  let phaseStart = launchStart
  const timer = setInterval(() => {
    const current = now()
    log(
      `[LaunchWatchdog] launch of PID ${pid} is still ${phase} after ${toSeconds(current - phaseStart)}s (${toSeconds(current - launchStart)}s since launch)`,
    )
  }, intervalMs)
  timer.unref()
  return {
    dispose(): void {
      clearInterval(timer)
    },
    getPhase(): string {
      return phase
    },
    setPhase(nextPhase: string): void {
      phase = nextPhase
      phaseStart = now()
    },
  }
}
