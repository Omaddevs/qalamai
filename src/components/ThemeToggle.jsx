import { Moon, Sun } from '@phosphor-icons/react'
import { t } from '../i18n/index.js'
import { toggleTheme, useTheme } from '../theme.js'

/** Sun ⇄ moon: light or dark interface (src/theme.js). */
export function ThemeToggle({ size = 18 }) {
  const { theme } = useTheme()
  const dark = theme === 'dark'
  const label = dark ? t('theme.toLight') : t('theme.toDark')
  return (
    <button type="button" className="theme-tg" data-dark={dark} onClick={toggleTheme} aria-label={label} title={label}>
      <Sun className="tg-sun" size={size} weight="fill" />
      <Moon className="tg-moon" size={size} weight="fill" />
    </button>
  )
}
