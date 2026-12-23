import { Moon, Snowflake, Sun } from '@phosphor-icons/react'
import { t } from '../i18n/index.js'
import { inSnowSeason, setSnow, toggleTheme, useTheme } from '../theme.js'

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

/** Snow on / off — shown in the season, or all year once someone switched it on. */
export function SnowToggle({ size = 18 }) {
  const { snow } = useTheme()
  if (!snow && !inSnowSeason()) return null
  const label = snow ? t('snow.off') : t('snow.on')
  return (
    <button type="button" className="theme-tg snow" data-on={snow} onClick={() => setSnow(!snow)} aria-label={label} title={label}>
      <Snowflake size={size} weight="bold" />
    </button>
  )
}
