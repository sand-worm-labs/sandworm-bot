// Work that runs on a timer beside the bot. A job never overlaps itself, and its failure is logged, never fatal.
import { logger } from '#root/logger.js'

const timers = new Set<NodeJS.Timeout>()
let stopped = false

export function every(name: string, seconds: number, work: () => Promise<void>) {
  const run = async () => {
    try {
      await work()
    }
    catch (error) {
      logger.error({ msg: `Job "${name}" failed`, err: error })
    }
    if (stopped)
      return
    const timer = setTimeout(() => {
      timers.delete(timer)
      void run()
    }, seconds * 1000)
    timers.add(timer)
  }
  void run()
}

export function stopJobs() {
  stopped = true
  timers.forEach(clearTimeout)
}
