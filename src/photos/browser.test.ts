import { describe, expect, it } from 'vitest'
import { chronologicalPhotos, inPhotoEvent, matchesPhotoFilters, nearestDatedPhoto, timelinePosition, type PhotoFilters } from './browser'
import type { Favorite } from './favorites'

const photos: Favorite[] = [
  { id: 'later', taken_at: '2021-06-02T12:00:00', people: ['Alex', 'Sam'], event: 'trip', sub_event: 'trip/museum', tags: ['art'], top: true },
  { id: 'earlier', taken_at: '2020-06-01T12:00:00', people: ['Alex'], event: 'trip' },
  { id: 'undated', taken_at: null, people: [], event: null },
]
const all: PhotoFilters = { people: [], exact: false, topOnly: false, event: null, tag: null }

describe('photo browser filters', () => {
  it('combines people, exact people, top picks, nested events, and tags', () => {
    expect(photos.filter((p) => matchesPhotoFilters(p, { ...all, people: ['Alex'] })).map((p) => p.id)).toEqual(['later', 'earlier'])
    expect(photos.filter((p) => matchesPhotoFilters(p, { ...all, people: ['Alex'], exact: true })).map((p) => p.id)).toEqual(['earlier'])
    expect(photos.filter((p) => matchesPhotoFilters(p, { ...all, people: ['Alex', 'Sam'], topOnly: true, event: 'trip', tag: 'art' })).map((p) => p.id)).toEqual(['later'])
    expect(photos.filter((p) => matchesPhotoFilters(p, { ...all, people: ['Sam'], event: 'trip/museum', tag: 'missing' }))).toEqual([])
    expect(inPhotoEvent(photos[0], 'trip/museum')).toBe(true)
    expect(inPhotoEvent(photos[1], 'trip/museum')).toBe(false)
    expect(matchesPhotoFilters(photos[2], { ...all, exact: true })).toBe(true)
  })

  it('sorts without losing undated photos and finds the closest dated photo', () => {
    expect(chronologicalPhotos(photos).map((p) => p.id)).toEqual(['undated', 'earlier', 'later'])
    expect(nearestDatedPhoto(photos, Date.parse('2021-06-01T00:00:00'))?.id).toBe('later')
    expect(nearestDatedPhoto([photos[2]], Date.now())).toBeUndefined()
    expect(timelinePosition(200, 0, 100)).toBe(1000)
    expect(timelinePosition(3, 3, 3)).toBe(0)
  })
})
