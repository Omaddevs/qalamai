// After a download on a phone: where the file went (Android → the Download folder, iPhone → Files →
// Downloads), with "Share" (straight to Telegram and others) and, in an app's own browser that can't
// save files (Instagram, Facebook …), a way out: open in the real browser, share, or copy the link.
// Listens for "qalam:saved" from src/lib/saveFile.js. Computers show their own download bar.
import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Copy, ExternalLink, Share2, X } from 'lucide-react'
import { isAndroid } from '../lib/saveFile.js'
import { t } from '../i18n/index.js'
import './saved-toast.css'

const SHOW_MS = 9000

const canShareFile = (blob, name) => {
  try {
    return Boolean(blob && navigator.canShare?.({ files: [new File([blob], name, { type: blob.type || 'application/octet-stream' })] }))
  } catch {
    return false
  }
}

/** Opens a link outside the app's web view: Android hands it to the default browser. */
function openOutside(link) {
  if (isAndroid) {
    window.location.href = `intent://${link.replace(/^https?:\/\//, '')}#Intent;scheme=https;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(link)};end`
    return
  }
  window.open(link, '_blank', 'noopener')
}

export default function SavedToast() {
  const [it, setIt] = useState(null)
  const [copied, setCopied] = useState(false)
  const timer = useRef(null)

  useEffect(() => {
    const on = (e) => {
      const d = e.detail ?? {}
      if (d.via === 'desktop') return
      clearTimeout(timer.current)
      setCopied(false)
      setIt({ ...d, key: Date.now() })
      // the "can't save here" sheet waits for a choice; the others go away by themselves
      if (d.via !== 'inapp') timer.current = setTimeout(() => setIt(null), SHOW_MS)
    }
    window.addEventListener('qalam:saved', on)
    return () => {
      window.removeEventListener('qalam:saved', on)
      clearTimeout(timer.current)
    }
  }, [])

  if (!it) return null
  const close = () => setIt(null)
  const inapp = it.via === 'inapp'
  const share = async () => {
    try {
      if (canShareFile(it.blob, it.name)) await navigator.share({ files: [new File([it.blob], it.name, { type: it.blob.type || 'application/octet-stream' })], title: it.name })
      else if (it.link && navigator.share) await navigator.share({ url: it.link, title: it.name })
    } catch {
      /* the person closed the share sheet */
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(it.link)
      setCopied(true)
    } catch {
      window.prompt(t('dl.copy'), it.link)
    }
  }
  const shareable = canShareFile(it.blob, it.name) || Boolean(it.link && navigator.share)
  const where = it.via === 'ios' ? t('dl.where.ios') : t('dl.where.android')

  return (
    <div className={`svt ${inapp ? 'svt-sheet' : ''}`} role="status" key={it.key}>
      <div className="svt-card">
        <button type="button" className="svt-x" onClick={close} aria-label={t('lv.close')}>
          <X size={16} />
        </button>
        <div className="svt-head">
          {!inapp && <CheckCircle2 size={20} className="svt-ok" />}
          <b>{inapp ? t('dl.inapp.title') : it.via === 'android' ? t('dl.started') : t('dl.done')}</b>
        </div>
        <p className="svt-name">{it.name}</p>
        <p className="svt-where">{inapp ? t('dl.inapp.body') : where}</p>
        <div className="svt-acts">
          {inapp && it.link && (
            <button type="button" className="svt-btn primary" onClick={() => openOutside(it.link)}>
              <ExternalLink size={15} /> {t('dl.inapp.browser')}
            </button>
          )}
          {shareable && (
            <button type="button" className={`svt-btn ${inapp ? '' : 'primary'}`} onClick={share}>
              <Share2 size={15} /> {t('dl.share')}
            </button>
          )}
          {inapp && it.link && (
            <button type="button" className="svt-btn" onClick={copy}>
              <Copy size={15} /> {copied ? t('dl.copied') : t('dl.copy')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
