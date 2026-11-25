'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Modal, useModal, useField, useFormFields } from '@payloadcms/ui'

type Position = { desktop?: { x?: number; y?: number }; mobile?: { x?: number; y?: number } }
type ImageValue = { url?: string; thumbnailURL?: string; alt?: string; filename?: string } | string | number | null

const DEFAULT_POSITION: Required<Position> = {
  desktop: { x: 50, y: 50 },
  mobile: { x: 50, y: 50 },
}

function clamp(value: number) { return Math.max(0, Math.min(100, Math.round(value))) }
function normalize(value: unknown): Required<Position> {
  const input = (value && typeof value === 'object' ? value : {}) as Position
  return {
    desktop: { x: clamp(input.desktop?.x ?? 50), y: clamp(input.desktop?.y ?? 50) },
    mobile: { x: clamp(input.mobile?.x ?? 50), y: clamp(input.mobile?.y ?? 50) },
  }
}

export function HeroImagePositionField({ path }: { path: string }) {
  const { value, setValue } = useField<Position>({ path })
  const imagePath = path.endsWith('.position') ? path.slice(0, -'.position'.length) + '.image' : path.replace(/Position$/, '')
  const image = useFormFields(([fields]) => fields?.[imagePath]?.value as ImageValue)
  const modal = useModal()
  const [mode, setMode] = useState<'desktop' | 'mobile'>('desktop')
  const [draft, setDraft] = useState(() => normalize(value))
  const [resolvedImageUrl, setResolvedImageUrl] = useState<string>()
  const slug = useMemo(() => `hero-image-position-${path.replace(/[^a-zA-Z0-9]/g, '-')}`, [path])
  const editorRef = useRef<HTMLDivElement>(null)
  const previousImageKey = useRef<string | undefined>(undefined)
  const hasMounted = useRef(false)

  const rawImageUrl = typeof image === 'object' && image ? image.url ?? image.thumbnailURL : typeof image === 'string' ? `/api/media/file/${image}` : undefined
  const imageKey = typeof image === 'object' && image ? image.url ?? image.thumbnailURL ?? image.filename : image == null ? undefined : String(image)
  const imageUrl = resolvedImageUrl ?? rawImageUrl

  useEffect(() => {
    let cancelled = false
    if (typeof image !== 'number') {
      setResolvedImageUrl(undefined)
      return () => { cancelled = true }
    }
    fetch(`/api/media/${image}?depth=0`)
      .then((response) => response.ok ? response.json() : null)
      .then((media) => {
        if (!cancelled) setResolvedImageUrl(media?.url ?? media?.thumbnailURL)
      })
      .catch(() => { if (!cancelled) setResolvedImageUrl(undefined) })
    return () => { cancelled = true }
  }, [image])
  const open = useCallback(() => {
    setDraft(normalize(value))
    modal.openModal(slug)
  }, [modal, slug, value])

  useEffect(() => {
    // Open automatically after Payload finishes selecting/uploading an image.
    // Do not interrupt the editor on the initial render of an existing document.
    if (hasMounted.current && imageKey && previousImageKey.current !== imageKey) open()
    previousImageKey.current = imageKey
    hasMounted.current = true
  }, [imageKey, open])

  const updatePosition = useCallback((clientX: number, clientY: number) => {
    const rect = editorRef.current?.getBoundingClientRect()
    if (!rect) return
    const next = {
      ...draft,
      [mode]: {
        x: clamp(((clientX - rect.left) / rect.width) * 100),
        y: clamp(((clientY - rect.top) / rect.height) * 100),
      },
    }
    setDraft(next)
    setValue(next)
  }, [draft, mode, setValue])

  return (
    <>
      <div className="field-type" style={{ margin: '0 0 1.5rem' }}>
        <button type="button" onClick={open} disabled={!imageUrl} style={{ padding: '9px 14px', borderRadius: 4, border: '1px solid var(--theme-elevation-200)', background: 'var(--theme-elevation-100)', color: 'var(--theme-text)', cursor: imageUrl ? 'pointer' : 'not-allowed', fontWeight: 600 }}>
          {imageUrl ? 'Position hero image' : 'Upload an image to position it'}
        </button>
        {imageUrl && <span style={{ marginLeft: 10, fontSize: 12, opacity: 0.65 }}>Desktop: {draft.desktop.x}% / {draft.desktop.y}% · Mobile: {draft.mobile.x}% / {draft.mobile.y}%</span>}
      </div>

      <style>{`
        .hero-image-position-modal {
          position: fixed;
          inset: 24px;
          z-index: 1000;
          box-sizing: border-box;
          width: auto;
          max-width: none;
          max-height: calc(100dvh - 48px);
          margin: 0;
          padding: 0;
          overflow: auto;
          border: 1px solid var(--theme-elevation-250);
          border-radius: 10px;
          background: var(--theme-bg);
          color: var(--theme-text);
          box-shadow: 0 24px 80px rgb(0 0 0 / 55%), 0 0 0 100vmax rgb(0 0 0 / 65%);
        }
        .hero-image-position-modal > div { min-height: 100%; box-sizing: border-box; }
        @media (max-width: 640px) {
          .hero-image-position-modal { inset: 8px; max-height: calc(100dvh - 16px); border-radius: 8px; }
        }
      `}</style>
      <Modal slug={slug} htmlElement="div" className="hero-image-position-modal">
        <div style={{ padding: 24, maxWidth: 900, margin: '0 auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, marginBottom: 18 }}>
            <div>
              <h2 style={{ margin: 0 }}>Position hero image</h2>
              <p style={{ margin: '6px 0 0', opacity: 0.65, fontSize: 13 }}>Drag or tap the image to choose the crop focus.</p>
            </div>
            <button type="button" onClick={() => modal.closeModal(slug)} style={{ padding: '9px 16px', borderRadius: 4, border: 0, background: '#e85b2a', color: '#fff', fontWeight: 700 }}>Save</button>
          </div>

          <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
            {(['desktop', 'mobile'] as const).map((nextMode) => (
              <button key={nextMode} type="button" onClick={() => setMode(nextMode)} style={{ padding: '8px 14px', borderRadius: 4, border: '1px solid var(--theme-elevation-200)', background: mode === nextMode ? 'var(--theme-elevation-200)' : 'transparent', color: 'inherit', fontWeight: mode === nextMode ? 700 : 400 }}>
                {nextMode === 'desktop' ? 'Desktop preview' : 'Mobile preview'}
              </button>
            ))}
            <button type="button" onClick={() => { const reset = { ...DEFAULT_POSITION }; setDraft(reset); setValue(reset) }} style={{ marginLeft: 'auto', padding: '8px 14px', borderRadius: 4, border: '1px solid var(--theme-elevation-200)', background: 'transparent', color: 'inherit' }}>Reset</button>
          </div>

          <div ref={editorRef} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); updatePosition(event.clientX, event.clientY) }} onPointerMove={(event) => { if (event.buttons) updatePosition(event.clientX, event.clientY) }} style={{ position: 'relative', width: '100%', maxWidth: mode === 'desktop' ? 760 : 390, aspectRatio: mode === 'desktop' ? '16 / 9' : '9 / 16', margin: '0 auto', overflow: 'hidden', background: '#111', borderRadius: 6, cursor: 'crosshair', touchAction: 'none' }}>
            {imageUrl && <img src={imageUrl} alt="Hero preview" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${draft[mode].x}% ${draft[mode].y}%`, userSelect: 'none', pointerEvents: 'none' }} />}
            <div style={{ position: 'absolute', left: `${draft[mode].x}%`, top: `${draft[mode].y}%`, width: 22, height: 22, transform: 'translate(-50%, -50%)', borderRadius: '50%', border: '2px solid #fff', background: '#e85b2a', boxShadow: '0 0 0 2px #0008', pointerEvents: 'none' }} />
          </div>
          <p style={{ textAlign: 'center', fontSize: 12, opacity: 0.65, margin: '12px 0 0' }}>{mode === 'desktop' ? `${draft.desktop.x}% horizontal · ${draft.desktop.y}% vertical` : `${draft.mobile.x}% horizontal · ${draft.mobile.y}% vertical`}</p>
        </div>
      </Modal>
    </>
  )
}
