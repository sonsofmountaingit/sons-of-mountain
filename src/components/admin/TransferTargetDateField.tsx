'use client'

import { useEffect, useMemo, useState } from 'react'
import type { OptionObject } from 'payload'
import { SelectInput, useField, useFormFields } from '@payloadcms/ui'

/**
 * Admin "order item transfer": start-date dropdown for the transfer target.
 * Watches the `transferItemTo` sidebar field, fetches the selected
 * trip/program/destination from the admin REST API, and lists ALL its bookable
 * dates — the main `startDate` plus every `departureDates` row — each labelled
 * with a human-readable date and the remaining spots. Rows with their own
 * `spotsRemaining` show the row's counter; rows sharing the doc-level
 * allocation show the doc-level `spotsAvailable` — the same numbers checkout
 * and transferOrderItem enforce (spotsForDate semantics). The fetch uses
 * draft=true so the listed counts match exactly what the transfer validates
 * against (the local API reads the draft-aware document). Empty value = the
 * engine picks the date automatically. Validation of the chosen date happens
 * server-side in transferOrderItem; the value is stored as the ISO date
 * string (text field).
 */

type TransferTarget = { relationTo?: unknown; value?: unknown } | string | number | null | undefined

type TargetDoc = {
  startDate?: string | null
  spotsAvailable?: number | null
  departureDates?: { startDate?: string | null; spotsRemaining?: number | null }[] | null
} | null

const COLLECTIONS = new Set(['trips', 'programs', 'destinations'])

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`
}

function spotsLabel(spots: number): string {
  return spots === 1 ? '1 свободно място' : `${spots} свободни места`
}

export function TransferTargetDateField({ path }: { path: string }) {
  const { value, setValue } = useField<string | null>({ path })
  const target = useFormFields(([fields]) => fields?.transferItemTo?.value as TransferTarget)

  const targetKey = useMemo(() => {
    if (!target || typeof target !== 'object' || !('relationTo' in target)) return null
    const collection = String(target.relationTo)
    const id = target.value == null ? null : String((target.value as { id?: unknown })?.id ?? target.value)
    if (!id || !COLLECTIONS.has(collection)) return null
    return { collection, id }
  }, [target])

  const [doc, setDoc] = useState<TargetDoc>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    setDoc(null)
    setFailed(false)
    if (!targetKey) return
    fetch(`/api/${targetKey.collection}/${encodeURIComponent(targetKey.id)}?depth=0&draft=true`, { credentials: 'same-origin' })
      .then((response) => {
        if (cancelled) return null
        if (!response.ok) setFailed(true)
        return response.ok ? response.json() : null
      })
      .then((data) => {
        if (!cancelled) setDoc(data)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [targetKey])

  const options: OptionObject[] = useMemo(() => {
    const list: OptionObject[] = []
    const seen = new Set<string>()
    const push = (date: string, spots: number | null | undefined) => {
      const iso = new Date(date).toISOString()
      if (seen.has(iso)) return
      seen.add(iso)
      list.push({ label: spots == null ? formatDate(iso) : `${formatDate(iso)} — ${spotsLabel(spots)}`, value: iso })
    }
    if (doc) {
      if (doc.startDate) push(doc.startDate, doc.spotsAvailable)
      for (const row of [...(doc.departureDates ?? [])]
        .filter((r) => !!r?.startDate)
        .sort((a, b) => new Date(a.startDate as string).getTime() - new Date(b.startDate as string).getTime())) {
        // Rows with their own counter show it; rows sharing the doc-level
        // allocation show the doc-level remaining spots (spotsForDate
        // semantics — the same count checkout enforces for that date).
        if (row?.startDate) push(row.startDate, row.spotsRemaining ?? doc.spotsAvailable)
      }
    }
    // Keep the stored value selectable even when the doc could not be loaded.
    if (value && !seen.has(value)) list.push({ label: formatDate(value), value })
    return list
  }, [doc, value])

  if (!targetKey) return null

  return (
    <SelectInput
      name={path}
      path={path}
      label="Transfer date"
      description="Bookable dates on the selected offering — leave empty to let the transfer pick the date automatically"
      options={options}
      placeholder={failed ? 'Dates could not be loaded — save will still pick a date automatically' : 'Зареждане на дати…'}
      value={value ?? undefined}
      onChange={(option) => setValue(option ? String((option as { value: unknown }).value) : null)}
      isClearable
    />
  )
}
