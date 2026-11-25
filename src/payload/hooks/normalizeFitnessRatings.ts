import type { CollectionBeforeChangeHook } from 'payload'

const DEFAULT_LABELS = ['Трудност', 'Комфорт', 'Природа', 'Култура']

type Rating = { label?: unknown; value?: unknown }

/** Keeps legacy object-shaped ratings and partially populated admin rows compatible with the required array schema. */
export const normalizeFitnessRatings: CollectionBeforeChangeHook = ({ data }) => {
  const ratings = data.fitnessRatings as unknown
  if (!ratings) return data

  if (!Array.isArray(ratings) && typeof ratings === 'object') {
    data.fitnessRatings = Object.entries(ratings as Record<string, unknown>).map(([label, value]) => ({ label, value }))
    return data
  }

  if (Array.isArray(ratings)) {
    data.fitnessRatings = ratings.map((rating: Rating, index) => ({
      ...rating,
      label: typeof rating?.label === 'string' && rating.label.trim() ? rating.label.trim() : DEFAULT_LABELS[index] ?? `Рейтинг ${index + 1}`,
    }))
  }

  return data
}
