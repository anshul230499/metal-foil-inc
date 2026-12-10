/**
 * Metal Foil Inc. RFQ email endpoint — Vercel serverless function.
 * POST /api/rfq, application/json
 *
 * Credentials are read only on the server:
 *   RESEND_API_KEY   — API key from Resend
 *   RFQ_FROM_EMAIL  — sender address at a verified Resend sending domain
 *   RFQ_TO_EMAIL    — optional destination; default sales@metalfoil.us
 */
const FIELD_LIMITS = Object.freeze({
  company: 140,
  name: 120,
  email: 254,
  phone: 80,
  grade: 80,
  thickness: 80,
  width: 80,
  length: 80,
  quantity: 100,
  origin: 80,
  requirements: 2500,
});
const REQUIRED = ['company', 'name', 'email', 'grade', 'thickness', 'width', 'length', 'quantity'];
const EMAIL = /^[^\s@\r\n]+@[^\s@\r\n]+\.[^\s@\r\n]+$/;
const emailName = (value) => (typeof value === 'string' && EMAIL.test(value) && value.length <= 254);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function clean(value, limit, multiline = false) {
  if (typeof value !== 'string') return '';
  const content = value.trim().replace(/\r\n?/g, '\n').replace(/\u0000/g, '');
  return (multiline ? content : content.replace(/[\n\t]+/g, ' ')).slice(0, limit);
}

export default async function handler(request) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const incomingOrigin = request.headers.get('origin');
  if (incomingOrigin) {
    try {
      // Deny form submissions from unrelated browser origins. This is only a
      // partial abuse defense; it is not an authentication mechanism.
      if (new URL(incomingOrigin).host !== new URL(request.url).host) {
        return json({ error: 'Invalid request origin.' }, 403);
      }
    } catch {
      return json({ error: 'Invalid request origin.' }, 403);
    }
  }

  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().startsWith('application/json')) {
    return json({ error: 'Invalid request format.' }, 415);
  }
  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > 12_000) {
    return json({ error: 'Request too large.' }, 413);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: 'Invalid form data.' }, 400);
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return json({ error: 'Invalid form data.' }, 400);
  }
  if (JSON.stringify(payload).length > 12_000) {
    return json({ error: 'Request too large.' }, 413);
  }

  // Invisible website field: normal buyers leave it blank, simple bots fill it.
  // Return an uninformative success so a bot receives no hint of detection.
  if (payload.website) return json({ ok: true });

  const details = Object.fromEntries(
    Object.entries(FIELD_LIMITS).map(([key, limit]) => [
      key, clean(payload[key], limit, key === 'requirements'),
    ]),
  );
  if (REQUIRED.some((key) => !details[key]) || !emailName(details.email)) {
    return json({ error: 'Please complete the required fields and enter a valid email address.' }, 400);
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RFQ_FROM_EMAIL;
  const to = process.env.RFQ_TO_EMAIL || 'sales@metalfoil.us';
  if (!apiKey || !from || !emailName(from) || !emailName(to)) {
    return json({ error: 'RFQ email is not configured yet. Please contact our sales team directly.' }, 503);
  }

  const subject = `RFQ - ASTM ${details.grade} - ${details.thickness} x ${details.width} - ${details.company}`.slice(0, 180);
  const textBody = [
    'Metal Foil Inc. — Request for Quotation',
    '',
    `Company: ${details.company}`,
    `Contact Name: ${details.name}`,
    `Email: ${details.email}`,
    `Phone: ${details.phone || 'Not provided'}`,
    '',
    'MATERIAL REQUIREMENTS',
    `ASTM Grade: ${details.grade}`,
    `Thickness: ${details.thickness}`,
    `Width: ${details.width}`,
    `Length: ${details.length}`,
    `Quantity: ${details.quantity}`,
    `Origin / Compliance: ${details.origin || 'No Preference'}`,
    '',
    'END USE / SPECIAL REQUIREMENTS',
    details.requirements || 'Not specified',
    '',
    'Please provide pricing, availability and estimated lead time.',
    '',
    '— Submitted through the Metal Foil Inc. website',
  ].join('\n');

  try {
    const upstream = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: details.email,
        subject,
        text: textBody,
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!upstream.ok) {
      // Don't expose email provider diagnostics or secrets to the browser.
      console.error('RFQ email API returned', upstream.status);
      return json({ error: 'Your RFQ could not be sent. Please try again or contact our sales team directly.' }, 502);
    }
    // Resend's 200 OK means the service accepted the message; it does not
    // guarantee delivery to the destination inbox.
    return json({ ok: true, message: 'Your RFQ has been submitted to our sales team.' });
  } catch (error) {
    console.error('RFQ email send failed', error instanceof Error ? error.name : 'unknown');
    return json({ error: 'Your RFQ could not be sent. Please try again or contact our sales team directly.' }, 502);
  }
}
