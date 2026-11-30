import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

function setup() {
  const properties = new Map<string, string>()
  const writes: Array<Array<{ update: { name: string; fields: Record<string, string> }; updateMask?: unknown }>> = []
  let active = true
  let emailFails = false
  const context = createContext({
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (key: string) => properties.get(key),
      setProperty: (key: string, value: string) => properties.set(key, value),
      getProperties: () => ({}),
    }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => undefined }) },
    Utilities: { getUuid: () => '12345678-1234-1234-1234-123456789012' },
    MailApp: { sendEmail: () => { if (emailFails) throw new Error('mail failed') } },
    console: { error: () => undefined },
  })
  runInContext(readFileSync('scripts/apps-script/calendar-sync.gs', 'utf8'), context)
  context.config_ = () => ({ ALIGN_URL: 'https://align.example' })
  context.signIn_ = () => ({})
  context.toFields_ = (value: object) => value
  context.firestoreApi_ = () => ({
    get: () => active ? { fields: { active: true, email: 'owner@example.com' } } : null,
    docName: (path: string) => path,
    commit: (write: typeof writes[number]) => writes.push(write),
  })
  return {
    submit: (body: object) => context.foundReport_(body) as { ok: boolean; error?: string },
    writes,
    setActive: (value: boolean) => { active = value },
    failEmail: () => { emailFails = true },
  }
}

const body = { code: 'a'.repeat(43), name: '', contact: '', message: 'Found it' }

describe('public found-item reports', () => {
  it('saves before emailing and limits reports per code', () => {
    const s = setup()
    expect(s.submit(body).ok).toBe(true)
    expect(s.writes[0][0].update.fields).toMatchObject({ message: 'Found it', emailStatus: 'pending' })
    expect(s.writes[1][0].update.fields.emailStatus).toBe('sent')
    expect(s.submit(body).ok).toBe(true)
    expect(s.submit(body).ok).toBe(true)
    expect(s.submit(body).ok).toBe(false)
    expect(s.writes).toHaveLength(6)
  })

  it('retains a report when email fails and records the failure', () => {
    const s = setup()
    s.failEmail()
    expect(s.submit(body).ok).toBe(true)
    expect(s.writes[1][0].update.fields.emailStatus).toBe('failed')
  })

  it('rejects invalid input and disabled codes without writing', () => {
    const s = setup()
    expect(s.submit({ ...body, message: '', contact: '' }).ok).toBe(false)
    expect(s.submit({ ...body, message: 'a'.repeat(2001) }).ok).toBe(false)
    expect(s.submit({ ...body, code: 'bad' }).ok).toBe(false)
    s.setActive(false)
    expect(s.submit(body).ok).toBe(false)
    expect(s.writes).toHaveLength(0)
  })
})
