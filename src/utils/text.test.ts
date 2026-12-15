import { describe, expect, it } from 'vitest'
import type { Household } from '../types'
import { investmentLink, phoneDigits, smsUrl, splitAbout, splitRecipient, taskLink, textBody, whenText } from './text'
import { parseRoute, routeHash } from './routes'

const household = {
  name: 'H',
  members: {
    steve: { role: 'member', displayName: 'Steve', color: '' },
    sam: { role: 'member', displayName: 'Sam', color: '' },
    gj: { role: 'viewer', displayName: 'Grandma Jo', color: '' },
    bot: { role: 'member', displayName: 'Calendar', color: '', bot: true },
  },
  pets: [],
  weeklyTokens: 10,
} as unknown as Household

describe('texting', () => {
  it('opens a direct game name as a game instead of a challenge id', () => {
    expect(parseRoute('#/games/stars')).toEqual({ view: 'games', gameId: 'stars' })
    expect(parseRoute('#/games/invitation-id')).toEqual({ view: 'games', challengeId: 'invitation-id' })
  })
  it('round-trips the daily leaderboard and a flashcard map study link', () => {
    const daily = { view: 'games', daily: true } as const
    const race = { view: 'list', listId: 'cards', timeline: false, raceId: 'race one' } as const
    expect(parseRoute(routeHash(daily))).toEqual(daily)
    expect(parseRoute(routeHash(race))).toEqual(race)
    const challenge = { view: 'challenges', raceId: 'race one' } as const
    expect(parseRoute(routeHash(challenge))).toEqual(challenge)
  })

  it('round-trips both photo views without changing the existing photos route', () => {
    expect(parseRoute(routeHash({ view: 'photos' }))).toEqual({ view: 'photos' })
    expect(routeHash({ view: 'photos', browser: true })).toBe('#/photos/browse')
    expect(parseRoute('#/photos/browse')).toEqual({ view: 'photos', browser: true })
  })
  it('round-trips an investment link without quantities or report contents', () => {
    const route = { view: 'investment', listId: 'list / one', symbol: 'BRK.B' } as const
    const hash = routeHash(route)
    expect(investmentLink(route.listId, route.symbol, 'https://align.example/')).toBe(`https://align.example/${hash}`)
    expect(parseRoute(hash)).toEqual(route)
    expect(parseRoute('#/investment/missing-symbol')).toEqual({ view: 'today' })
    expect(textBody('', { title: 'BRK.B', when: '', link: investmentLink(route.listId, route.symbol, 'https://align.example/') })).toContain(hash)
  })

  it('builds an sms: link both phone platforms understand', () => {
    expect(phoneDigits(' +1 (555) 010-0100 ')).toBe('+15550100100')
    expect(smsUrl('555-0100', 'Picked up milk & eggs')).toBe('sms:5550100?&body=Picked%20up%20milk%20%26%20eggs')
  })

  it('finds who the text is for, preferring the longest name', () => {
    expect(splitRecipient('Sam I picked up milk', household)).toEqual({ uid: 'sam', rest: 'I picked up milk' })
    expect(splitRecipient('grandma jo see you sunday', household)).toEqual({ uid: 'gj', rest: 'see you sunday' })
    expect(splitRecipient('Grandma see you', household)).toEqual({ uid: 'gj', rest: 'see you' }) // first name
    expect(splitRecipient('Calendar hi', household)).toBeNull() // the sync bot isn't a person
    expect(splitRecipient('Bob hi', household)).toBeNull()
  })

  it('splits "about <task>: <message>"', () => {
    expect(splitAbout('about pick up alex: are you getting her?')).toEqual({ about: 'pick up alex', message: 'are you getting her?' })
    expect(splitAbout('about pick up alex - are you getting her?')).toEqual({ about: 'pick up alex', message: 'are you getting her?' })
    expect(splitAbout('about pick up alex')).toEqual({ about: 'pick up alex', message: '' })
    expect(splitAbout('I picked up milk')).toEqual({ message: 'I picked up milk' })
  })

  it('writes the message with the title, time and link', () => {
    const link = taskLink('t1', 'https://align.example/')
    expect(link).toBe('https://align.example/#/task/t1')
    const about = { title: 'Pick up Alex', when: whenText({ startDate: '2026-10-09', calendar: { eventId: 'e', time: '3:00 PM–4:00 PM' } }), link }
    expect(textBody('Are you getting her?', about)).toBe(
      `Are you getting her?\n\nRe: Pick up Alex (${about.when})\nhttps://align.example/#/task/t1`,
    )
    expect(about.when).toMatch(/Oct 9 · 3:00 PM–4:00 PM$/)
    expect(textBody('', { title: 'Buy paint', when: '', link })).toBe('Re: Buy paint\nhttps://align.example/#/task/t1')
    expect(textBody('Picked up milk')).toBe('Picked up milk')
    expect(whenText({ targetDate: '2026-10-12' })).toMatch(/^due /)
  })
})
