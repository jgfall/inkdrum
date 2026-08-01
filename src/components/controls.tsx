import { useId, useState, type ReactNode } from 'react'

export function Section({
  num,
  title,
  children,
  accent,
  defaultOpen = true,
}: {
  num?: string
  title: string
  children: ReactNode
  accent?: string
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const bodyId = useId()

  return (
    <section className={`panel-section ${open ? 'is-open' : 'is-collapsed'}`}>
      <button
        type="button"
        className="section-head"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((value) => !value)}
      >
        {num && (
          <span className="section-num" style={accent ? { background: accent } : undefined}>
            {num}
          </span>
        )}
        <span className="section-title">{title}</span>
        <span className="section-chevron" aria-hidden="true">
          ▾
        </span>
      </button>
      <div id={bodyId} className="section-body" hidden={!open}>
        {children}
      </div>
    </section>
  )
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
  fmt,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  fmt?: (v: number) => string
  onChange: (v: number) => void
}) {
  const id = useId()
  return (
    <div className="ctl slider-ctl">
      <label htmlFor={id}>
        <span>{label}</span>
        <output>{fmt ? fmt(value) : value.toFixed(2)}</output>
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        onDoubleClick={() => onChange(Math.min(max, Math.max(min, (min + max) / 2)))}
      />
    </div>
  )
}

export function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: number | string
  options: { value: number | string; label: string }[]
  onChange: (v: string) => void
}) {
  const id = useId()
  return (
    <div className="ctl select-ctl">
      <label htmlFor={id}>{label}</label>
      <div className="select-wrap">
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <span className="select-arrow">▾</span>
      </div>
    </div>
  )
}
