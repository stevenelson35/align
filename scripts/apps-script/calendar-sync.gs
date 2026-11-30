/**
 * Align: Google Calendar → Firestore sync (DESIGN.md §5.5).
 *
 * Runs in Google Apps Script (free) under the Google account that can see the family calendar.
 * Every 15 minutes (and when someone taps "Refresh calendar" in Align) it copies events into the "Family Calendar" family list as tasks. One-way: the calendar is the
 * source of truth for title, dates, time and location; status, priority, dependencies, etc. stay editable in Align.
 *
 * It signs in to Firebase as a dedicated household member (the "calendar bot"), so the normal security rules apply.
 *
 * Setup (see scripts/apps-script/README.md):
 *   Services → add "Google Calendar API" (identifier: Calendar). It gives each event, and each instance of a
 *   recurring event, an id that stays the same when the event moves.
 *   Project Settings → Script properties:
 *     CALENDAR_ID          e.g. abc123@group.calendar.google.com
 *     FIREBASE_API_KEY     the web app's apiKey
 *     FIREBASE_PROJECT_ID  align-a32c1
 *     BOT_EMAIL            the bot's Firebase Auth email
 *     BOT_PASSWORD         the bot's Firebase Auth password
 *   Family map alerts (optional, scripts/location/README.md): FCM_SERVICE_ACCOUNT, ALIGN_URL. The same key sends Inbox
 *   notifications (run installInboxTrigger() once for the 15-minute catch-up sweep).
 *   Optional: WEEKS_AHEAD (8), DAYS_BEHIND (7), LIST_NAME ("Family Calendar"), LIST_ID (found or created automatically),
 *   TIME_ZONE (e.g. America/New_York; defaults to the script's zone from appsscript.json)
 *   Then run installTrigger() once.
 *   Optional "Refresh calendar" button: Deploy → New deployment → Web app (execute as me, anyone can access), and put
 *   the web app URL in Align's VITE_CALENDAR_SYNC_URL. See the README.
 */

var SYNC_EVERY_MINUTES = 15
// A manual refresh within this many seconds of the last one is skipped (the button can't be used to hammer the sync).
var MANUAL_COOLDOWN_SECONDS = 60

var DEFAULTS = {
  WEEKS_AHEAD: '8',
  DAYS_BEHIND: '7',
  LIST_NAME: 'Family Calendar',
  AUTH_URL: 'https://identitytoolkit.googleapis.com/v1',
  FIRESTORE_URL: 'https://firestore.googleapis.com/v1',
  FCM_URL: 'https://fcm.googleapis.com/v1',
}

// Fields the sync owns. Everything else on an imported task belongs to the family.
var SYNCED_FIELDS = ['title', 'startDate', 'durationDays', 'calendar']

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

/** Run once from the editor: replaces any existing sync trigger with one every SYNC_EVERY_MINUTES, then syncs. */
function installTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) {
      return t.getHandlerFunction() === 'syncCalendar'
    })
    .forEach(function (t) {
      ScriptApp.deleteTrigger(t)
    })
  ScriptApp.newTrigger('syncCalendar').timeBased().everyMinutes(SYNC_EVERY_MINUTES).create()
  syncCalendar()
}

/** The old name, from when it synced hourly. Kept so earlier setup steps still work. */
function installHourlyTrigger() {
  installTrigger()
}

/** Run once after adding the mail scope, so a public report never has to request authorization. */
function authorizeFoundReports() {
  console.log('Email recipients available today: ' + MailApp.getRemainingDailyQuota())
}

/** The trigger's entry point. One sync at a time: a scheduled run and a "Refresh calendar" tap could overlap. */
function syncCalendar() {
  var lock = LockService.getScriptLock()
  if (!lock.tryLock(30000)) throw new Error('Another calendar sync is still running.')
  try {
    return sync_()
  } finally {
    lock.releaseLock()
  }
}

/**
 * Web app entry point for Align's "Refresh calendar" button. Align posts {"idToken": <the user's Firebase ID token>}
 * as text/plain (a "simple" request, so the browser sends no CORS preflight). Only household members can trigger it.
 */
function doPost(e) {
  var result
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}')
    if (body.action === 'foundReport') result = foundReport_(body)
    else if (e && e.parameter && e.parameter.loc) result = location_(e.parameter.loc, body)
    else if (body.action === 'locationKey') result = locationKey_(body.idToken)
    else if (body.action === 'notify') result = notify_(body.idToken, body.ids)
    else result = body.voice ? voice_(body) : manualSync_(body.idToken)
  } catch (err) {
    result = { ok: false, error: String((err && err.message) || err) }
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON)
}

// The script receives no reliable client IP. The global and per-code limits bound saved reports and email, not all
// incoming traffic; a photographed code can still be abused, so owners can turn it off.
function foundReport_(body) {
  if (typeof body.code !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(body.code)) return { ok: false, error: 'This code is not available.' }
  if (typeof body.name !== 'string' || typeof body.contact !== 'string' || typeof body.message !== 'string'
      || body.name.length > 100 || body.contact.length > 200 || body.message.length > 2000) {
    return { ok: false, error: 'Please check the lengths of your answers.' }
  }
  var name = body.name.trim(), contact = body.contact.trim(), message = body.message.trim()
  if (!contact && !message) return { ok: false, error: 'Please add a note or contact information.' }
  var lock = LockService.getScriptLock()
  if (!lock.tryLock(5000)) return { ok: false, error: 'The service is busy. Please try again.' }
  try {
    var props = PropertiesService.getScriptProperties()
    var day = new Date().toISOString().slice(0, 10)
    var counts = JSON.parse(props.getProperty('foundReportLimits') || '{}')
    if (counts.day !== day) counts = { day: day, total: 0, attempts: 0, codes: {} }
    if ((counts.attempts || 0) >= 300) return { ok: false, error: 'This service has reached its daily limit. Please try again tomorrow.' }
    if (counts.total >= 40 || (counts.codes[body.code] || 0) >= 3) {
      return { ok: false, error: 'This service has reached its daily limit. Please try again tomorrow.' }
    }
    counts.attempts = (counts.attempts || 0) + 1
    props.setProperty('foundReportLimits', JSON.stringify(counts))
    var cfg = config_(props.getProperties())
    var api = firestoreApi_(cfg, signIn_(cfg))
    var item = api.get('foundItems/' + body.code)
    if (!item || item.fields.active !== true) return { ok: false, error: 'This code is not available.' }
    // Reserve before writing; failures use a slot rather than permitting unlimited retries.
    counts.total++
    counts.codes[body.code] = (counts.codes[body.code] || 0) + 1
    props.setProperty('foundReportLimits', JSON.stringify(counts))
    var reportId = Utilities.getUuid().replace(/-/g, '').slice(0, 20)
    var reportPath = 'foundItems/' + body.code + '/reports/' + reportId
    api.commit([{
      update: { name: api.docName(reportPath), fields: toFields_({ name: name, contact: contact, message: message, emailStatus: 'pending' }) },
      currentDocument: { exists: false },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
    }])
    var status = 'sent'
    try {
      MailApp.sendEmail(item.fields.email, 'Someone found an item', 'A found-item report is waiting in Align. Sign in to see it.' + (cfg.ALIGN_URL ? '\n\n' + cfg.ALIGN_URL.replace(/#.*$/, '') + '#/found-items' : ''))
    } catch (err) {
      status = 'failed'
      console.error('Found-item email failed.')
    }
    try {
      api.commit([{
        update: { name: api.docName(reportPath), fields: toFields_({ emailStatus: status }) },
        updateMask: { fieldPaths: ['emailStatus'] },
      }])
    } catch (err) {
      console.error('Found-item email status could not be saved.')
    }
    return { ok: true }
  } catch (err) {
    console.error('Found-item report failed.')
    return { ok: false, error: 'The report could not be sent. Please try again later.' }
  } finally {
    lock.releaseLock()
  }
}

function manualSync_(idToken) {
  if (!idToken) return { ok: false, error: 'Not signed in.' }
  var cfg = config_(PropertiesService.getScriptProperties().getProperties())
  var uid = verifyIdToken_(cfg, idToken)
  if (!uid) return { ok: false, error: 'Your sign-in could not be checked. Reload Align and try again.' }
  var household = firestoreApi_(cfg, signIn_(cfg)).get('household/main')
  var members = (household && household.fields.members) || {}
  if (!members[uid]) return { ok: false, error: 'Only household members can refresh the calendar.' }
  var cache = CacheService.getScriptCache()
  if (cache.get('manualSync')) return { ok: true, skipped: true }
  cache.put('manualSync', '1', MANUAL_COOLDOWN_SECONDS)
  var plan = syncCalendar()
  return { ok: true, created: plan.creates.length, updated: plan.updates.length, removed: plan.deletes.length }
}

// ---- Voice (the Align Alexa skill: scripts/alexa) ----

/**
 * "Alexa, ask sir georgie to add buy milk" / "…to add milk to groceries" / "…what's on today". The skill posts
 * {voice: true, secret, action: "add" | "today", text}. The secret (Script Property VOICE_SECRET, also in the skill's
 * code) keeps strangers out. "… to <list>" adds to that family list (a task list, project or checklist, no date);
 * otherwise it goes to the "Family Inbox", due today. The script writes as its calendar-helper member.
 */
function voice_(body) {
  var props = PropertiesService.getScriptProperties()
  var cfg = config_(props.getProperties())
  var secret = props.getProperty('VOICE_SECRET')
  if (!secret || body.secret !== secret) return { ok: false, speech: 'Align didn’t recognize this Alexa skill. Check the voice secret.' }
  var tz = cfg.TIME_ZONE || Session.getScriptTimeZone()
  var day = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd')
  var api = firestoreApi_(cfg, signIn_(cfg))
  if (body.action === 'add') {
    var lists = api.query('lists', [['visibility', 'family']])
    var target = voiceTarget_(body.text, lists)
    if (target && target.list.fields.name === 'Family Inbox') target = { text: target.text, list: null } // due today, as usual
    var title = voiceTitle_(target ? target.text : body.text)
    if (!title) return { ok: false, speech: 'What should I add?' }
    if (target && target.list) {
      api.create('tasks', voiceTaskFields_(voiceList_(target.list), title, null, api.uid))
      return { ok: true, speech: 'Added ' + title + ' to ' + target.list.fields.name + '.' }
    }
    api.create('tasks', voiceTaskFields_(voiceInbox_(api, lists), title, day, api.uid))
    return { ok: true, speech: 'Added ' + title + ' to the Family Inbox, for today.' }
  }
  if (body.action === 'today') {
    var seen = {}
    var all = []
    ;[['startDate', day], ['targetDate', day]].forEach(function (q) {
      api.query('tasks', [['visibility', 'family'], q]).forEach(function (t) {
        if (!seen[t.id]) {
          seen[t.id] = true
          all.push(t.fields)
        }
      })
    })
    return { ok: true, speech: voiceSummary_(all) }
  }
  return { ok: false, speech: 'You can say: add buy milk, add milk to groceries, or what’s on today.' }
}

// ---- Location (the family map: OwnTracks on each phone posts here; scripts/location/README.md) ----

// Keep this much of each person's trail (the map draws the last day).
var TRAIL_HOURS = 24
var TRAIL_POINTS = 100
// Bad fixes (scripts/location/README.md): a fix less accurate than this many meters is ignored, unless the last good
// one is older than LOCATION_STALE_MS (a rough position beats a stale one); a jump faster than this many meters per
// second (after allowing for both fixes' accuracy) is held until the next report confirms it. Script Properties
// LOCATION_MAX_ACCURACY and LOCATION_MAX_SPEED override them.
var LOCATION_MAX_ACCURACY = 250
var LOCATION_MAX_SPEED = 70 // m/s, about 155 mph
var LOCATION_STALE_MS = 30 * 60000
// Arrive / leave alerts only for reports this recent. A phone that was offline (or stuck) sends its saved reports
// later, oldest first; those still update the map and its "Arrived …" history, but alerting about last week's trips
// would be noise.
var ALERT_MAX_AGE_MS = 15 * 60000

/** The signing secret for personal location links: LOCATION_SECRET, or else VOICE_SECRET. */
function locationSecret_(props) {
  return props.getProperty('LOCATION_SECRET') || props.getProperty('VOICE_SECRET') || ''
}

/** "uid.signature": a personal key only this script can make (an HMAC of the uid), so a phone can't post for anyone else. */
function locationKeyFor_(uid, secret) {
  var sig = Utilities.computeHmacSha256Signature('location:' + uid, secret)
    .map(function (b) {
      return ('0' + (b & 255).toString(16)).slice(-2)
    })
    .join('')
  return uid + '.' + sig.slice(0, 32)
}

/** The uid in a personal key, or null when the signature doesn't match. */
function locationUid_(key, secret) {
  var uid = String(key || '').split('.')[0]
  return uid && secret && locationKeyFor_(uid, secret) === key ? uid : null
}

/** Align asks for the signed-in member's personal key (for their OwnTracks link). */
function locationKey_(idToken) {
  if (!idToken) return { ok: false, error: 'Not signed in.' }
  var props = PropertiesService.getScriptProperties()
  var cfg = config_(props.getProperties())
  var secret = locationSecret_(props)
  if (!secret) return { ok: false, error: 'Location sharing isn’t set up in the Apps Script (add VOICE_SECRET or LOCATION_SECRET).' }
  var uid = verifyIdToken_(cfg, idToken)
  if (!uid) return { ok: false, error: 'Your sign-in could not be checked. Reload Align and try again.' }
  var household = firestoreApi_(cfg, signIn_(cfg)).get('household/main')
  var me = ((household && household.fields.members) || {})[uid]
  if (!me || me.role !== 'member' || me.bot) return { ok: false, error: 'Only household members can share their location.' }
  return { ok: true, key: locationKeyFor_(uid, secret) }
}

/**
 * One OwnTracks report ({_type: "location", lat, lon, acc, batt, tst, …}) for the person in the key: becomes their
 * locations/{uid} document (latest point plus a day's trail). Paused people (off) aren't updated. OwnTracks expects
 * a JSON array back.
 */
function location_(key, body) {
  var props = PropertiesService.getScriptProperties()
  var uid = locationUid_(key, locationSecret_(props))
  if (!uid) return { ok: false, error: 'Unknown location link.' }
  var point = locationPoint_(body)
  if (!point) return []
  var cfg = config_(props.getProperties())
  var api = firestoreApi_(cfg, signIn_(cfg))
  var before = api.get('locations/' + uid)
  if (before && before.fields.off) return []
  var prev = before && before.fields
  var verdict = locationVerdict_(prev, point, Number(props.getProperty('LOCATION_MAX_ACCURACY')) || LOCATION_MAX_ACCURACY,
    Number(props.getProperty('LOCATION_MAX_SPEED')) || LOCATION_MAX_SPEED)
  if (verdict === 'reject') return []
  if (verdict === 'hold') {
    // Keep it aside (nothing on the map moves); the next report decides whether it was real.
    api.commit([{ update: { name: api.docName('locations/' + uid), fields: toFields_({ pending: point }) }, updateMask: { fieldPaths: ['pending'] } }])
    return []
  }
  var doc = locationDoc_(verdict === 'confirm' ? locationWithPending_(prev) : prev, point)
  var places = api.all('places')
  var late = !!prev && typeof prev.lat === 'number' && point.tst < prev.tst
  var change = placeChanges_(prev, late ? null : point, places)
  doc.inside = change.inside
  doc.events = ((prev && prev.events) || []).concat(change.events).slice(-20)
  api.commit([{ update: { name: api.docName('locations/' + uid), fields: toFields_(doc) }, updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }] }])
  var fresh = freshEvents_(change.events, Date.now())
  if (fresh.length) {
    try {
      sendAlerts_(cfg, api, uid, fresh)
    } catch (err) {
      console.log('Alerts failed: ' + err)
    }
  }
  return []
}

// ---- Places (geofences) and alerts ----

/** Meters between two points (haversine). */
function distanceM_(lat1, lon1, lat2, lon2) {
  var r = 6371000
  var rad = Math.PI / 180
  var dLat = (lat2 - lat1) * rad
  var dLon = (lon2 - lon1) * rad
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)))
}

/**
 * Which places someone is in after a report, and the arrivals / departures since the last one. Leaving needs a
 * margin beyond the radius (the GPS accuracy, 30–150 m) so a fix wobbling at the edge doesn't flap. No events on
 * the first report, for a place added since the last report, or from a fix worse than 500 m (state just carries
 * on). `point` null (a late, older report): nothing changes.
 */
function placeChanges_(prev, point, places) {
  var was = (prev && prev.inside) || []
  var known = {}
  places.forEach(function (p) {
    known[p.id] = true
  })
  if (!point) return { inside: was.filter(function (id) { return known[id] }), events: [] }
  var first = !prev || typeof prev.lat !== 'number'
  if (!first && point.acc !== undefined && point.acc > 500) return { inside: was.filter(function (id) { return known[id] }), events: [] }
  var margin = Math.max(30, Math.min(point.acc || 0, 150))
  var inside = []
  var events = []
  places.forEach(function (p) {
    var f = p.fields
    var d = distanceM_(point.lat, point.lon, f.lat, f.lon)
    var wasIn = was.indexOf(p.id) >= 0
    var isNew = first || (f.createdAt && Date.parse(f.createdAt) > prev.tst)
    var nowIn = wasIn && !isNew ? d <= f.radius + margin : d <= f.radius
    if (nowIn) inside.push(p.id)
    if (!isNew && nowIn !== wasIn) events.push({ place: p.id, name: f.name, kind: nowIn ? 'enter' : 'leave', tst: point.tst })
  })
  return { inside: inside, events: events }
}

/** The place changes worth an alert now: from reports no older than ALERT_MAX_AGE_MS (not a phone catching up). */
function freshEvents_(events, now) {
  return events.filter(function (e) {
    return now - e.tst <= ALERT_MAX_AGE_MS
  })
}

/**
 * Who wants to hear about this: alertPrefs whose rules match the person, place and kind (never yourself; members
 * only: view-only family turn on notifications for their Inbox, not the map).
 */
function alertTargets_(prefs, personUid, event, members) {
  return prefs.filter(function (p) {
    if (p.id === personUid) return false
    var who = members && members[p.id]
    if (!who || who.role !== 'member' || who.bot) return false
    return (p.fields.rules || []).some(function (r) {
      return (r.person === '*' || r.person === personUid) && (r.place === '*' || r.place === event.place) && !!r[event.kind]
    })
  })
}

/** "Daughter arrived at School" / "Daughter left School", with the time in the calendar's zone. */
function alertText_(name, event, tz) {
  return {
    title: name + (event.kind === 'enter' ? ' arrived at ' : ' left ') + event.name,
    body: Utilities.formatDate(new Date(event.tst), tz, 'h:mm a') + ' · Align family map',
  }
}

function sendAlerts_(cfg, api, uid, events) {
  var prefs = api.all('alertPrefs')
  if (!prefs.length) return
  var household = api.get('household/main')
  var members = (household && household.fields.members) || {}
  var name = (members[uid] || {}).displayName || 'Someone'
  var tz = cfg.TIME_ZONE || Session.getScriptTimeZone()
  var owners = {}
  events.forEach(function (ev) {
    var text = alertText_(name, ev, tz)
    alertTargets_(prefs, uid, ev, members).forEach(function (p) {
      ;(p.fields.push || []).forEach(function (token) {
        try {
          if (!deviceIsFor_(api, token, p.id, owners)) return
          sendPush_(cfg, token, text, ev.place + ':' + uid)
        } catch (err) {
          console.log('Push failed: ' + err)
        }
      })
      if (p.fields.emailOn && p.fields.email) {
        try {
          MailApp.sendEmail(p.fields.email, text.title, text.body + (cfg.ALIGN_URL ? '\n\n' + cfg.ALIGN_URL.replace(/#.*$/, '') + '#/map' : ''))
        } catch (err) {
          console.log('Email failed: ' + err)
        }
      }
    })
  })
}

/** One notification through Firebase Cloud Messaging (HTTP v1), as data the app's service worker shows. */
function sendPush_(cfg, token, text, tag, url) {
  var access = fcmAccessToken_(cfg)
  if (!access) return false
  http_(
    'post',
    cfg.FCM_URL + '/projects/' + cfg.FIREBASE_PROJECT_ID + '/messages:send',
    { message: { token: token, data: { title: text.title, body: text.body, url: url || '#/map', tag: tag }, webpush: { headers: { Urgency: 'high', TTL: '86400' } } } },
    access,
  )
  return true
}

// ---- Inbox notifications (DESIGN.md §13, refactor phase 4) ----

var INBOX_SWEEP_MINUTES = 15
// The sweep only catches up on messages this recent (older unpushed ones are left; they're in the Inbox anyway).
var INBOX_SWEEP_HOURS = 24

/** Run once from the editor: the catch-up sweep for Inbox notifications the sender's app couldn't trigger. */
function installInboxTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) {
      return t.getHandlerFunction() === 'sweepInbox'
    })
    .forEach(function (t) {
      ScriptApp.deleteTrigger(t)
    })
  ScriptApp.newTrigger('sweepInbox').timeBased().everyMinutes(INBOX_SWEEP_MINUTES).create()
  sweepInbox()
}

/**
 * "Send now": right after sending something in Align, the sender's app posts {action: "notify", idToken, ids}. Only
 * the sender's own messages are pushed, each once; the push goes to every device the recipient turned on.
 */
function notify_(idToken, ids) {
  if (!idToken) return { ok: false, error: 'Not signed in.' }
  if (!Array.isArray(ids) || !ids.length || ids.length > 20) return { ok: false, error: 'Nothing to send.' }
  var cfg = config_(PropertiesService.getScriptProperties().getProperties())
  var uid = verifyIdToken_(cfg, idToken)
  if (!uid) return { ok: false, error: 'Your sign-in could not be checked. Reload Align and try again.' }
  var api = firestoreApi_(cfg, signIn_(cfg))
  var messages = ids
    .filter(function (id) {
      return typeof id === 'string' && /^[A-Za-z0-9]{1,40}$/.test(id)
    })
    .map(function (id) {
      return api.get('inbox/' + id)
    })
    .filter(function (m) {
      return m && m.fields.from === uid
    })
  if (!messages.length) return { ok: false, error: 'No such messages.' }
  return { ok: true, sent: pushInbox_(cfg, api, messages) }
}

/** The trigger's entry point: pushes recent messages whose sender's app didn't get through. */
function sweepInbox() {
  var cfg = config_(PropertiesService.getScriptProperties().getProperties())
  var api = firestoreApi_(cfg, signIn_(cfg))
  var since = Date.now() - INBOX_SWEEP_HOURS * 3600000
  var due = api.query('inbox', [['pushed', false]]).filter(function (m) {
    return Date.parse(m.fields.createdAt) > since
  })
  return pushInbox_(cfg, api, due)
}

/** "Steve: Buy milk" / "Steve invited you: Lights Out", with the note (or a nudge) as the body. */
function inboxText_(fromName, m) {
  // As the app words it (src/utils/inboxHeadline.ts): game messages say what the sender did ("invited you to a
  // real-time Wordle race", "completed today's Wordle (Fri, Nov 20): 3/6 in 2:03"); older ones keep the old wording.
  var game = m.kind === 'game' || m.kind === 'result'
  var link = m.link || ''
  var after = m.kind === 'challenge' && /^[a-z]/.test(m.title) ? ' ' + m.title
    : !game ? ': ' + m.title
    : /^[a-z]/.test(m.title) ? ' ' + m.title
    : m.kind === 'result' || link.indexOf('#/games/play/') === 0 ? ' shared a result: ' + m.title
    : ' invited you: ' + m.title
  var tap = m.kind === 'result' ? 'Tap to play it too.' : 'Tap to play.'
  return { title: (fromName + after).slice(0, 120), body: (m.text || (game ? tap : 'Sent to your Align Inbox.')).slice(0, 240) }
}

/**
 * Whether a device should get a person's notifications: one phone can be turned on under several accounts (people
 * who switch logins), so a device goes only to whoever signed in on it last (devices/{sha256(token)}.uid, written by
 * the app). A device that never said is sent to, as before. `owners` caches lookups for one run.
 */
function deviceIsFor_(api, token, uid, owners) {
  if (!(token in owners)) {
    var hex = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token, Utilities.Charset.UTF_8)
      .map(function (b) {
        return ('0' + (b & 0xff).toString(16)).slice(-2)
      })
      .join('')
    var d = api.get('devices/' + hex)
    owners[token] = d && d.fields.uid ? d.fields.uid : ''
  }
  return !owners[token] || owners[token] === uid
}

/** Pushes each message once (to every device its recipient turned on, unless they turned Inbox alerts off). */
function pushInbox_(cfg, api, messages) {
  if (!messages.length) return 0
  var members = ((api.get('household/main') || { fields: {} }).fields.members) || {}
  var cache = CacheService.getScriptCache()
  var prefs = {}
  var owners = {}
  var sent = 0
  messages.forEach(function (m) {
    var f = m.fields
    // Once: the sweep and the sender's request can meet; whoever claims it first sends it.
    if (f.pushed || cache.get('inbox:' + m.id)) return
    cache.put('inbox:' + m.id, '1', 3600)
    if (!(f.to in prefs)) prefs[f.to] = api.get('alertPrefs/' + f.to)
    var p = prefs[f.to]
    var tokens = p && !p.fields.inboxOff ? p.fields.push || [] : []
    var text = inboxText_((members[f.from] || {}).displayName || 'Someone', f)
    var url = String(f.link || '').indexOf('#/') === 0 ? f.link : '#/inbox'
    tokens.forEach(function (token) {
      try {
        if (!deviceIsFor_(api, token, f.to, owners)) return
        if (sendPush_(cfg, token, text, 'inbox:' + m.id, url)) sent++
      } catch (err) {
        console.log('Inbox push failed: ' + err)
      }
    })
    api.commit([{ update: { name: api.docName('inbox/' + m.id), fields: toFields_({ pushed: true }) }, updateMask: { fieldPaths: ['pushed'] }, currentDocument: { exists: true } }])
  })
  return sent
}

/**
 * An OAuth token for FCM from the service account in FCM_SERVICE_ACCOUNT (the JSON key from Firebase → Project
 * settings → Service accounts), cached for 50 minutes. No key, no push (email still works).
 */
function fcmAccessToken_(cfg) {
  var cache = CacheService.getScriptCache()
  var cached = cache.get('fcmToken')
  if (cached) return cached
  if (!cfg.FCM_SERVICE_ACCOUNT) return null
  var sa = JSON.parse(cfg.FCM_SERVICE_ACCOUNT)
  var now = Math.floor(Date.now() / 1000)
  var b64 = function (s) {
    return Utilities.base64EncodeWebSafe(s).replace(/=+$/, '')
  }
  var aud = sa.token_uri || 'https://oauth2.googleapis.com/token'
  var unsigned = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: aud, iat: now, exp: now + 3600 }))
  var jwt = unsigned + '.' + Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(unsigned, sa.private_key)).replace(/=+$/, '')
  var res = UrlFetchApp.fetch(aud, { method: 'post', payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }, muteHttpExceptions: true })
  if (res.getResponseCode() >= 300) throw new Error('FCM sign-in failed (' + res.getResponseCode() + '): ' + res.getContentText())
  var token = JSON.parse(res.getContentText()).access_token
  cache.put('fcmToken', token, 3000)
  return token
}

/** The parts of an OwnTracks location message Align keeps, or null for anything else (waypoints, status…). */
function locationPoint_(m) {
  if (!m || m._type !== 'location' || typeof m.lat !== 'number' || typeof m.lon !== 'number') return null
  if (Math.abs(m.lat) > 90 || Math.abs(m.lon) > 180) return null
  if (m.lat === 0 && m.lon === 0) return null // "null island": a phone with no fix
  var p = { lat: Math.round(m.lat * 1e6) / 1e6, lon: Math.round(m.lon * 1e6) / 1e6, tst: (typeof m.tst === 'number' ? m.tst : Math.floor(Date.now() / 1000)) * 1000 }
  if (typeof m.acc === 'number') p.acc = Math.round(m.acc)
  if (typeof m.batt === 'number') p.batt = Math.round(m.batt)
  return p
}

/** The new document: the newest point on top, the previous one added to the trail (last TRAIL_HOURS, TRAIL_POINTS). */
function locationDoc_(prev, p) {
  var trail = ((prev && prev.trail) || []).slice()
  if (prev && typeof prev.lat === 'number') {
    if (p.tst < prev.tst) return locationDocKeep_(prev) // an older report arriving late: keep the newer one
    // The same fix sent again (a phone that isn't getting new locations) adds nothing to the trail; the document is
    // still saved, so its updatedAt shows the phone checked in and Align can say its location is stuck.
    if (p.tst > prev.tst) {
      var t = { lat: prev.lat, lon: prev.lon, tst: prev.tst }
      if (prev.acc !== undefined) t.acc = prev.acc
      trail.push(t)
    }
  }
  var since = p.tst - TRAIL_HOURS * 3600000
  trail = trail
    .filter(function (t) {
      return t.tst >= since
    })
    .slice(-TRAIL_POINTS)
  var doc = { lat: p.lat, lon: p.lon, tst: p.tst, trail: trail, off: false }
  if (p.acc !== undefined) doc.acc = p.acc
  if (p.batt !== undefined) doc.batt = p.batt
  return doc
}

/**
 * Whether to use a report, given the last good position:
 * - 'accept': fine (also the first report, and a late one, which locationDoc_ handles).
 * - 'reject': less accurate than maxAcc meters while the last good fix is still recent.
 * - 'hold': it implies moving faster than maxSpeed (after allowing for both fixes' accuracy), a typical glitch;
 *   kept aside as `pending`.
 * - 'confirm': it's consistent with the held one, so that jump was real (a flight, a phone off for a while);
 *   both join the trail.
 */
function locationVerdict_(prev, p, maxAcc, maxSpeed) {
  if (!prev || typeof prev.lat !== 'number' || p.tst < prev.tst) return 'accept'
  var dt = (p.tst - prev.tst) / 1000
  if (p.acc !== undefined && p.acc > maxAcc && p.tst - prev.tst < LOCATION_STALE_MS) return 'reject'
  if (locationSpeed_(prev, p) <= maxSpeed || dt <= 0) return 'accept'
  var held = prev.pending
  if (held && typeof held.lat === 'number' && p.tst >= held.tst && locationSpeed_(held, p) <= maxSpeed) return 'confirm'
  return 'hold'
}

/** Meters per second between two fixes, after taking off both accuracy radii (so wobble isn't speed). */
function locationSpeed_(a, b) {
  var gap = distanceM_(a.lat, a.lon, b.lat, b.lon) - (a.acc || 0) - (b.acc || 0)
  return Math.max(0, gap) / Math.max(1, Math.abs(b.tst - a.tst) / 1000)
}

/** The previous document as if the held point had been accepted (so it joins the trail before the new one). */
function locationWithPending_(prev) {
  var held = prev.pending
  var trail = (prev.trail || []).slice()
  var t = { lat: prev.lat, lon: prev.lon, tst: prev.tst }
  if (prev.acc !== undefined) t.acc = prev.acc
  trail.push(t)
  var out = { lat: held.lat, lon: held.lon, tst: held.tst, trail: trail, off: false, inside: prev.inside, events: prev.events }
  if (held.acc !== undefined) out.acc = held.acc
  return out
}

/** A stored document as it was (so a late, older report changes nothing). */
function locationDocKeep_(prev) {
  var doc = { lat: prev.lat, lon: prev.lon, tst: prev.tst, trail: prev.trail || [], off: false }
  if (prev.acc !== undefined) doc.acc = prev.acc
  if (prev.batt !== undefined) doc.batt = prev.batt
  return doc
}

/** "buy milk" → "Buy milk": trimmed, a little tidy, at most 200 characters. */
function voiceTitle_(text) {
  var t = String(text || '').replace(/\s+/g, ' ').trim().replace(/^(to|a|an)\s+/i, '')
  if (!t) return ''
  return (t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 200)
}

/** A list name or spoken name, simplified for matching: "Steve's Groceries List" → "steve grocery". */
function voiceKey_(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[’']s\b/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(function (w) {
      return w && ['the', 'my', 'our', 'list'].indexOf(w) < 0
    })
    .map(function (w) {
      return w.length > 3 ? w.replace(/(ies)$/, 'y').replace(/s$/, '') : w
    })
    .join(' ')
}

/**
 * "milk to groceries" / "milk to the grocery list" / "drill bits on home depot" → { text: 'milk', list } when the
 * words after the last "to" / "on" name one family list you can add tasks to (a task list, project or checklist):
 * the same name, or the start of exactly one name ("best buy" → "Best Buy Shopping"). Otherwise null, and the whole
 * thing is the task ("go to the store").
 */
function voiceTarget_(text, lists) {
  var t = String(text || '').replace(/\s+/g, ' ').trim()
  var re = /\s(?:to|on|onto|in|into)\s/gi
  var m
  var cut = -1
  while ((m = re.exec(t))) cut = m.index
  if (cut < 0) return null
  var spoken = voiceKey_(t.slice(cut).replace(/^\s\S+\s/, ''))
  if (!spoken) return null
  var usable = lists.filter(function (l) {
    return ['list', 'project', 'checklist'].indexOf(l.fields.kind || 'list') >= 0 && !l.fields.archived
  })
  var exact = usable.filter(function (l) {
    return voiceKey_(l.fields.name) === spoken
  })
  var starts = usable.filter(function (l) {
    return (voiceKey_(l.fields.name) + ' ').indexOf(spoken + ' ') === 0
  })
  var list = exact.length === 1 ? exact[0] : !exact.length && starts.length === 1 ? starts[0] : null
  return list ? { text: t.slice(0, cut), list: list } : null
}

/** The shared "Family Inbox" task list (found among `lists`, or made for everyone to see). */
function voiceInbox_(api, lists) {
  var match = lists.filter(function (l) {
    return l.fields.name === 'Family Inbox' && (l.fields.kind || 'list') === 'list'
  })[0]
  if (!match) {
    var id = api.create('lists', { name: 'Family Inbox', kind: 'list', visibility: 'family', ownerId: api.uid, viewerVisible: true, defaultContext: 'family' })
    match = api.get('lists/' + id)
  }
  return voiceList_(match)
}

/** What a new task copies from its list (the rules require the list's privacy on each task). */
function voiceList_(match) {
  var f = match.fields
  var list = { id: match.id, visibility: f.visibility, ownerId: f.ownerId, viewerVisible: f.viewerVisible, defaultContext: f.defaultContext || 'family' }
  if (f.editAudience) list.editAudience = f.editAudience
  if (f.editors) list.editors = f.editors
  return list
}

/** A new task's fields: the list's privacy copied (the rules require it), due `day` (none when null), written by the script's member. */
function voiceTaskFields_(list, title, day, uid) {
  var t = {
    listId: list.id,
    title: title,
    priority: 2,
    status: 'todo',
    context: list.defaultContext || 'family',
    durationDays: 1,
    dependsOn: [],
    visibility: list.visibility,
    ownerId: list.ownerId,
    viewerVisible: list.viewerVisible,
    createdBy: uid,
  }
  if (day) t.targetDate = day
  if (list.editAudience) t.editAudience = list.editAudience
  if (list.editors) t.editors = list.editors
  return t
}

/** What Alexa says for "what's on today": calendar events (with times) first, then up to 5 open to-dos. */
function voiceSummary_(tasks) {
  var open = tasks.filter(function (t) {
    return t.status !== 'done' && t.status !== 'canceled'
  })
  var events = open.filter(function (t) {
    return t.calendar
  })
  var todos = open.filter(function (t) {
    return !t.calendar
  })
  var parts = []
  if (events.length) {
    parts.push(
      'On the calendar: ' +
        events
          .map(function (e) {
            var time = e.calendar && e.calendar.time ? String(e.calendar.time).split('–')[0].trim() : ''
            return e.title + (time ? ' at ' + time : '')
          })
          .join(', ') +
        '.',
    )
  }
  if (todos.length) {
    var some = todos.slice(0, 5).map(function (t) {
      return t.title
    })
    parts.push('To do: ' + some.join(', ') + (todos.length > 5 ? ', and ' + (todos.length - 5) + ' more' : '') + '.')
  }
  return parts.length ? parts.join(' ') : 'Nothing on the calendar or the to-do list for today.'
}

/** The uid behind a Firebase ID token, or null if it isn't a valid token for this project. */
function verifyIdToken_(cfg, idToken) {
  try {
    var res = http_('post', cfg.AUTH_URL + '/accounts:lookup?key=' + encodeURIComponent(cfg.FIREBASE_API_KEY), { idToken: idToken })
    return (res.users && res.users[0] && res.users[0].localId) || null
  } catch (e) {
    return null
  }
}

function sync_() {
  var props = PropertiesService.getScriptProperties()
  var cfg = config_(props.getProperties())
  var now = new Date()
  var from = new Date(now.getTime() - Number(cfg.DAYS_BEHIND) * 86400000)
  var to = new Date(now.getTime() + Number(cfg.WEEKS_AHEAD) * 7 * 86400000)

  // Show times in the family's zone. Not the calendar's own zone setting: a calendar can be set to UTC while
  // Google Calendar still displays it in local time, which made 4 PM events read 8 PM.
  var tz = cfg.TIME_ZONE || Session.getScriptTimeZone()
  var events = []
  var pageToken
  do {
    var page = Calendar.Events.list(cfg.CALENDAR_ID, {
      timeMin: from.toISOString(),
      timeMax: to.toISOString(),
      singleEvents: true, // one item per recurring instance
      maxResults: 2500,
      timeZone: tz,
      pageToken: pageToken,
    })
    events = events.concat(page.items || [])
    pageToken = page.nextPageToken
  } while (pageToken)

  var fmt = {
    day: function (d) {
      return Utilities.formatDate(d, tz, 'yyyy-MM-dd')
    },
    time: function (d) {
      return Utilities.formatDate(d, tz, 'h:mm a')
    },
  }
  var api = firestoreApi_(cfg, signIn_(cfg))
  var list = ensureList_(api, cfg, props)
  var wanted = events
    .filter(function (ev) {
      return ev.status !== 'cancelled'
    })
    .map(function (ev) {
      return eventToTask_(ev, fmt)
    })
  var existing = api.query('tasks', [
    ['visibility', 'family'],
    ['listId', list.id],
  ])
  var plan = planSync_(wanted, existing, fmt.day(from), fmt.day(to))
  api.commit(buildWrites_(plan, list, api))
  console.log(
    'Synced ' + wanted.length + ' events (' + tz + '): ' + plan.creates.length + ' new, ' + plan.updates.length + ' changed, ' + plan.deletes.length + ' removed.',
  )
  return plan
}

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested in tests/apps-script/)
// ---------------------------------------------------------------------------

function config_(p) {
  var cfg = {}
  Object.keys(DEFAULTS).forEach(function (k) {
    cfg[k] = p[k] || DEFAULTS[k]
  })
  ;['CALENDAR_ID', 'FIREBASE_API_KEY', 'FIREBASE_PROJECT_ID', 'BOT_EMAIL', 'BOT_PASSWORD'].forEach(function (k) {
    if (!p[k]) throw new Error('Missing script property ' + k + ' (Project Settings → Script properties).')
    cfg[k] = p[k]
  })
  cfg.LIST_ID = p.LIST_ID || ''
  cfg.TIME_ZONE = p.TIME_ZONE || ''
  // Optional: the family map's alerts. FCM_SERVICE_ACCOUNT (JSON key) for phone notifications; ALIGN_URL for the
  // link in alert emails.
  cfg.FCM_SERVICE_ACCOUNT = p.FCM_SERVICE_ACCOUNT || ''
  cfg.ALIGN_URL = p.ALIGN_URL || ''
  return cfg
}

function daysBetween_(a, b) {
  var pa = a.split('-').map(Number)
  var pb = b.split('-').map(Number)
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000)
}

function addDays_(day, n) {
  var p = day.split('-').map(Number)
  return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10)
}

/**
 * A Calendar API event as task fields. The event id is stable when the event moves, so family edits survive.
 * All-day events use plain dates with an exclusive end; timed events are shown in the calendar's zone.
 */
function eventToTask_(ev, fmt) {
  var allDay = !!ev.start.date
  var startDate, lastDay
  var calendar = { eventId: ev.id }
  if (allDay) {
    startDate = ev.start.date
    lastDay = ev.end && ev.end.date > startDate ? addDays_(ev.end.date, -1) : startDate
  } else {
    var start = new Date(ev.start.dateTime)
    var end = new Date(ev.end.dateTime)
    startDate = fmt.day(start)
    lastDay = end > start ? fmt.day(new Date(end.getTime() - 1)) : startDate
    calendar.time = fmt.time(start) + '–' + fmt.time(end)
  }
  if (ev.location) calendar.location = ev.location
  // The event's own page in Google Calendar, for Align's "Open in Google Calendar" link.
  if (ev.htmlLink) calendar.link = ev.htmlLink
  return {
    docId: 'gcal_' + ev.id.replace(/[^A-Za-z0-9_@.-]/g, '_'),
    fields: {
      title: ev.summary || '(no title)',
      startDate: startDate,
      durationDays: Math.max(1, daysBetween_(startDate, lastDay) + 1),
      calendar: calendar,
    },
  }
}

function sameSynced_(a, b) {
  return SYNCED_FIELDS.every(function (f) {
    return stableJson_(a[f]) === stableJson_(b[f])
  })
}

/** JSON with object keys sorted, so a map read back from Firestore in another key order still compares equal. */
function stableJson_(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return '[' + v.map(stableJson_).join(',') + ']'
  return (
    '{' +
    Object.keys(v)
      .filter(function (k) {
        return v[k] !== undefined
      })
      .sort()
      .map(function (k) {
        return JSON.stringify(k) + ':' + stableJson_(v[k])
      })
      .join(',') +
    '}'
  )
}

/**
 * What to write. `existing` is [{ id, fields }] for tasks in the list. Imported tasks whose event disappeared are
 * deleted only inside the sync window, so past history stays. Tasks family members added by hand are never touched.
 * Deleting marks a task deleted (Align's change-only sync needs to hear about it); an event that comes back clears
 * the mark (`revive`), and a task already marked isn't deleted again.
 */
function planSync_(wanted, existing, windowStart, windowEnd) {
  var byId = {}
  existing.forEach(function (d) {
    byId[d.id] = d
  })
  var seen = {}
  var plan = { creates: [], updates: [], deletes: [] }
  wanted.forEach(function (w) {
    if (seen[w.docId]) return
    seen[w.docId] = true
    var have = byId[w.docId]
    if (!have) plan.creates.push(w)
    else if (have.fields.deleted) plan.updates.push({ docId: w.docId, fields: w.fields, revive: true })
    else if (!sameSynced_(have.fields, w.fields)) plan.updates.push(w)
  })
  existing.forEach(function (d) {
    var f = d.fields
    if (!f.calendar || seen[d.id] || f.deleted) return
    if (f.startDate >= windowStart && f.startDate <= windowEnd) plan.deletes.push(d.id)
  })
  return plan
}

/** JS value → Firestore REST Value. Undefined object fields are skipped. */
function toValue_(v) {
  if (v === null) return { nullValue: null }
  if (typeof v === 'string') return { stringValue: v }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue_) } }
  return { mapValue: { fields: toFields_(v) } }
}

function toFields_(obj) {
  var out = {}
  Object.keys(obj).forEach(function (k) {
    if (obj[k] !== undefined) out[k] = toValue_(obj[k])
  })
  return out
}

/** Firestore REST Value → JS value (only the types Align stores). */
function fromValue_(v) {
  if ('stringValue' in v) return v.stringValue
  if ('integerValue' in v) return Number(v.integerValue)
  if ('doubleValue' in v) return v.doubleValue
  if ('booleanValue' in v) return v.booleanValue
  if ('nullValue' in v) return null
  if ('timestampValue' in v) return v.timestampValue
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue_)
  if ('mapValue' in v) return fromFields_(v.mapValue.fields || {})
  return undefined
}

function fromFields_(fields) {
  var out = {}
  Object.keys(fields).forEach(function (k) {
    out[k] = fromValue_(fields[k])
  })
  return out
}

/** Commit writes: creates carry the full task (with the list's copied fields); updates touch only synced fields. */
function buildWrites_(plan, list, api) {
  var stamp = [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }]
  var writes = []
  plan.creates.forEach(function (w) {
    var task = {
      listId: list.id,
      visibility: list.visibility,
      ownerId: list.ownerId,
      viewerVisible: list.viewerVisible,
      priority: 2,
      status: 'todo',
      context: list.defaultContext || 'family',
      dependsOn: [],
      createdBy: api.uid,
    }
    Object.keys(w.fields).forEach(function (k) {
      task[k] = w.fields[k]
    })
    writes.push({
      update: { name: api.docName('tasks/' + w.docId), fields: toFields_(task) },
      currentDocument: { exists: false },
      updateTransforms: stamp.concat([{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }]),
    })
  })
  plan.updates.forEach(function (w) {
    writes.push({
      update: { name: api.docName('tasks/' + w.docId), fields: toFields_(w.fields) },
      // A revived task: 'deleted' is in the mask but not the fields, so the mark is removed.
      updateMask: { fieldPaths: w.revive ? SYNCED_FIELDS.concat(['deleted']) : SYNCED_FIELDS },
      currentDocument: { exists: true },
      updateTransforms: stamp,
    })
  })
  plan.deletes.forEach(function (id) {
    // Marked deleted, not removed: Align's change-only sync hears about it (rules: isTombstone).
    writes.push({
      update: { name: api.docName('tasks/' + id), fields: toFields_({ deleted: true }) },
      updateMask: { fieldPaths: ['deleted'] },
      currentDocument: { exists: true },
      updateTransforms: stamp,
    })
  })
  return writes
}

// ---------------------------------------------------------------------------
// Firebase REST (UrlFetchApp)
// ---------------------------------------------------------------------------

function http_(method, url, body, token) {
  var options = { method: method, contentType: 'application/json', muteHttpExceptions: true, headers: {} }
  if (body !== undefined) options.payload = JSON.stringify(body)
  if (token) options.headers.Authorization = 'Bearer ' + token
  var res = UrlFetchApp.fetch(url, options)
  var code = res.getResponseCode()
  var text = res.getContentText()
  if (code >= 300) throw new Error(method + ' ' + url.split('?')[0] + ' failed (' + code + '): ' + text)
  return text ? JSON.parse(text) : {}
}

function signIn_(cfg) {
  var identity = JSON.stringify([cfg.AUTH_URL, cfg.FIREBASE_PROJECT_ID, cfg.FIREBASE_API_KEY, cfg.BOT_EMAIL, cfg.BOT_PASSWORD])
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, identity)
  var key = 'firebaseBot_' + Utilities.base64EncodeWebSafe(digest).replace(/=+$/, '')
  var cache = CacheService.getScriptCache()
  var cached = cache.get(key)
  if (cached) return JSON.parse(cached)

  // Calendar sync holds the script lock already; use a separate user lock to avoid concurrent sign-in bursts.
  var lock = LockService.getUserLock()
  if (!lock.tryLock(30000)) throw new Error('Firebase sign-in is busy. Please try again.')
  try {
    cached = cache.get(key)
    if (cached) return JSON.parse(cached)
    var res = http_('post', cfg.AUTH_URL + '/accounts:signInWithPassword?key=' + encodeURIComponent(cfg.FIREBASE_API_KEY), {
      email: cfg.BOT_EMAIL,
      password: cfg.BOT_PASSWORD,
      returnSecureToken: true,
    })
    if (!res.idToken || !res.localId) throw new Error('Firebase sign-in returned an incomplete response.')
    var auth = { token: res.idToken, uid: res.localId }
    var ttl = Math.min(3000, Math.floor(Number(res.expiresIn)) - 120)
    if (ttl > 0) cache.put(key, JSON.stringify(auth), ttl)
    return auth
  } finally {
    lock.releaseLock()
  }
}

function firestoreApi_(cfg, auth) {
  var root = 'projects/' + cfg.FIREBASE_PROJECT_ID + '/databases/(default)/documents'
  var base = cfg.FIRESTORE_URL + '/' + root
  return {
    uid: auth.uid,
    docName: function (path) {
      return root + '/' + path
    },
    get: function (path) {
      try {
        var d = http_('get', base + '/' + path, undefined, auth.token)
        return { id: d.name.split('/').pop(), fields: fromFields_(d.fields || {}) }
      } catch (e) {
        if (String(e.message).indexOf('(404)') >= 0) return null
        throw e
      }
    },
    /** A new document with created / changed times from the server (Align's change-only sync needs updatedAt). */
    create: function (collection, data) {
      var id = Utilities.getUuid().replace(/-/g, '').slice(0, 20)
      this.commit([
        {
          update: { name: this.docName(collection + '/' + id), fields: toFields_(data) },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
      ])
      return id
    },
    /** Equality filters only; they must match the security rules (e.g. visibility == "family"). */
    query: function (collection, equals) {
      var filters = equals.map(function (e) {
        return { fieldFilter: { field: { fieldPath: e[0] }, op: 'EQUAL', value: toValue_(e[1]) } }
      })
      var res = http_(
        'post',
        base + ':runQuery',
        { structuredQuery: { from: [{ collectionId: collection }], where: { compositeFilter: { op: 'AND', filters: filters } } } },
        auth.token,
      )
      return res
        .filter(function (r) {
          return r.document
        })
        .map(function (r) {
          return { id: r.document.name.split('/').pop(), fields: fromFields_(r.document.fields || {}) }
        })
    },
    /** Every document in a collection (small ones: places, alert settings). */
    all: function (collection) {
      var res = http_('post', base + ':runQuery', { structuredQuery: { from: [{ collectionId: collection }] } }, auth.token)
      return res
        .filter(function (r) {
          return r.document
        })
        .map(function (r) {
          return { id: r.document.name.split('/').pop(), fields: fromFields_(r.document.fields || {}) }
        })
    },
    commit: function (writes) {
      // A commit holds at most 500 writes.
      for (var i = 0; i < writes.length; i += 400) {
        http_('post', base + ':commit', { writes: writes.slice(i, i + 400) }, auth.token)
      }
    },
  }
}

/** Finds the target list (LIST_ID, or a family list named LIST_NAME), creating it if needed. */
function ensureList_(api, cfg, props) {
  var list = null
  if (cfg.LIST_ID) {
    try {
      list = api.get('lists/' + cfg.LIST_ID)
    } catch (e) {
      // The rules answer 403 rather than 404 for a deleted list; fall back to finding or creating it.
      list = null
    }
  }
  if (!list) {
    var match = api.query('lists', [['visibility', 'family']]).filter(function (l) {
      return l.fields.name === cfg.LIST_NAME
    })[0]
    if (match) {
      list = match
    } else {
      var id = api.create('lists', {
        name: cfg.LIST_NAME,
        kind: 'list',
        visibility: 'family',
        ownerId: api.uid,
        viewerVisible: false,
        defaultContext: 'family',
      })
      list = api.get('lists/' + id)
    }
    props.setProperty('LIST_ID', list.id)
  }
  var f = list.fields
  return { id: list.id, visibility: f.visibility, ownerId: f.ownerId, viewerVisible: f.viewerVisible, defaultContext: f.defaultContext }
}
