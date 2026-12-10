// The font of Orca's file editor, as `editor.readTypography` reports it, turned
// into CSS values for the preview. Pure: editor/search.ts sets the variables.

export type Typography = {
  cssFontFamily: string
  fontSize: number
  fontWeight: string
  lineHeight: number
  fontLigatures: boolean
}

/** Monaco reads lineHeight 0 as automatic and below 8 as a multiple of the font size. */
export function lineHeightPx(t: Pick<Typography, 'fontSize' | 'lineHeight'>): number {
  if (t.lineHeight <= 0) return Math.round(t.fontSize * 1.35)
  return t.lineHeight < 8 ? Math.round(t.fontSize * t.lineHeight) : t.lineHeight
}
