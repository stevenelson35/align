import { describe, expect, it } from 'vitest'
import { LEARNING_PATHS } from './paths'

describe('learning paths', () => {
  it('have unique ids and fully written steps', () => {
    expect(new Set(LEARNING_PATHS.map((p) => p.id)).size).toBe(LEARNING_PATHS.length)
    for (const p of LEARNING_PATHS) {
      expect(new Set(p.steps.map((s) => s.id)).size).toBe(p.steps.length)
      for (const s of p.steps) expect(s.how && s.check && s.title).toBeTruthy()
    }
  })
})
