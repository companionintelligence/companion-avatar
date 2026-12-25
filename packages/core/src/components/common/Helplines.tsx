import {
  CRISIS_LINES,
  EMERGENCY_NUMBERS,
  OTHER_LINES_URL,
  type Helpline
} from '../../services/safety/crisisLines'
import { openInAppBrowser } from '../../utils/inAppBrowser'

const digits = (number: string) => number.replace(/\s/g, '')

const Rows = ({ lines }: { lines: readonly Helpline[] }) =>
  lines.map(({ places, call, text }) => (
    <li key={places}>
      <span>{places}</span>
      <a href={`tel:${digits(call)}`}>Call {call}</a>
      {text && <a href={`sms:${digits(text)}`}>Text {text}</a>}
    </li>
  ))

/** The crisis lines of the countries most visitors are in, and where to find the others. */
export const CrisisLines = () => (
  <ul className="helplines">
    <Rows lines={CRISIS_LINES} />
    <li>
      <span>Other countries</span>
      <a href={OTHER_LINES_URL} target="_blank" rel="noopener noreferrer" onClick={openInAppBrowser}>
        findahelpline.com
      </a>
    </li>
  </ul>
)

export const EmergencyNumbers = () => (
  <ul className="helplines">
    <Rows lines={EMERGENCY_NUMBERS} />
  </ul>
)
