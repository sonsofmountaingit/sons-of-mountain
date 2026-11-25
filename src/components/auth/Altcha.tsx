'use client'

import { useEffect, useRef } from 'react'

interface AltchaEventDetail {
  payload?: string
  state: 'unverified' | 'verifying' | 'verified' | 'error' | 'expired' | 'code'
}

export function Altcha({ onToken }: { onToken: (token: string) => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const onTokenRef = useRef(onToken)
  onTokenRef.current = onToken

  useEffect(() => {
    let cancelled = false
    let widget: HTMLElement | null = null

    function handleStateChange(event: Event) {
      const detail = (event as CustomEvent<AltchaEventDetail>).detail
      onTokenRef.current(detail.state === 'verified' && detail.payload ? detail.payload : '')
    }

    // Altcha events do not bubble, so the listener must sit on the widget itself.
    import('altcha').then(() => {
      if (cancelled) return
      widget = containerRef.current?.querySelector('altcha-widget') ?? null
      widget?.addEventListener('statechange', handleStateChange)
    })

    return () => {
      cancelled = true
      widget?.removeEventListener('statechange', handleStateChange)
    }
  }, [])

  return (
    <div ref={containerRef} className="altcha-container">
      {/* @ts-expect-error -- custom element registered by the 'altcha' package */}
      <altcha-widget challenge="/api/auth/captcha-challenge" auto="onload" configuration='{"hideLogo":true}' />
    </div>
  )
}
