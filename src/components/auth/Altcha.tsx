'use client'

import { useEffect, useRef } from 'react'

interface AltchaEventDetail {
  payload?: string
  state: 'unverified' | 'verifying' | 'verified' | 'error'
}

interface AltchaWidget extends HTMLElement {
  payload?: string | null
}

export function Altcha({ onToken }: { onToken: (token: string) => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const widgetRef = useRef<AltchaWidget | null>(null)

  useEffect(() => {
    let mounted = true
    import('altcha').then(() => {
      if (!mounted) return
    })

    const container = containerRef.current
    if (!container) return

    // Get the widget element
    const widget = container.querySelector('altcha-widget') as AltchaWidget | null
    widgetRef.current = widget

    function handleStateChange(event: Event) {
      const customEvent = event as CustomEvent<AltchaEventDetail>
      const detail = customEvent.detail

      console.log('[Altcha] Event received:', { state: detail?.state, eventPayload: !!detail?.payload })

      // Try multiple methods to get the payload
      let payload = detail?.payload || ''

      // Try widget.payload property
      if (!payload && widgetRef.current) {
        const widget = widgetRef.current as any
        payload = widget.payload || payload
      }

      // Try to call getPayload method if available
      if (!payload && widgetRef.current) {
        const widget = widgetRef.current as any
        if (typeof widget.getPayload === 'function') {
          try {
            payload = widget.getPayload() || payload
          } catch (e) {
            console.warn('[Altcha] Error calling getPayload:', e)
          }
        }
      }

      // Try to access response property (some CAPTCHA widgets store it there)
      if (!payload && widgetRef.current) {
        const widget = widgetRef.current as any
        if (widget.response) {
          payload = widget.response.payload || widget.response || payload
        }
      }

      console.log('[Altcha] Payload resolved:', {
        state: detail?.state,
        payloadLength: payload.length,
        hasPayload: !!payload,
      })

      if (detail?.state === 'verified' && payload) {
        onToken(payload)
      } else if (detail?.state !== 'verified') {
        onToken('')
      }
    }

    container.addEventListener('statechange', handleStateChange)
    return () => {
      mounted = false
      container.removeEventListener('statechange', handleStateChange)
    }
  }, [onToken])

  return (
    <div ref={containerRef} className="altcha-container">
      {/* @ts-expect-error -- custom element registered by the 'altcha' package */}
      <altcha-widget challenge="/api/auth/captcha-challenge" auto="onload" configuration='{"hideLogo":true}' />
    </div>
  )
}
