/**
 * The report as far as it has come, on the device itself. A phone closes a page that takes too much memory and opens it again:
 * the page then shows how far it came, and does not start over and over.
 */
import type { Report } from './run'

const KEY = 'ci_avatar_device_test'

export const saveReport = (report: Report): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(report))
  } catch {
    // Without storage the test still runs. Only a page that was closed cannot tell.
  }
}

/** The report of a run that was cut short, once. */
export const takeUnfinished = (): Report | null => {
  try {
    const report = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Report | null
    localStorage.removeItem(KEY)
    return report && !report.finished ? report : null
  } catch {
    return null
  }
}
