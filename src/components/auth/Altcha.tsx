'use client'

import { useEffect, useRef } from 'react'

interface AltchaEventDetail {
  payload?: string
  state: 'unverified' | 'verifying' | 'verified' | 'error'
}

interface AltchaWidget extends HTMLElement {
  getPayload?: () => string | undefined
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

    const widget = container.querySelector('altcha-widget') as AltchaWidget | null
    widgetRef.current = widget

    function handleStateChange(event: Event) {
      const customEvent = event as CustomEvent<AltchaEventDetail>
      const detail = customEvent.detail

      let payload = detail?.payload || ''

      // If state is verified but no payload in event, try to get from widget directly
      if (!payload && detail?.state === 'verified' && widgetRef.current) {
        const widget = widgetRef.current as any
        try {
          payload = widget.getPayload?.() || payload
        } catch (e) {
          console.warn('[Altcha] Error getting payload from widget:', e)
        }
      }

      console.log('[Altcha] State change:', {
        state: detail?.state,
        payloadLength: payload.length,
        payload: payload ? `${payload.substring(0, 30)}...` : '(empty)',
        verified: detail?.state === 'verified',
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
