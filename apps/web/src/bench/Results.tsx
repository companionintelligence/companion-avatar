import { Fragment, useRef, useState } from 'react'

import { browserName } from './device'
import { ratioName, settingName } from './plan'
import type { AvatarLimit, AvatarReport, Measured, Report } from './run'
import { sharpest, together, verdictFor } from './verdict'

const headline = ({ avatars, app, rate, powerSaving, error }: Report): string => {
  if (error || avatars.length === 0) return error ?? 'The page was closed before anything could be measured.'
  const measured = avatars.map(({ settings }) => settings).filter((settings) => settings.length > 0)
  const best = sharpest(together(measured))
  return [
    powerSaving === 'probably on' && `Low Power Mode is probably on: the screen shows only ${rate} frames a second. Switch it off and run the test again.`,
    best ? `Every avatar keeps up at ${settingName(best)}.` : 'No setting keeps up for every avatar.',
    app && `The app starts with ${settingName(app)}.`,
    measured.length < avatars.length && `${avatars.length - measured.length} of ${avatars.length} avatars could not be measured.`
  ]
    .filter(Boolean)
    .join(' ')
}

const list = (...parts: unknown[]): string => parts.filter(Boolean).join(' · ')

/** How many times over the scene could be drawn, and what is too slow for more. */
const headroom = ({ factor, dropped, by }: AvatarLimit): string =>
  dropped === null ? `headroom ${factor}× or more` : `headroom ${factor}× (${by})`

/** A frame longer than this is seen as a jolt. */
const JOLT_MS = 50

/** What held up the avatars while they began to speak, in the order of the list. One line for all, so that a phone has room. */
const firstWords = (avatars: AvatarReport[]): string | false => {
  const longest = Math.max(0, ...avatars.map(({ start }) => start?.slowest ?? 0))
  const missed = avatars.map(({ start }) => start?.missed ?? '–').join(', ')
  return longest > JOLT_MS && `first words of each avatar: missed ${missed} frames, longest ${Math.round(longest)} ms`
}

/** The numbers behind an avatar's verdict: those of its sharpest setting that kept up, or else of its easiest one. */
const details = ({ settings, limit, load }: AvatarReport): string[] => {
  const shown = sharpest(settings) ?? settings[0]
  if (!shown) return []
  const { rest, speaking, drawing } = shown
  const missed = rest.missed + speaking.missed
  return [
    list(
      `${speaking.median.toFixed(1)} ms a frame, slowest 1 % ${Math.max(rest.slowest, speaking.slowest).toFixed(1)}`,
      `missed ${missed} of ${rest.frames + speaking.frames + missed}`,
      speaking.gpu && `GPU ${speaking.gpu.toFixed(1)}`
    ),
    list(`one drawing ${drawing.toFixed(1)} ms`, limit && headroom(limit), load && `loaded in ${(load.ms / 1000).toFixed(1)} s`)
  ]
}

const rateOf = ({ rest, speaking }: Measured): number => Math.round(Math.min(rest.rate, speaking.rate))

/** The frames a second that each avatar reached with each setting. */
const RateTable = ({ avatars, app }: Pick<Report, 'avatars' | 'app'>) => {
  const settings = [...(avatars[0]?.settings ?? [])].sort((a, b) => a.ratio - b.ratio || Number(a.shadows) - Number(b.shadows))
  const ratios = [...new Set(settings.map(({ ratio }) => ratio))]
  if (settings.length === 0) return null
  return (
    <table>
      <caption>Frames a second. The box marks what the app starts with.</caption>
      <thead>
        <tr>
          <th scope="col">Pixels</th>
          {ratios.map((ratio) => (
            <th key={ratio} colSpan={2} scope="colgroup">
              {ratioName(ratio)}
            </th>
          ))}
        </tr>
        <tr>
          <th scope="col">Shadows</th>
          {settings.map(({ ratio, shadows }) => (
            <th key={`${ratio} ${shadows}`} scope="col">
              {shadows ? 'yes' : 'no'}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {avatars.map((avatar) => (
          <tr key={avatar.name}>
            <th scope="row">{avatar.name}</th>
            {settings.map(({ ratio, shadows }) => {
              const one = avatar.settings.find((other) => other.ratio === ratio && other.shadows === shadows)
              const marks = [one && !one.held && 'late', app?.ratio === ratio && app.shadows === shadows && 'app']
              return (
                <td key={`${ratio} ${shadows}`} className={marks.filter(Boolean).join(' ')}>
                  {one ? rateOf(one) : '–'}
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The one screen the test ends with. It fits a phone, so that a picture of it tells everything that matters. */
export const Results = ({ report }: { report: Report }) => {
  const json = JSON.stringify(report)
  const field = useRef<HTMLTextAreaElement>(null)
  const [copied, setCopied] = useState<'yes' | 'by hand' | null>(null)
  const { device, rate, idleRate, avatars, finished, at } = report

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json)
      setCopied('yes')
    } catch {
      // Without https there is no clipboard, but a selected text can still be copied.
      field.current?.focus()
      field.current?.setSelectionRange(0, json.length)
      setCopied(document.execCommand('copy') ? 'yes' : 'by hand')
    }
  }

  return (
    <main className="bench-results">
      <h1>{browserName(navigator.userAgent, navigator.maxTouchPoints, device?.brands)}</h1>
      {device && (
        <p className="bench-quiet">
          {list(
            device.graphics.chip,
            `${device.screen.width} × ${device.screen.height} at ${ratioName(device.screen.ratio)}`,
            rate && (rate === idleRate ? `${rate} frames a second` : `${idleRate} frames a second, not tied to the screen: ${rate} are enough`)
          )}
        </p>
      )}
      <p className="bench-headline">
        {finished ? headline(report) : `Stopped at: ${at}. If nobody left the page, the browser closed it for taking too much memory.`}
      </p>
      <dl>
        {avatars.map((avatar) => (
          <Fragment key={avatar.name}>
            <dt>
              {avatar.name} <small>{avatar.kind}</small>
            </dt>
            <dd>{avatar.error ?? (avatar.settings.length > 0 ? verdictFor(avatar.settings) : 'not measured')}</dd>
            {details(avatar).map((line) => (
              <dd key={line} className="bench-quiet">
                {line}
              </dd>
            ))}
          </Fragment>
        ))}
      </dl>
      <RateTable avatars={avatars} app={report.app} />
      <p className="bench-quiet">
        {list(
          firstWords(avatars),
          report.interface && `${avatars[0].name} under the app's buttons and chat: ${headroom(report.interface)}`,
          report.powerSaving && `power saving ${report.powerSaving}`,
          device && `WebGPU ${device.webgpu ? 'yes' : 'no'}`,
          device && `largest texture ${device.graphics.limits.MAX_TEXTURE_SIZE}`,
          `took ${report.seconds} s`,
          `built ${report.build}`
        )}
      </p>
      <div className="bench-buttons">
        <button type="button" onClick={copy}>
          {copied === 'yes' ? 'Copied' : 'Copy all numbers'}
        </button>
        <button type="button" onClick={() => location.reload()}>
          Run again
        </button>
      </div>
      {copied === 'by hand' && <p className="bench-quiet">Hold the text below and choose Copy.</p>}
      <textarea ref={field} className={copied === 'by hand' ? undefined : 'bench-hidden'} aria-label="All numbers as JSON" readOnly value={json} />
    </main>
  )
}
