/**
 * The device test (bench.html). Opened once on a phone, a tablet or a computer, it tells how well the app runs there: it shows
 * the app itself, goes through a few avatars and settings, and ends with one screen of results. It sends nothing anywhere.
 *
 * vite.bench.config.ts builds it into a folder of its own. It is not part of the app.
 */
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from '@ci-avatar/core'

// As in main.tsx
import '@fontsource/manrope/400.css'
import '@fontsource/manrope/500.css'
import '@fontsource/manrope/600.css'
import '@fontsource/manrope/700.css'
import '@ci-avatar/core/styles/globals.css'
import './styles/index.css'
import './styles/scrollbar.css'
import './bench/bench.css'

import { App } from './App'
import { keepAwake } from './bench/awake'
import { ProgressStrip } from './bench/ProgressStrip'
import { Results } from './bench/Results'
import { runTest, type Progress } from './bench/run'
import { saveReport, takeUnfinished } from './bench/store'

const root = createRoot(document.getElementById('root')!)

const start = async () => {
  // The same element each time, so that a new line of progress does not draw the app anew.
  const app = (
    <ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme">
      <App />
    </ThemeProvider>
  )
  let progress: Progress = { done: 0, text: '' }
  // A computer's screen stays on for longer than the test takes.
  let awake = !window.matchMedia('(pointer: coarse)').matches
  const show = () =>
    root.render(
      <>
        {app}
        <ProgressStrip {...progress} awake={awake} />
      </>
    )
  const letSleep = keepAwake((now) => {
    awake = now
    show()
  })
  const report = await runTest((now) => {
    progress = now
    show()
  }, saveReport)
  letSleep()
  root.render(<Results report={report} />)
}

const unfinished = takeUnfinished()
if (unfinished) root.render(<Results report={unfinished} />)
else void start()
