/**
 * Contact submission.
 *
 * The browser posts to the same-origin API route. The Make webhook URL is
 * only read by the server-side route and is never bundled into the client.
 */

export const MAX_NAME = 80
export const MAX_EMAIL = 254
export const MAX_MESSAGE = 5000

// Built from \u escapes so the source stays pure ASCII.
// Control chars U+0000-U+001F and U+007F; when newlines are allowed, tab,
// LF and CR survive. Zero-width and bidi marks always go.
// Matching control characters is the point here.
/* eslint-disable no-control-regex */
const CTRL_NO_NL = new RegExp('[\\u0000-\\u001F\\u007F]', 'g')
const CTRL_KEEP_NL = new RegExp('[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]', 'g')
/* eslint-enable no-control-regex */
const ZERO_WIDTH = new RegExp('[\\u200B-\\u200F\\u202A-\\u202E\\u2060\\uFEFF]', 'g')

export function sanitize(input: string, allowNewlines = false): string {
  const controls = allowNewlines ? CTRL_KEEP_NL : CTRL_NO_NL
  return input.replace(controls, '').replace(ZERO_WIDTH, '')
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type Lead = {
  name: string
  email: string
  message: string
  /** Honeypot. Empty for a person. */
  website: string
}

export type SubmitResult = { via: 'webhook' }

/** Read, trim, cap and sanitise the form fields. Returns null if a required
 *  field is missing or the email does not look like one. */
export function readLead(data: FormData): Lead | null {
  const name = sanitize(String(data.get('name') ?? '').trim()).slice(0, MAX_NAME)
  const email = sanitize(String(data.get('email') ?? '').trim()).slice(0, MAX_EMAIL)
  const message = sanitize(String(data.get('message') ?? '').trim(), true).slice(0, MAX_MESSAGE)
  if (!name || !email || !message || !EMAIL_RE.test(email)) return null
  const website = String(data.get('website') ?? '')
  if (website) return null
  return { name, email, message, website }
}

export class SubmitError extends Error {}

/** Longer than the API route's own webhook timeout, so its answer wins. */
const SUBMIT_TIMEOUT_MS = 15_000

/* One id per message, kept until it is delivered: retrying the same text after
   a lost response reuses the id, so the receiving side can spot the repeat. */
let pending: { content: string; id: string | undefined } | null = null

function submissionId(content: string) {
  // randomUUID is missing on plain-http origins; the id is optional.
  if (pending?.content !== content) pending = { content, id: crypto.randomUUID?.() }
  return pending.id
}

export async function submitLead(lead: Lead): Promise<SubmitResult> {
  const { name, email, message } = lead
  const id = submissionId(JSON.stringify([name, email, message]))
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), SUBMIT_TIMEOUT_MS)
  let res: Response
  let body: { error?: string; success?: boolean } | null
  try {
    res = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, message, submissionId: id }),
      signal: abort.signal,
    })
    body = await res.json().catch(() => null)
  } catch (err) {
    if (abort.signal.aborted) {
      throw new SubmitError('This is taking too long, so I cannot confirm it arrived. Try again, or email me directly.')
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) {
    throw new SubmitError(body?.error || 'Message delivery failed. Please try again later.')
  }
  if (body?.success !== true) {
    throw new SubmitError('The contact service returned an unexpected response.')
  }

  pending = null
  return { via: 'webhook' }
}
