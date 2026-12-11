// The free-download mark, shared by the file export (exporter.jsx) and the browser's print (PrintDeck).
import { MARK_TEXT } from '../brandMark.js'

/** The free-download mark: «qalamai.uz» on every page; the last one also gets the QR card when `qr` is set. */
export default function WatermarkMark({ last, qr, className = 'export-wm' }) {
  if (last && qr) {
    return (
      <span className={`${className} has-qr`}>
        <img src={qr} alt="" />
        <b>{MARK_TEXT}</b>
      </span>
    )
  }
  return <span className={className}>{MARK_TEXT}</span>
}
