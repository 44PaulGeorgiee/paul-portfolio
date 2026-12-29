type ContactPayload = {
  name?: unknown
  email?: unknown
  message?: unknown
  submissionId?: unknown
}

type ApiRequest = {
  method?: string
  body?: unknown
}

type ApiResponse = {
  status(code: number): ApiResponse
  json(body: unknown): void
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const SUBMISSION_ID_RE = /^[\w-]{8,64}$/

const WEBHOOK_TIMEOUT_MS = 8_000
const MAX_REMEMBERED = 500

/* Deliveries this instance has made or is making, so a repeat of the same
   submission joins the first instead of posting again. Best effort: instances
   do not share memory. The Make scenario is the place for a durable check. */
const deliveries = new Map<string, Promise<void>>()

async function postToWebhook(url: string, payload: string) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`Webhook responded ${res.status}`)
}

function deliver(url: string, payload: string, once: boolean): Promise<void> {
  if (!once) return postToWebhook(url, payload)
  const known = deliveries.get(payload)
  if (known) return known
  const delivery = postToWebhook(url, payload)
  deliveries.set(payload, delivery)
  // A failed delivery must stay retryable.
  delivery.catch(() => deliveries.delete(payload))
  if (deliveries.size > MAX_REMEMBERED) deliveries.delete(deliveries.keys().next().value!)
  return delivery
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  if (request.method !== 'POST') {
    response.status(405).json({ error: 'Method not allowed.' })
    return
  }

  let body: ContactPayload | null
  try {
    // Vercel parses the body on access and throws when it is not valid JSON.
    body = request.body as ContactPayload | null
  } catch {
    response.status(400).json({ error: 'Please check your contact details and try again.' })
    return
  }
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const email = typeof body?.email === 'string' ? body.email.trim() : ''
  const message = typeof body?.message === 'string' ? body.message.trim() : ''

  const submissionId =
    typeof body?.submissionId === 'string' && SUBMISSION_ID_RE.test(body.submissionId)
      ? body.submissionId
      : undefined

  if (!name || !email || !message) {
    response.status(400).json({ error: 'Name, email, and message are required.' })
    return
  }
  if (name.length > 80 || email.length > 254 || message.length > 5000 || !EMAIL_RE.test(email)) {
    response.status(400).json({ error: 'Please check your contact details and try again.' })
    return
  }

  const webhookUrl = process.env.MAKE_WEBHOOK_URL
  if (!webhookUrl) {
    console.error('[contact] MAKE_WEBHOOK_URL is not set')
    response.status(500).json({ error: 'The contact service is not configured.' })
    return
  }

  try {
    await deliver(webhookUrl, JSON.stringify({ name, email, message, submissionId }), !!submissionId)
    response.status(200).json({ success: true })
  } catch (err) {
    // Neither the webhook URL nor the visitor's details belong in the logs.
    const reason = err instanceof Error ? (err.message.startsWith('Webhook responded') ? err.message : err.name) : 'unknown'
    console.error('[contact] delivery failed:', reason)
    response.status(500).json({ error: 'Message delivery failed. Please try again later.' })
  }
}
