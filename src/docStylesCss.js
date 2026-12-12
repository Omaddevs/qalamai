// The five document designs (src/docStyles.js) as CSS, in one place for every surface that draws an
// A4 page: the file editor (.fe-page), the home preview and template cards (.mp) and print / Word
// export (docs.js PAGE_CSS, scope ''). Sizes are in em of the 14 pt body, so they scale with each
// surface's own type size. Body text is never touched: the university standard stays as it is.

/** CSS of the designs under `scope` (a selector such as ':is(.fe-page,.mp)', or '' for a whole page). */
export function docStyleCss(scope = '') {
  const s = scope ? `${scope} ` : ''
  return `
${s}.titul.ds-frame{box-sizing:border-box;padding:1.9em 1.7em;border:.27em double #111}
${s}.titul.ds-official{box-sizing:border-box;padding:2.1em 1.9em;border:.14em solid #111;outline:.055em solid #111;outline-offset:-.5em}
${s}.titul.ql.ds-lines,${s}.titul.ql.ds-modern{padding:0;border:0}
${s}.titul.ql.ds-official{padding:2.1em 1.9em;border:.14em solid #111}
${s}.titul.ds-official .t-ok p{text-align:left}
${s}.titul.ds-official .t-ok{margin-top:1.4em}
${s}.titul.ds-lines .t-top{padding-bottom:.7em;border-bottom:.22em double #111}
${s}.titul.ds-lines .t-mid{padding:1.3em 0;border-top:.06em solid #111;border-bottom:.06em solid #111}
${s}.titul.ds-lines .t-type{letter-spacing:.24em}
${s}.titul.ds-lines .t-city{padding-top:.6em;border-top:.22em double #111}
${s}.titul.ds-modern p{text-align:left}
${s}.titul.ds-modern .t-top p.t-fac{color:#333}
${s}.titul.ds-modern .t-mid{padding:.2em 0 .2em 1.1em;border-left:.42em solid #111}
${s}.titul.ds-modern .t-type{letter-spacing:.02em}
${s}.titul.ds-modern .t-subj{color:#333}
${s}.titul.ds-modern .t-who{align-self:flex-start;width:60%}
${s}h1.ds-frame{padding:.45em .6em;border:.22em double #111}
${s}table.info.ds-frame{border:.2em double #111}
${s}h1.ds-lines{padding:.45em 0;border-top:.22em double #111;border-bottom:.06em solid #111}
${s}table.info.ds-lines td{border-left:0;border-right:0}
${s}h1.ds-modern{padding-left:.7em;border-left:.42em solid #111;text-align:left}
${s}table.info.ds-modern td:first-child{background:#f1f1f1}
${s}.ds-approve{width:50%;margin:0 0 1em auto}
${s}.ds-approve p{text-indent:0;text-align:left}
`
}
