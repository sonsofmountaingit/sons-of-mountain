'use client'
import React, { useEffect, useMemo, useState } from 'react'
import { Gutter, Pill, Button } from '@payloadcms/ui'
import './TravelStatsView.css'
import type { DepartureBucket, Occupant, StatRow } from '@/lib/travel-stats'
import { planReconciliation } from '@/lib/travel-stats'

const KIND_LABEL: Record<StatRow['kind'], string> = {
  trip: 'Пътуване',
  destination: 'Дестинация',
  program: 'Индивидуална програма',
}
const KIND_COLLECTION: Record<StatRow['kind'], string> = {
  trip: 'trips',
  destination: 'destinations',
  program: 'programs',
}
const baseClass = 'travel-stats'

const dayLabel = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleDateString('bg-BG', { day: 'numeric', month: 'short', year: 'numeric' }) : 'без дата'

const rangeLabel = (bucket: DepartureBucket): string => {
  if (!bucket.startDate) return 'Без избрана дата'
  const end = bucket.endDate && bucket.endDate !== bucket.startDate ? ` – ${dayLabel(bucket.endDate)}` : ''
  return `${dayLabel(bucket.startDate)}${end}`
}

export function TravelStatsView() {
  const [rows, setRows] = useState<StatRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [filter, setFilter] = useState<StatRow['kind'] | 'all'>('all')
  const [busyKey, setBusyKey] = useState<string | null>(null)
  useEffect(() => {
    fetch('/api/travel-stats')
      .then((r) => r.json())
      .then((data) => {
        if (data.error) { setError(data.error); return }
        setRows(data.rows ?? [])
      })
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false))
  }, [])
  const filtered = useMemo(
    () => (filter === 'all' ? rows : rows.filter((r) => r.kind === filter)),
    [rows, filter],
  )

  const totals = useMemo(() => {
    const sum = (pick: (r: StatRow) => number | null) => {
      const values = filtered.map(pick).filter((v): v is number => v != null)
      return values.length ? values.reduce((a, b) => a + b, 0) : null
    }
    return {
      capacity: sum((r) => r.capacity),
      remaining: sum((r) => r.remaining),
      taken: filtered.reduce((a, r) => a + r.taken, 0),
      undated: filtered.reduce(
        (a, r) => a + (r.dates.find((d) => d.key === 'undated')?.taken ?? 0),
        0,
      ),
    }
  }, [filtered])

  const reconcile = async (row: StatRow) => {
    const key = `${row.kind}:${row.id}`
    setBusyKey(key)
    try {
      const res = await fetch('/api/travel-stats/reconcile', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: row.kind, id: row.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
      if (data.row) setRows((prev) => prev.map((r) => (`${r.kind}:${r.id}` === key ? data.row : r)))
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
    } finally {
      setBusyKey(null)
    }
  }

  const renderOccupants = (bucket: DepartureBucket) => (
    <div className={`${baseClass}__occupants`}>
      <div className={`${baseClass}__occupants-row ${baseClass}__occupants-row--head`}>
        <div>Име</div>
        <div>Имейл</div>
        <div>Телефон</div>
        <div>Хора</div>
        <div>Статус</div>
        <div>Източник</div>
      </div>
      {bucket.occupants.map((o: Occupant, i: number) => (
        <div key={`${o.source}-${o.recordId}-${i}`} className={`${baseClass}__occupants-row`}>
          <div>
            <a href={`/admin/collections/${o.source === 'registration' ? 'registrations' : 'orders'}/${o.recordId}`}>
              {o.name}
            </a>
          </div>
          <div>{o.email ?? '—'}</div>
          <div>{o.phone ?? '—'}</div>
          <div>{o.participantCount}</div>
          <div><Pill pillStyle="light" size="small">{o.status}</Pill></div>
          <div>{o.source === 'registration' ? 'Регистрация' : 'Поръчка'}</div>
        </div>
      ))}
    </div>
  )

  return (
    <div className={baseClass}>
      <Gutter className={`${baseClass}__wrap`}>
        <div className={`${baseClass}__header`}>
          <h1>Статистика на пътуванията</h1>
        </div>

        <div className={`${baseClass}__filters`}>
          {(['all', 'trip', 'destination', 'program'] as const).map((k) => (
            <Pill
              key={k}
              pillStyle={filter === k ? 'dark' : 'light'}
              onClick={() => setFilter(k)}
              className={`${baseClass}__filter-pill`}
            >
              {k === 'all' ? 'Всички' : KIND_LABEL[k]}
            </Pill>
          ))}
        </div>

        {loading && <div className={`${baseClass}__state`}>Зареждане...</div>}
        {error && <div className={`${baseClass}__state ${baseClass}__state--error`}>Грешка: {error}</div>}

        {!loading && !error && (
          <div className={`${baseClass}__grid`}>
            <div className={`${baseClass}__row ${baseClass}__row--head`}>
              <div>Тип</div>
              <div>Име / дата на тръгване</div>
              <div>Общо места</div>
              <div>Свободни</div>
              <div>Заети</div>
            </div>

            {filtered.map((row) => {
              const rowKey = `${row.kind}:${row.id}`
              const dates = row.dates.filter((b) => b.taken > 0 || b.key !== 'undated')
              const plan = planReconciliation(row)
              const needsReconcile = plan.docSpotsAvailable !== null || plan.docEarlyBirdSpotsRemaining !== null || plan.rows.length > 0
              const blocked = !needsReconcile && plan.withheld.length > 0
              return (
                <div key={rowKey} className={`${baseClass}__group`}>
                  <div className={`${baseClass}__row`}>
                    <div className={`${baseClass}__kind`}>{KIND_LABEL[row.kind]}</div>
                    <div>
                      <a href={`/admin/collections/${KIND_COLLECTION[row.kind]}/${row.id}`}>
                        {row.title || `#${row.id}`}
                      </a>
                      {needsReconcile && (
                        <Button
                          buttonStyle="secondary"
                          size="small"
                          disabled={busyKey === rowKey}
                          onClick={() => reconcile(row)}
                          className={`${baseClass}__reconcile`}
                        >
                          {busyKey === rowKey ? 'Синхронизиране...' : 'Синхронизирай'}
                        </Button>
                      )}
                      {blocked && (
                        <span
                          className={`${baseClass}__tag`}
                          title="Разминаването идва от записи без избрана дата — вдигането на местата може да освободи вече продадени"
                        >
                          не може (записи без дата)
                        </span>
                      )}
                    </div>
                    <div>{row.capacity ?? '—'}</div>
                    <div>{row.remaining ?? '—'}</div>
                    <div>
                      <Button
                        buttonStyle="none"
                        size="small"
                        disabled={row.taken === 0}
                        onClick={() => setOpenKey(openKey === rowKey ? null : rowKey)}
                        className={`${baseClass}__taken-btn`}
                      >
                        {row.taken}
                      </Button>
                    </div>
                  </div>

                  {dates.map((bucket, index) => {
                    const bucketKey = `${rowKey}:${bucket.key}`
                    const isOpen = openKey === bucketKey
                    // shared counter: the free seats are already reported by the main date
                    const sharedNote = bucket.shared ? 'общ лимит с основната дата' : null
                    // counters and records can legitimately diverge (manual admin
                    // bookings, historical items without a date); show by how much
                    const delta =
                      !bucket.shared && bucket.capacity != null && bucket.remaining != null
                        ? bucket.capacity - bucket.taken - bucket.remaining
                        : 0
                    return (
                      <div key={bucketKey} className={`${baseClass}__departure`}>
                        <div className={`${baseClass}__row ${baseClass}__row--date`}>
                          <div className={`${baseClass}__kind`}>
                            {index === 0 ? '' : ''}
                            <span className={`${baseClass}__date-marker`}>{bucket.startDate ? '↳' : '!'}</span>
                          </div>
                          <div>
                            {rangeLabel(bucket)}
                            {sharedNote && <span className={`${baseClass}__tag`}>{sharedNote}</span>}
                            {delta !== 0 && (
                              <span
                                className={`${baseClass}__tag ${baseClass}__tag--warn`}
                                title="Разлика между изчислените и записаните свободни места"
                              >
                                {`≠ ${delta > 0 ? '+' : ''}${delta}`}
                              </span>
                            )}
                          </div>
                          <div>{bucket.capacity ?? '—'}</div>
                          <div>{bucket.shared ? '—' : bucket.remaining ?? '—'}</div>
                          <div>
                            <Button
                              buttonStyle="none"
                              size="small"
                              disabled={bucket.taken === 0}
                              onClick={() => setOpenKey(isOpen ? null : bucketKey)}
                              className={`${baseClass}__taken-btn`}
                            >
                              {bucket.taken}
                            </Button>
                          </div>
                        </div>
                        {isOpen && bucket.occupants.length > 0 && renderOccupants(bucket)}
                      </div>
                    )
                  })}
                </div>
              )
            })}

            {filtered.length === 0 && <div className={`${baseClass}__state`}>Няма записи.</div>}

            <div className={`${baseClass}__row ${baseClass}__row--total`}>
              <div className={`${baseClass}__kind`}>Общо</div>
              <div>
                {filter === 'all' ? 'всички' : KIND_LABEL[filter]} — {filtered.length} записа
                {totals.undated > 0 ? `, ${totals.undated} без дата` : ''}
              </div>
              <div>{totals.capacity ?? '—'}</div>
              <div>{totals.remaining ?? '—'}</div>
              <div>{totals.taken}</div>
            </div>
          </div>
        )}
      </Gutter>
    </div>
  )
}
