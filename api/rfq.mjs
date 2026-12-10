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

function json(res, data, status = 200) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.end(JSON.stringify(data));
}

function clean(value, limit, multiline = false) {
  if (typeof value !== 'string') return '';
  const content = value.trim().replace(/\r\n?/g, '\n').replace(/\u0000/g, '');
  return (multiline ? content : content.replace(/[\n\t]+/g, ' ')).slice(0, limit);
}

export default async function handler(request, response) {
  if (request.method !== 'POST') return json(response, { error: 'Method not allowed.' }, 405);

  const incomingOrigin = request.headers?.origin;
  if (incomingOrigin) {
    try {
      // Deny form submissions from unrelated browser origins. This is only a
      // partial abuse defense; it is not an authentication mechanism.
      if (new URL(incomingOrigin).host !== String(request.headers?.host || '')) {
        return json(response, { error: 'Invalid request origin.' }, 403);
      }
    } catch {
      return json(response, { error: 'Invalid request origin.' }, 403);
    }
  }

  const contentType = request.headers?.['content-type'] || '';
  if (!contentType.toLowerCase().startsWith('application/json')) {
    return json(response, { error: 'Invalid request format.' }, 415);
  }
  const contentLength = Number(request.headers?.['content-length']);
  if (Number.isFinite(contentLength) && contentLength > 12_000) {
    return json(response, { error: 'Request too large.' }, 413);
  }

  let payload;
  try {
    payload = request.body;
    if (payload === undefined) {
      const chunks = [];
      let bytes = 0;
      for await (const chunk of request) {
        const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += part.length;
        if (bytes > 12_000) throw new Error('Request too large');
        chunks.push(part);
      }
      payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } else if (typeof payload === 'string' || Buffer.isBuffer(payload)) {
      payload = JSON.parse(String(payload));
    }
  } catch {
    return json(response, { error: 'Invalid form data.' }, 400);
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return json(response, { error: 'Invalid form data.' }, 400);
  }
  if (JSON.stringify(payload).length > 12_000) {
    return json(response, { error: 'Request too large.' }, 413);
  }

  // Invisible website field: normal buyers leave it blank, simple bots fill it.
  // Return an uninformative success so a bot receives no hint of detection.
  if (payload.website) return json(response, { ok: true });

  const details = Object.fromEntries(
    Object.entries(FIELD_LIMITS).map(([key, limit]) => [
      key, clean(payload[key], limit, key === 'requirements'),
    ]),
  );
  if (REQUIRED.some((key) => !details[key]) || !emailName(details.email)) {
    return json(response, { error: 'Please complete the required fields and enter a valid email address.' }, 400);
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RFQ_FROM_EMAIL;
  const to = process.env.RFQ_TO_EMAIL || 'sales@metalfoil.us';
  if (!apiKey || !from || !emailName(from) || !emailName(to)) {
    return json(response, { error: 'RFQ email is not configured yet. Please contact our sales team directly.' }, 503);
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
      return json(response, { error: 'Your RFQ could not be sent. Please try again or contact our sales team directly.' }, 502);
    }
    // Resend's 200 OK means the service accepted the message; it does not
    // guarantee delivery to the destination inbox.
    return json(response, { ok: true, message: 'Your RFQ has been submitted to our sales team.' });
  } catch (error) {
    console.error('RFQ email send failed', error instanceof Error ? error.name : 'unknown');
    return json(response, { error: 'Your RFQ could not be sent. Please try again or contact our sales team directly.' }, 502);
  }
}
