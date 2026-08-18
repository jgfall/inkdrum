import { sanitizeState } from './session'
import type { InkLayer, StudioState } from './types'

/**
 * Recipe JSON schema — a portable press look that can be loaded from external files.
 * Maps directly to StudioState but is designed for distribution (Gumroad packs, etc).
 */
export interface RecipeJSON {
  /** Recipe name for display */
  name: string
  /** Optional description */
  desc?: string
  /** Ink drum configurations */
  layers: Array<{
    inkId: string
    enabled?: boolean
    sep: number
    density?: number
    contrast?: number
    tex: number
    scale?: number
    angle?: number
    offX?: number
    offY?: number
    rot?: number
    seed?: number
  }>
  /** Paper stock ID or 'custom' */
  paperId?: string
  /** Custom paper hex color (when paperId is 'custom') */
  paperColor?: string
  /** Paper texture intensity 0..1 */
  paperTex?: number
  /** Press condition: ink spread / dot gain 0..1 */
  bleed?: number
  /** Press condition: uneven roller coverage 0..1 */
  roller?: number
  /** Press condition: scuff and grain 0..1 */
  grain?: number
  /** Press condition: edge falloff + drum streaks + hickeys 0..1 */
  wear?: number
  /** Global brightness adjustment -0.5..0.5 */
  bright?: number
  /** Global contrast adjustment 0.4..2 */
  contrast?: number
  /** Global saturation adjustment 0..2 */
  sat?: number
  /** Include crop + registration marks on exports */
  marks?: boolean
}

export type LoadRecipeResult =
  | {
      success: false
      error: string
    }
  | {
      success: true
      recipe: RecipeJSON
      state: Partial<StudioState>
    }

/**
 * Parse and validate a recipe JSON string.
 * Returns a sanitized StudioState partial ready to merge, or an error.
 */
export function loadRecipeFromJSON(jsonString: string): LoadRecipeResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonString)
  } catch (e) {
    return { success: false, error: 'Invalid JSON syntax' }
  }

  if (!parsed || typeof parsed !== 'object') {
    return { success: false, error: 'Recipe must be a JSON object' }
  }

  const raw = parsed as Partial<RecipeJSON>

  // Validate required fields
  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    return { success: false, error: 'Recipe must have a "name" field' }
  }

  if (!Array.isArray(raw.layers)) {
    return { success: false, error: 'Recipe must have a "layers" array' }
  }

  if (raw.layers.length === 0) {
    return { success: false, error: 'Recipe must have at least one layer' }
  }

  // Build a StudioState partial from the recipe
  const layers: InkLayer[] = []
  for (let i = 0; i < raw.layers.length; i++) {
    const rawLayer = raw.layers[i]
    if (!rawLayer || typeof rawLayer !== 'object') {
      return { success: false, error: `Layer ${i + 1} is invalid` }
    }

    if (typeof rawLayer.inkId !== 'string' || !rawLayer.inkId) {
      return { success: false, error: `Layer ${i + 1} missing valid "inkId"` }
    }

    if (typeof rawLayer.sep !== 'number' || rawLayer.sep < 0 || rawLayer.sep > 11) {
      return { success: false, error: `Layer ${i + 1} missing valid "sep" (0-11)` }
    }

    if (typeof rawLayer.tex !== 'number' || rawLayer.tex < 0 || rawLayer.tex > 6) {
      return { success: false, error: `Layer ${i + 1} missing valid "tex" (0-6)` }
    }

    layers.push({
      id: `R${Date.now().toString(36)}${i}`,
      inkId: rawLayer.inkId,
      enabled: rawLayer.enabled !== false,
      sep: rawLayer.sep,
      density: typeof rawLayer.density === 'number' ? rawLayer.density : 1,
      contrast: typeof rawLayer.contrast === 'number' ? rawLayer.contrast : 1,
      tex: rawLayer.tex,
      scale: typeof rawLayer.scale === 'number' ? rawLayer.scale : 2.5,
      angle: typeof rawLayer.angle === 'number' ? rawLayer.angle : 45,
      offX: typeof rawLayer.offX === 'number' ? rawLayer.offX : 0,
      offY: typeof rawLayer.offY === 'number' ? rawLayer.offY : 0,
      rot: typeof rawLayer.rot === 'number' ? rawLayer.rot : 0,
      seed: typeof rawLayer.seed === 'number' ? rawLayer.seed : Math.random() * 100,
    })
  }

  const partial: Partial<StudioState> = { layers }

  // Paper settings
  if (typeof raw.paperId === 'string') partial.paperId = raw.paperId
  if (typeof raw.paperColor === 'string') partial.paperColor = raw.paperColor
  if (typeof raw.paperTex === 'number') partial.paperTex = raw.paperTex

  // Press condition
  if (typeof raw.bleed === 'number') partial.bleed = raw.bleed
  if (typeof raw.roller === 'number') partial.roller = raw.roller
  if (typeof raw.grain === 'number') partial.grain = raw.grain
  if (typeof raw.wear === 'number') partial.wear = raw.wear

  // Global adjustments
  if (typeof raw.bright === 'number') partial.bright = raw.bright
  if (typeof raw.contrast === 'number') partial.contrast = raw.contrast
  if (typeof raw.sat === 'number') partial.sat = raw.sat
  if (typeof raw.marks === 'boolean') partial.marks = raw.marks

  // Validate the partial through the existing sanitizeState infrastructure
  const sanitized = sanitizeState({ ...partial, layers } as StudioState)
  if (!sanitized) {
    return { success: false, error: 'Recipe failed validation' }
  }

  const recipe: RecipeJSON = {
    name: raw.name.trim(),
    desc: raw.desc,
    layers: raw.layers,
    ...partial,
  }

  return { success: true, recipe, state: sanitized }
}

/**
 * Export a StudioState as a portable Recipe JSON.
 */
export function exportRecipeToJSON(name: string, desc: string | undefined, state: StudioState): string {
  const recipe: RecipeJSON = {
    name: name.trim() || 'UNNAMED RECIPE',
    desc: desc?.trim() || undefined,
    layers: state.layers.map((layer: InkLayer) => ({
      inkId: layer.inkId,
      enabled: layer.enabled,
      sep: layer.sep,
      density: layer.density,
      contrast: layer.contrast,
      tex: layer.tex,
      scale: layer.scale,
      angle: layer.angle,
      offX: layer.offX,
      offY: layer.offY,
      rot: layer.rot,
      seed: layer.seed,
    })),
    paperId: state.paperId,
    paperColor: state.paperColor,
    paperTex: state.paperTex,
    bleed: state.bleed,
    roller: state.roller,
    grain: state.grain,
    wear: state.wear,
    bright: state.bright,
    contrast: state.contrast,
    sat: state.sat,
    marks: state.marks,
  }

  return JSON.stringify(recipe, null, 2)
}
