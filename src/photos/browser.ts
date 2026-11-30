import type { Favorite } from './favorites'

export interface PhotoFilters {
  people: string[]
  exact: boolean
  topOnly: boolean
  event: string | null
  tag: string | null
}

export function inPhotoEvent(photo: Favorite, slug: string): boolean {
  return slug.includes('/') ? photo.sub_event === slug : photo.event === slug
}

export function matchesPhotoFilters(photo: Favorite, filters: PhotoFilters): boolean {
  return filters.people.every((name) => photo.people.includes(name))
    && (!filters.exact || photo.people.length === filters.people.length)
    && (!filters.topOnly || !!photo.top)
    && (!filters.event || inPhotoEvent(photo, filters.event))
    && (!filters.tag || !!photo.tags?.includes(filters.tag))
}

/** Undated photos come first, so the default last photo is the most recent dated one. */
export function chronologicalPhotos(photos: Favorite[]): Favorite[] {
  return [...photos].sort((a, b) => (a.taken_at ?? '').localeCompare(b.taken_at ?? '') || a.id.localeCompare(b.id))
}

/** A position on the dated portion of the timeline, expressed from 0 to 1000. */
export function timelinePosition(time: number, min: number, max: number): number {
  return max === min ? 0 : Math.max(0, Math.min(1000, Math.round((time - min) * 1000 / (max - min))))
}

export function nearestDatedPhoto(photos: Favorite[], time: number): Favorite | undefined {
  let closest: Favorite | undefined
  let distance = Infinity
  for (const photo of photos) {
    const date = photo.taken_at ? Date.parse(photo.taken_at) : NaN
    const gap = Math.abs(date - time)
    if (gap < distance) {
      closest = photo
      distance = gap
    }
  }
  return closest
}
