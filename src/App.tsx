import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RisoRenderer, pressLayers } from './gl/renderer'
import { makeDemoImage } from './demoImage'
import { INKS, PAPERS, PRESETS, defaultState, inkById, paperHex, randomRun } from './inks'
import { MAX_LAYERS, SEP_MODES, TEX_MODES, makeLayer, uid, type InkLayer, type StudioState } from './types'
import { Section, Select, Slider } from './components/controls'
import {
  addTrimMarks,
  canvasToBlob,
  download,
  jobSheet,
  plateFile,
  slug,
  type SepMode,
} from './separations'
import { makeZip, type ZipEntry } from './zip'

const PREVIEW_MAX = 2048
const EXPORT_MAX = 4200

function fitInto(w: number, h: number, max: number) {
  const s = Math.min(1, max / Math.max(w, h))
  return { w: Math.round(w * s), h: Math.round(h * s) }
}

function downscale(src: CanvasImageSource, sw: number, sh: number, max: number): HTMLCanvasElement {
  const { w, h } = fitInto(sw, sh, max)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, 0, 0, w, h)
  return c
}

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const round = (v: number, digits: number) => {
  const f = 10 ** digits
  return Math.round(v * f) / f
}

const REG_LIMIT = 20
const SKEW_LIMIT = 2
const DRAG_SLOP = 4
const NUDGE_STEP = 0.5
/** Plates catch on true registration so a drag can find it exactly. */
const magnet = (v: number, pull: number) => (Math.abs(v) < pull ? 0 : v)
const toStep = (v: number) => Math.round(v / NUDGE_STEP) * NUDGE_STEP
const signed = (v: number, digits = 1) => `${v > 0 ? '+' : ''}${v.toFixed(digits)}`

const RECIPES_KEY = 'inkdrum-custom-recipes-v1'

interface SavedRecipe {
  id: string
  name: string
  state: StudioState
}

type RegDragMode = 'slide' | 'twist'

interface RegDrag {
  id: string
  mode: RegDragMode
  /** False until the press travels far enough to count as a drag, not a click. */
  moved: boolean
  /** Pointer origin and the plate's registration when the grab started. */
  x: number
  y: number
  offX: number
  offY: number
  rot: number
}

interface PanDrag {
  x: number
  y: number
  scrollLeft: number
  scrollTop: number
}

function mergeRecipe(state: StudioState, recipe: Partial<StudioState>): StudioState {
  const merged = { ...state, ...recipe }
  merged.selectedId = merged.layers[0]?.id ?? null
  return merged
}

function restoreRecipes(): SavedRecipe[] {
  try {
    const raw = localStorage.getItem(RECIPES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as SavedRecipe[]
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (recipe) =>
        typeof recipe?.id === 'string' &&
        typeof recipe.name === 'string' &&
        recipe.state &&
        Array.isArray(recipe.state.layers),
    )
  } catch {
    return []
  }
}

/** Two plates landing out of true — what shaking the press does to them. */
function ShakeIcon() {
  return (
    <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" aria-hidden="true">
      <rect
        x="1.6"
        y="1.6"
        width="7.2"
        height="7.2"
        strokeWidth="1.4"
        opacity="0.5"
        transform="rotate(-8 5.2 5.2)"
      />
      <rect x="5.2" y="5.2" width="7.2" height="7.2" strokeWidth="1.4" />
    </svg>
  )
}

/** The printer's registration target the plates line up on. */
function AlignIcon() {
  return (
    <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" aria-hidden="true">
      <circle cx="7" cy="7" r="3.3" strokeWidth="1.4" />
      <path d="M7 0.7V3.7M7 10.3v3M0.7 7h3M10.3 7h3" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

export default function App() {
  const [state, setState] = useState<StudioState>(defaultState)
  const [customRecipes, setCustomRecipes] = useState<SavedRecipe[]>(restoreRecipes)
  const [recipeName, setRecipeName] = useState('')
  const [glError, setGlError] = useState<string | null>(null)
  const [imgName, setImgName] = useState('SAMPLE — SUNSET.TEST')
  const [imgDims, setImgDims] = useState({ w: 0, h: 0 })
  const [zoom, setZoom] = useState<'fit' | number>('fit')
  const [busy, setBusy] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [layerPreview, setLayerPreview] = useState<{ id: string; patch: Partial<InkLayer> } | null>(null)
  const [fx, setFx] = useState<{ kind: 'shake' | 'align'; n: number } | null>(null)
  const [dragMode, setDragMode] = useState<RegDragMode | null>(null)
  const [panning, setPanning] = useState(false)
  const [plateFlash, setPlateFlash] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)

  const rendererRef = useRef<RisoRenderer | null>(null)
  const previewRef = useRef<HTMLCanvasElement | null>(null) // downscaled source
  const fullRef = useRef<HTMLCanvasElement | null>(null) // full-res source
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const dragRef = useRef<RegDrag | null>(null)
  const panRef = useRef<PanDrag | null>(null)
  const helpRef = useRef<HTMLDivElement | null>(null)
  const flashTimer = useRef(0)
  const [viewport, setViewport] = useState({ w: 800, h: 600 })

  const loadSource = useCallback((src: CanvasImageSource, w: number, h: number) => {
    const full = downscale(src, w, h, EXPORT_MAX)
    const preview = downscale(full, full.width, full.height, PREVIEW_MAX)
    fullRef.current = full
    previewRef.current = preview
    rendererRef.current?.setImage(preview)
    setImgDims({ w: full.width, h: full.height })
  }, [])

  const canvasRef = useCallback(
    (el: HTMLCanvasElement | null) => {
      if (el && !rendererRef.current) {
        try {
          rendererRef.current = new RisoRenderer(el)
        } catch {
          setGlError('THIS PRESS NEEDS WEBGL2 — TRY A CURRENT BROWSER.')
          return
        }
        const demo = makeDemoImage()
        loadSource(demo, demo.width, demo.height)
      }
    },
    [loadSource],
  )

  useEffect(() => {
    try {
      localStorage.setItem(RECIPES_KEY, JSON.stringify(customRecipes))
    } catch {
      // storage full/blocked — custom recipes remain available this session
    }
  }, [customRecipes])

  const loadFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/')) return
      try {
        const bmp = await createImageBitmap(file)
        loadSource(bmp, bmp.width, bmp.height)
        setImgName(file.name.toUpperCase())
        const process = PRESETS.find((preset) => preset.id === 'process')
        if (process) {
          setState((state) =>
            mergeRecipe(state, {
              ...process.build(),
              bright: 0,
              contrast: 1,
              sat: 1,
            }),
          )
        }
        bmp.close()
      } catch {
        // unreadable file — ignore
      }
    },
    [loadSource],
  )

  const renderState = useMemo<StudioState>(() => {
    if (!layerPreview) return state
    return {
      ...state,
      layers: state.layers.map((layer) =>
        layer.id === layerPreview.id ? { ...layer, ...layerPreview.patch } : layer,
      ),
    }
  }, [state, layerPreview])

  // ---- render loop (rAF-throttled) ----
  const frameReq = useRef(0)
  useEffect(() => {
    cancelAnimationFrame(frameReq.current)
    frameReq.current = requestAnimationFrame(() => {
      const r = rendererRef.current
      const p = previewRef.current
      if (r && p) r.render(renderState, p.width, p.height)
    })
    return () => cancelAnimationFrame(frameReq.current)
  }, [renderState, imgDims])

  // ---- viewport tracking ----
  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => {
      setViewport({ w: e.contentRect.width, h: e.contentRect.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // ---- help panel dismissal ----
  useEffect(() => {
    if (!helpOpen) return
    const onPointerDown = (e: PointerEvent) => {
      if (!helpRef.current?.contains(e.target as Node)) setHelpOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHelpOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [helpOpen])

  // ---- paste to load ----
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = e.clipboardData?.files?.[0]
      if (f) loadFile(f)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [loadFile])

  const pw = previewRef.current?.width ?? 1
  const ph = previewRef.current?.height ?? 1
  const fitScale = Math.min((viewport.w - 64) / pw, (viewport.h - 64) / ph, 3)
  const scale = zoom === 'fit' ? fitScale : zoom
  const displayW = Math.max(40, pw * scale)
  const zoomPct = Math.round(scale * 100)

  const selected = state.layers.find((l) => l.id === state.selectedId) ?? null

  const set = (patch: Partial<StudioState>) => setState((s) => ({ ...s, ...patch }))
  const setLayer = (id: string, patch: Partial<InkLayer>) =>
    setState((s) => ({
      ...s,
      layers: s.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }))

  const addLayer = () => {
    setState((s) => {
      if (s.layers.length >= MAX_LAYERS) return s
      const used = new Set(s.layers.map((l) => l.inkId))
      const ink = INKS.find((i) => !used.has(i.id)) ?? INKS[0]
      const layer = makeLayer(ink.id, {
        sep: 9,
        angle: [15, 75, 0, 45, 30, 60][s.layers.length % 6],
        offX: rand(-3, 3),
        offY: rand(-3, 3),
        rot: rand(-0.3, 0.3),
      })
      return { ...s, layers: [...s.layers, layer], selectedId: layer.id }
    })
  }

  const removeLayer = (id: string) =>
    setState((s) => {
      const layers = s.layers.filter((l) => l.id !== id)
      return { ...s, layers, selectedId: s.selectedId === id ? (layers[0]?.id ?? null) : s.selectedId }
    })

  const moveLayer = (id: string, dir: -1 | 1) =>
    setState((s) => {
      const i = s.layers.findIndex((l) => l.id === id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= s.layers.length) return s
      const layers = [...s.layers]
      ;[layers[i], layers[j]] = [layers[j], layers[i]]
      return { ...s, layers }
    })

  const applyPreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id)
    if (!p) return
    setState((s) => mergeRecipe(s, p.build()))
  }

  const saveCustomRecipe = () => {
    const fallbackName = `CUSTOM ${String(customRecipes.length + 1).padStart(2, '0')}`
    const name = recipeName.trim().toUpperCase() || fallbackName
    const snapshot: StudioState = {
      ...state,
      layers: state.layers.map((layer) => ({ ...layer })),
    }
    setCustomRecipes((recipes) => [{ id: `R${Date.now().toString(36)}`, name, state: snapshot }, ...recipes])
    setRecipeName('')
  }

  const applyCustomRecipe = (recipe: SavedRecipe) => {
    const layers = recipe.state.layers.map((layer) => ({ ...layer, id: uid() }))
    setState((s) => mergeRecipe(s, { ...recipe.state, layers }))
  }

  const removeCustomRecipe = (id: string) => {
    setCustomRecipes((recipes) => recipes.filter((recipe) => recipe.id !== id))
  }

  const randomize = () => {
    setState((s) => mergeRecipe(s, randomRun()))
  }

  /** Replays the paper animation even when the same jolt fires twice in a row. */
  const jolt = (kind: 'shake' | 'align') => setFx((f) => ({ kind, n: (f?.n ?? 0) + 1 }))

  const shakeAll = () => {
    setState((s) => ({
      ...s,
      layers: s.layers.map((l) => ({
        ...l,
        offX: rand(-5, 5),
        offY: rand(-5, 5),
        rot: rand(-0.6, 0.6),
        seed: Math.random() * 100,
      })),
    }))
    jolt('shake')
  }

  const alignAll = () => {
    setState((s) => ({ ...s, layers: s.layers.map((l) => ({ ...l, offX: 0, offY: 0, rot: 0 })) }))
    jolt('align')
  }

  const misregistered = state.layers.some((l) => l.offX !== 0 || l.offY !== 0 || l.rot !== 0)
  const plateOffTrue = !!selected && (!!selected.offX || !!selected.offY || !!selected.rot)

  /** Names the live plate on the sheet for a beat, then gets out of the way. */
  const flashPlate = useCallback(() => {
    setPlateFlash(true)
    window.clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setPlateFlash(false), 1300)
  }, [])

  useEffect(() => {
    if (state.selectedId) flashPlate()
  }, [state.selectedId, flashPlate])

  useEffect(() => () => window.clearTimeout(flashTimer.current), [])

  const cycleDrum = (dir: 1 | -1) =>
    setState((s) => {
      if (!s.layers.length) return s
      const i = s.layers.findIndex((l) => l.id === s.selectedId)
      if (i < 0) return { ...s, selectedId: s.layers[0].id }
      return { ...s, selectedId: s.layers[(i + dir + s.layers.length) % s.layers.length].id }
    })

  // ---- ⌘/ctrl-drag pans the bed; plain drag registers the selected plate ----
  const startPan = (e: React.PointerEvent<HTMLElement>) => {
    const sc = scrollRef.current
    if (!sc || e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    panRef.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: sc.scrollLeft,
      scrollTop: sc.scrollTop,
    }
    setPanning(true)
  }

  const movePan = (e: React.PointerEvent<HTMLElement>) => {
    const p = panRef.current
    const sc = scrollRef.current
    if (!p || !sc) return
    sc.scrollLeft = p.scrollLeft - (e.clientX - p.x)
    sc.scrollTop = p.scrollTop - (e.clientY - p.y)
  }

  const endPan = () => {
    if (!panRef.current) return
    panRef.current = null
    setPanning(false)
  }

  const startRegDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    if (e.metaKey || e.ctrlKey) {
      startPan(e)
      return
    }
    if (!selected) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const mode = e.shiftKey ? 'twist' : 'slide'
    dragRef.current = {
      id: selected.id,
      mode,
      moved: false,
      x: e.clientX,
      y: e.clientY,
      offX: selected.offX,
      offY: selected.offY,
      rot: selected.rot,
    }
    setDragMode(mode)
  }

  const moveRegDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (panRef.current) {
      movePan(e)
      return
    }
    const d = dragRef.current
    if (!d) return
    let dx = e.clientX - d.x
    let dy = e.clientY - d.y
    if (!d.moved) {
      // hold the plate still until the press clearly isn't a click, then take
      // the crossing point as the new origin so the ink doesn't jump
      if (Math.hypot(dx, dy) < DRAG_SLOP) return
      d.moved = true
      d.x = e.clientX
      d.y = e.clientY
      dx = 0
      dy = 0
    }
    if (d.mode === 'twist') {
      setLayer(d.id, {
        rot: magnet(clamp(round(d.rot + dx * 0.01, 2), -SKEW_LIMIT, SKEW_LIMIT), 0.06),
      })
    } else {
      setLayer(d.id, {
        offX: magnet(clamp(round(d.offX + dx / scale, 1), -REG_LIMIT, REG_LIMIT), 0.7),
        offY: magnet(clamp(round(d.offY + dy / scale, 1), -REG_LIMIT, REG_LIMIT), 0.7),
      })
    }
  }

  const endRegDrag = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (panRef.current) {
      endPan()
      return
    }
    const d = dragRef.current
    if (!d) return
    dragRef.current = null
    setDragMode(null)
    // a press that never travelled is a click: walk to the next drum
    if (e && !d.moved) {
      cycleDrum(e.shiftKey ? -1 : 1)
      flashPlate()
    }
  }

  // ---- arrow keys nudge the selected plate a half pixel at a time ----
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      // leave the rails alone so arrows still scroll and drive their controls
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.closest('.rail'))) return
      const nudge: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      }
      const dir = nudge[e.key]
      if (!dir) return
      const step = e.shiftKey ? 4 * NUDGE_STEP : NUDGE_STEP
      e.preventDefault()
      setState((s) => {
        const id = s.selectedId
        if (!id) return s
        // snap onto the nudge grid so repeated taps can land exactly on true
        return {
          ...s,
          layers: s.layers.map((l) =>
            l.id === id
              ? {
                  ...l,
                  offX: clamp(toStep(l.offX + dir[0] * step), -REG_LIMIT, REG_LIMIT),
                  offY: clamp(toStep(l.offY + dir[1] * step), -REG_LIMIT, REG_LIMIT),
                }
              : l,
          ),
        }
      })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  /** Swap in the full-res source, run `job`, then restore the preview. */
  const onPress = async (label: string, job: (r: RisoRenderer, full: HTMLCanvasElement) => Promise<void>) => {
    const r = rendererRef.current
    const full = fullRef.current
    const preview = previewRef.current
    if (!r || !full || !preview || busy) return
    setBusy(label)
    await new Promise((res) => setTimeout(res, 30)) // let the button state paint
    try {
      r.setImage(full)
      await job(r, full)
    } finally {
      r.setImage(preview)
      r.render(state, preview.width, preview.height)
      setBusy(null)
    }
  }

  const exportPng = (mult: number) =>
    onPress('PRINTING…', async (r, full) => {
      const { w, h } = fitInto(full.width * mult, full.height * mult, EXPORT_MAX * 2)
      r.render(state, w, h)
      const blob = await canvasToBlob(r.canvas)
      if (blob) download(blob, `inkdrum-print-${Date.now().toString(36)}.png`)
    })

  const exportSeparations = (mode: SepMode) =>
    onPress(mode === 'master' ? 'PULLING PLATES…' : 'PULLING PASSES…', async (r, full) => {
      const layers = pressLayers(state)
      if (!layers.length) return
      const bg = mode === 'master' ? '#ffffff' : paperHex(state)
      const entries: ZipEntry[] = []

      for (let i = 0; i < layers.length; i++) {
        r.renderSeparation(state, i, mode, full.width, full.height)
        const ink = inkById(layers[i].inkId)
        const label = `${String(i + 1).padStart(2, '0')} / ${layers.length}  ${ink.name}  ${ink.hex.toUpperCase()}  ${
          SEP_MODES[layers[i].sep]?.name ?? ''
        }`
        const out = state.marks ? addTrimMarks(r.canvas, bg, label) : r.canvas
        const blob = await canvasToBlob(out)
        if (blob) {
          entries.push({
            name: plateFile(i, layers[i], mode),
            data: new Uint8Array(await blob.arrayBuffer()),
          })
        }
      }

      const sheet = jobSheet(state, layers, mode, {
        source: imgName,
        w: full.width,
        h: full.height,
      })
      entries.push({ name: 'JOB-SHEET.txt', data: new TextEncoder().encode(sheet) })
      download(makeZip(entries), `inkdrum-${slug(imgName)}-${mode}s.zip`)
    })

  const inkCount = state.layers.filter((l) => l.enabled).length
  const paperName = PAPERS.find((p) => p.id === state.paperId)?.name ?? 'CUSTOM'
  const jobTicket = useMemo(
    () => `${inkCount} COLOR${inkCount === 1 ? '' : 'S'} / ${paperName}`,
    [inkCount, paperName],
  )

  return (
    <div
      className="app"
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={(e) => {
        if (e.target === e.currentTarget) setDragOver(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragOver(false)
        const f = e.dataTransfer.files?.[0]
        if (f) loadFile(f)
      }}
    >
      {dragOver && (
        <div className="drop-veil">
          <div className="drop-veil-card">FEED THE MACHINE ↓</div>
        </div>
      )}

      <header className="masthead">
        <div className="brand">
          <h1>
            <img className="brand-logo" src="/logo.png" alt="inkdrum" width={160} height={35} />
          </h1>
          <span className="brand-sub">RISOGRAPHISH PRINT SHOP</span>
        </div>
        <div className="masthead-actions">
          <span className="job-ticket">{jobTicket}</span>
          <button className="btn btn-yellow" onClick={randomize}>
            ⚄ RANDOM RUN
          </button>
          <button className="btn btn-pink" disabled={!!busy} onClick={() => exportPng(1)}>
            {busy ?? '⇩ EXPORT PRINT'}
          </button>
        </div>
      </header>

      <div className="workbench">
        {/* ---------------- LEFT ---------------- */}
        <aside className="rail rail-left">
          <Section num="01" title="ORIGINAL" accent="var(--riso-yellow)">
            <button
              className="dropzone"
              onClick={() => fileInputRef.current?.click()}
              title="Load an image"
            >
              <span className="dz-icon">⎙</span>
              <span className="dz-label">DROP / CLICK / PASTE</span>
              <span className="dz-hint">PNG · JPG · WEBP</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) loadFile(f)
                e.target.value = ''
              }}
            />
            <div className="file-readout">
              <span className="file-name" title={imgName}>
                {imgName}
              </span>
              <span className="file-dims">
                {imgDims.w}×{imgDims.h}
              </span>
            </div>
          </Section>

          <Section num="02" title="INK DRUMS" accent="var(--riso-pink)">
            <ol className="drum-list">
              {state.layers.map((l, i) => {
                const ink = inkById(l.inkId)
                return (
                  <li
                    key={l.id}
                    className={`drum ${l.id === state.selectedId ? 'is-selected' : ''} ${l.enabled ? '' : 'is-off'}`}
                  >
                    <button className="drum-main" onClick={() => set({ selectedId: l.id })} title="Select drum">
                      <span className="drum-chip" style={{ background: ink.hex }} />
                      <span className="drum-name">
                        {ink.name}
                        {ink.fluoro && <em className="fluoro-tag">FLUO</em>}
                      </span>
                      <span className="drum-sep">{SEP_MODES[l.sep]?.short}</span>
                    </button>
                    <div className="drum-tools">
                      <button title="Move up" disabled={i === 0} onClick={() => moveLayer(l.id, -1)}>
                        ↑
                      </button>
                      <button
                        title="Move down"
                        disabled={i === state.layers.length - 1}
                        onClick={() => moveLayer(l.id, 1)}
                      >
                        ↓
                      </button>
                      <button
                        title={l.enabled ? 'Mute drum' : 'Unmute drum'}
                        className={l.enabled ? 'is-on' : ''}
                        onClick={() => setLayer(l.id, { enabled: !l.enabled })}
                      >
                        {l.enabled ? '●' : '○'}
                      </button>
                    </div>
                  </li>
                )
              })}
            </ol>
            <button
              className="btn btn-block btn-outline"
              disabled={state.layers.length >= MAX_LAYERS}
              onClick={addLayer}
            >
              + LOAD DRUM ({state.layers.length}/{MAX_LAYERS})
            </button>
          </Section>

          <Section num="03" title="HOUSE RECIPES" accent="var(--riso-blue)" defaultOpen={false}>
            <div className="preset-list">
              {PRESETS.map((p) => (
                <button key={p.id} className="preset" onClick={() => applyPreset(p.id)}>
                  <span className="preset-name">{p.name}</span>
                  <span className="preset-desc">{p.desc}</span>
                </button>
              ))}
            </div>
            <div className="custom-recipes">
              <div className="custom-recipes-head">CUSTOM RECIPES</div>
              <form
                className="recipe-save"
                onSubmit={(event) => {
                  event.preventDefault()
                  saveCustomRecipe()
                }}
              >
                <input
                  type="text"
                  value={recipeName}
                  maxLength={28}
                  placeholder={`CUSTOM ${String(customRecipes.length + 1).padStart(2, '0')}`}
                  aria-label="Custom recipe name"
                  onChange={(event) => setRecipeName(event.target.value)}
                />
                <button className="btn btn-mini btn-yellow" type="submit" disabled={state.layers.length === 0}>
                  SAVE
                </button>
              </form>
              {customRecipes.length > 0 ? (
                <div className="preset-list custom-recipe-list">
                  {customRecipes.map((recipe) => (
                    <div className="custom-recipe" key={recipe.id}>
                      <button className="preset custom-recipe-main" onClick={() => applyCustomRecipe(recipe)}>
                        <span className="preset-name">{recipe.name}</span>
                        <span className="preset-desc">
                          {recipe.state.layers.length} DRUM{recipe.state.layers.length === 1 ? '' : 'S'} ·{' '}
                          {PAPERS.find((paper) => paper.id === recipe.state.paperId)?.name ?? 'CUSTOM STOCK'}
                        </span>
                      </button>
                      <button
                        className="custom-recipe-delete"
                        title={`Delete ${recipe.name}`}
                        aria-label={`Delete ${recipe.name}`}
                        onClick={() => removeCustomRecipe(recipe.id)}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="custom-recipes-empty">SAVE THE CURRENT PRESS SETUP FOR LATER.</p>
              )}
            </div>
          </Section>

          <footer className="rail-foot">
            100% ORGANIC SOY INK · SHAKE WELL
            <br />
            MISPRINTS ARE PART OF THE FUN!
            <br />
            <a
              className="rail-foot-link"
              href="https://x.com/jacksonfall"
              target="_blank"
              rel="noopener noreferrer"
            >
              MADE BY JACKSON GREATHOUSE FALL
            </a>
            <br />
            <a
              className="rail-foot-link"
              href="https://buymeacoffee.com/jacksonfall"
              target="_blank"
              rel="noopener noreferrer"
            >
              BUY ME A COFFEE
            </a>
          </footer>
        </aside>

        {/* ---------------- CENTER ---------------- */}
        <main className={`pressbed ${panning ? 'is-panning' : ''}`} ref={viewportRef}>
          <div
            className="pressbed-scroll"
            ref={scrollRef}
            onPointerDown={(e) => {
              // empty bed (not the sheet) — ⌘/ctrl-drag still pans
              if (e.target !== e.currentTarget) return
              if (e.metaKey || e.ctrlKey) startPan(e)
            }}
            onPointerMove={movePan}
            onPointerUp={endPan}
            onPointerCancel={endPan}
          >
            {glError ? (
              <div className="gl-error">{glError}</div>
            ) : (
              <div
                className={[
                  'print',
                  selected ? 'can-register' : '',
                  dragMode ? 'is-registering' : '',
                  panning ? 'is-panning' : '',
                  fx ? `fx-${fx.kind}-${fx.n % 2 ? 'a' : 'b'}` : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{ width: displayW }}
                onPointerDown={startRegDrag}
                onPointerMove={moveRegDrag}
                onPointerUp={endRegDrag}
                onPointerCancel={() => endRegDrag()}
                onAnimationEnd={(e) => {
                  if (e.target === e.currentTarget) setFx(null)
                }}
              >
                <canvas ref={canvasRef} />
                {fx?.kind === 'align' && (
                  <div className="reg-marks" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* pinned to the bed, not the sheet, so zoom and scroll can't hide it */}
          {selected && (
            <div className={`reg-live ${dragMode ? 'is-live' : plateFlash ? 'is-flash' : ''}`}>
              <span className="reg-live-chip" style={{ background: inkById(selected.inkId).hex }} />
              {inkById(selected.inkId).name} PLATE
              {(dragMode || plateOffTrue) && (
                <span className="reg-live-val">
                  {dragMode === 'twist'
                    ? `SKEW ${signed(selected.rot, 2)}°`
                    : `X ${signed(selected.offX)} Y ${signed(selected.offY)}`}
                </span>
              )}
            </div>
          )}

          <div className="pressbed-hud">
            <div className="hud-pill">
              <button
                className="hud-btn"
                onClick={() => setZoom(Math.max(0.1, (zoom === 'fit' ? fitScale : zoom) / 1.25))}
              >
                −
              </button>
              <button className="hud-zoom" onClick={() => setZoom('fit')} title="Fit to bed">
                {zoomPct}%
              </button>
              <button
                className="hud-btn"
                onClick={() => setZoom(Math.min(4, (zoom === 'fit' ? fitScale : zoom) * 1.25))}
              >
                +
              </button>
              <span className="hud-sep" />
              <button
                className={`hud-btn hud-wide ${zoom === 'fit' ? 'is-active' : ''}`}
                onClick={() => setZoom('fit')}
              >
                FIT
              </button>
              <button
                className={`hud-btn hud-wide ${zoom === 1 ? 'is-active' : ''}`}
                onClick={() => setZoom(1)}
              >
                1:1
              </button>
            </div>

            <div className="hud-pill">
              <button
                className="hud-btn hud-wide"
                disabled={!state.layers.length}
                title="Knock every drum out of true, like a press that needs a whack"
                onClick={shakeAll}
              >
                <ShakeIcon />
                SHAKE
              </button>
              <button
                className="hud-btn hud-wide"
                disabled={!misregistered}
                title="Bring every drum back onto the registration mark"
                onClick={alignAll}
              >
                <AlignIcon />
                ALIGN
              </button>
            </div>
          </div>

          <div className="pressbed-help" ref={helpRef}>
            {helpOpen && (
              <div className="help-pop">
                <div className="help-head">REGISTRATION</div>
                <p className="help-lede">
                  EVERY DRUM PRINTS ITS OWN PASS. SHIFT ONE OFF TRUE AND ITS INK LANDS BESIDE THE
                  REST — THAT'S THE RISO MISPRINT LOOK.
                </p>
                <dl className="help-keys">
                  <dt>CLICK PROOF</dt>
                  <dd>NEXT DRUM (SHIFT: BACK)</dd>
                  <dt>DRAG PROOF</dt>
                  <dd>SLIDE THIS PLATE</dd>
                  <dt>SHIFT-DRAG</dt>
                  <dd>SKEW THIS PLATE</dd>
                  <dt>⌘-DRAG</dt>
                  <dd>PAN THE BED</dd>
                  <dt>ARROWS</dt>
                  <dd>NUDGE ½PX (SHIFT: 2PX)</dd>
                  <dt>NEAR TRUE</dt>
                  <dd>THE PLATE SNAPS BACK</dd>
                </dl>
              </div>
            )}
            <button
              className={`help-btn ${helpOpen ? 'is-active' : ''}`}
              aria-expanded={helpOpen}
              aria-haspopup="dialog"
              aria-label="How registration works"
              title="How registration works"
              onClick={() => setHelpOpen((open) => !open)}
            >
              ?
            </button>
          </div>
        </main>

        {/* ---------------- RIGHT ---------------- */}
        <aside className="rail rail-right">
          {selected ? (
            <Section num="04" title="DRUM SETTINGS" accent={inkById(selected.inkId).hex}>
              <div className="swatch-grid" role="listbox" aria-label="Riso ink">
                {INKS.map((ink) => (
                  <button
                    key={ink.id}
                    className={`swatch ${ink.id === selected.inkId ? 'is-active' : ''}`}
                    style={{ background: ink.hex }}
                    data-tip={ink.name + (ink.fluoro ? ' · FLUO' : '')}
                    aria-label={ink.name + (ink.fluoro ? ' (fluorescent)' : '')}
                    onClick={() => setLayer(selected.id, { inkId: ink.id })}
                  />
                ))}
              </div>
              <div className="ink-readout">
                <b>{inkById(selected.inkId).name}</b>
                <span>{inkById(selected.inkId).hex.toUpperCase()}</span>
              </div>

              <Select
                label="PULLS FROM"
                value={selected.sep}
                options={SEP_MODES.map((m) => ({ value: m.id, label: m.name }))}
                onChange={(v) => setLayer(selected.id, { sep: parseInt(v) })}
                onPreview={(v) =>
                  setLayerPreview(v === null ? null : { id: selected.id, patch: { sep: parseInt(v) } })
                }
              />
              <Slider
                label="INK DENSITY"
                value={selected.density}
                min={0}
                max={2}
                fmt={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => setLayer(selected.id, { density: v })}
              />
              <Slider
                label="PLATE CONTRAST"
                value={selected.contrast}
                min={0.2}
                max={2.5}
                onChange={(v) => setLayer(selected.id, { contrast: v })}
              />

              <Select
                label="SCREEN"
                value={selected.tex}
                options={TEX_MODES.map((m) => ({ value: m.id, label: m.name }))}
                onChange={(v) => setLayer(selected.id, { tex: parseInt(v) })}
                onPreview={(v) =>
                  setLayerPreview(v === null ? null : { id: selected.id, patch: { tex: parseInt(v) } })
                }
              />
              {selected.tex !== 6 && (
                <Slider
                  label={selected.tex === 3 || selected.tex === 4 ? 'SCREEN PITCH' : 'GRAIN SIZE'}
                  value={selected.scale}
                  min={1.5}
                  max={20}
                  step={0.1}
                  fmt={(v) => v.toFixed(1)}
                  onChange={(v) => setLayer(selected.id, { scale: v })}
                />
              )}
              {(selected.tex === 3 || selected.tex === 4) && (
                <Slider
                  label="SCREEN ANGLE"
                  value={selected.angle}
                  min={0}
                  max={90}
                  step={1}
                  fmt={(v) => `${v.toFixed(0)}°`}
                  onChange={(v) => setLayer(selected.id, { angle: v })}
                />
              )}

              <button className="btn btn-block btn-danger" onClick={() => removeLayer(selected.id)}>
                ✕ EJECT DRUM
              </button>
            </Section>
          ) : (
            <Section num="04" title="DRUM SETTINGS">
              <p className="empty-note">NO DRUM LOADED — ADD ONE ON THE LEFT.</p>
            </Section>
          )}

          <Section num="05" title="PAPER STOCK" accent="var(--riso-teal)" defaultOpen={false}>
            <div className="paper-grid">
              {PAPERS.filter((p) => p.id !== 'custom').map((p) => (
                <button
                  key={p.id}
                  className={`paper-chip ${state.paperId === p.id ? 'is-active' : ''}`}
                  onClick={() => set({ paperId: p.id })}
                >
                  <span className="paper-chip-color" style={{ background: p.hex }} />
                  {p.name}
                </button>
              ))}
              <label className={`paper-chip paper-custom ${state.paperId === 'custom' ? 'is-active' : ''}`}>
                <input
                  type="color"
                  value={state.paperColor}
                  onChange={(e) => set({ paperId: 'custom', paperColor: e.target.value })}
                />
                <span className="paper-chip-color" style={{ background: state.paperColor }} />
                CUSTOM
              </label>
            </div>
            <Slider
              label="PAPER TOOTH"
              value={state.paperTex}
              min={0}
              max={1}
              fmt={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => set({ paperTex: v })}
            />
          </Section>

          <Section num="06" title="PRESS CONDITION" accent="var(--riso-orange)" defaultOpen={false}>
            <Slider
              label="INK SPREAD"
              value={state.bleed}
              min={0}
              max={1}
              fmt={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => set({ bleed: v })}
            />
            <Slider
              label="ROLLER WOBBLE"
              value={state.roller}
              min={0}
              max={1}
              fmt={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => set({ roller: v })}
            />
            <Slider
              label="SCUFF + GRAIN"
              value={state.grain}
              min={0}
              max={1}
              fmt={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => set({ grain: v })}
            />
          </Section>

          <Section num="07" title="ORIGINAL ADJUST" accent="var(--riso-purple)" defaultOpen={false}>
            <Slider
              label="BRIGHTNESS"
              value={state.bright}
              min={-0.5}
              max={0.5}
              fmt={(v) => `${v > 0 ? '+' : ''}${Math.round(v * 200)}`}
              onChange={(v) => set({ bright: v })}
            />
            <Slider label="CONTRAST" value={state.contrast} min={0.4} max={2} onChange={(v) => set({ contrast: v })} />
            <Slider label="SATURATION" value={state.sat} min={0} max={2} onChange={(v) => set({ sat: v })} />
          </Section>

          <Section num="08" title="PRINT + SHIP" accent="var(--riso-green)" defaultOpen={false}>
            <div className="export-row">
              <button className="btn btn-block btn-pink" disabled={!!busy} onClick={() => exportPng(1)}>
                {busy ?? 'PNG · FULL SIZE'}
              </button>
              <button className="btn btn-block btn-outline" disabled={!!busy} onClick={() => exportPng(2)}>
                PNG · 2× POSTER
              </button>
            </div>

            <div className="sep-block">
              <div className="sep-head">
                <span>SEPARATIONS</span>
                <span className="sep-count">
                  {inkCount} PLATE{inkCount === 1 ? '' : 'S'}
                </span>
              </div>
              <button
                className="btn btn-block btn-outline"
                disabled={!!busy || inkCount === 0}
                onClick={() => exportSeparations('master')}
              >
                ZIP · PRESS MASTERS
              </button>
              <p className="sep-note">
                GRAYSCALE, UNSCREENED — BURN STENCILS FROM THESE.
              </p>
              <button
                className="btn btn-block btn-outline"
                disabled={!!busy || inkCount === 0}
                onClick={() => exportSeparations('proof')}
              >
                ZIP · PROOF PASSES
              </button>
              <p className="sep-note">EACH DRUM IN INK ON STOCK, SCREEN AND ALL.</p>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={state.marks}
                  onChange={(e) => set({ marks: e.target.checked })}
                />
                <span className="toggle-box">{state.marks ? '✕' : ''}</span>
                CROP + REGISTRATION MARKS
              </label>
            </div>

            <p className="export-note">SCREENS RE-RENDER AT EXPORT SIZE — DOTS STAY SHARP.</p>
          </Section>
        </aside>
      </div>
    </div>
  )
}
