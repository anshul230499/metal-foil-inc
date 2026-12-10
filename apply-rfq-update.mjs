/**
 * Apply the direct-send RFQ update to the existing Metal Foil Inc. site.
 * Run once from the site root: node apply-rfq-update.mjs
 *
 * Requires index.html, script.js, styles.css alongside this file.
 * Does not modify the rest of the site or any images/assets.
 */
import fs from 'node:fs';

const paths = ['index.html', 'script.js', 'styles.css'];
for (const path of paths) {
  if (!fs.existsSync(path)) throw new Error(`Missing ${path}. Put this file at the website root and run it there.`);
}
let html = fs.readFileSync('index.html', 'utf8');
let script = fs.readFileSync('script.js', 'utf8');
let styles = fs.readFileSync('styles.css', 'utf8');

if (!html.includes('id="rfqForm"')) throw new Error('RFQ form not found in index.html. No files were changed.');
const startMarker = "const rfqForm = document.querySelector('#rfqForm');";
const endMarker = '// Reveal choreography across the page.';
if (!script.includes(startMarker) || !script.includes(endMarker)) {
  throw new Error('Expected current RFQ JavaScript not found. No files were changed.');
}
const start = script.indexOf(startMarker);
const end = script.indexOf(endMarker, start);
if (end < start) throw new Error('Unexpected JavaScript layout. No files were changed.');

const replacement = String.raw`const rfqForm = document.querySelector('#rfqForm');
rfqForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!rfqForm.reportValidity()) return;

  const button = rfqForm.querySelector('button[type="submit"]');
  const feedback = document.getElementById('rfqFeedback');
  const originalContent = button?.innerHTML;
  const form = new FormData(rfqForm);
  const fields = ['company', 'name', 'email', 'phone', 'grade', 'thickness', 'width', 'length', 'quantity', 'origin', 'requirements', 'website'];
  const details = Object.fromEntries(fields.map(key => [key, String(form.get(key) || '').trim()]));
  const setStatus = (message, state) => {
    if (feedback) {
      feedback.textContent = message;
      feedback.dataset.state = state;
      feedback.setAttribute('role', state === 'error' ? 'alert' : 'status');
    }
  };

  if (button) {
    button.disabled = true;
    button.textContent = 'Sending RFQ…';
  }
  setStatus('Submitting your request…', 'pending');

  try {
    const response = await fetch('/api/rfq', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(details),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) {
      throw new Error(result.error || 'Your RFQ could not be sent. Please try again, or contact sales@metalfoil.us.');
    }
    setStatus('RFQ submitted successfully. Our sales team will review your request.', 'success');
    rfqForm.reset();
  } catch (error) {
    setStatus(error instanceof Error ? error.message : 'Unable to submit your RFQ. Please try again.', 'error');
  } finally {
    if (button) {
      button.disabled = false;
      button.innerHTML = originalContent;
    }
  }
});

`;
script = script.slice(0, start) + replacement + script.slice(end);

// Update only the existing RFQ form content. Retain the rest of the webpage.
html = html.replace(
  /<p>Fill in the details to prepare an RFQ email addressed to <b>sales@metalfoil\.us<\/b>\. Review the draft in your email app before sending\.<\/p>/,
  '<p>Fill in the details and send your RFQ directly to <b>sales@metalfoil.us</b>.</p>'
);
html = html.replace(
  /(<button class="button primary full-button" type="submit">)Prepare an RFQ(\s*<span[^>]*>↗<\/span><\/button>)/,
  '$1Send RFQ$2'
);
html = html.replace(
  /<p class="form-note">This site does not submit or store your form\. Your device will open a draft email addressed to sales@metalfoil\.us\. You can also copy your RFQ details to send them through your preferred email app\.<\/p>/,
  '<p class="form-note">Your request will be emailed directly to our sales team. No Outlook or other email app is required.</p>'
);

if (!html.includes('name="website"')) {
  html = html.replace(
    /(<form class="rfq-form" id="rfqForm">)/,
    '$1\n<label class="rfq-honeypot" aria-hidden="true">Website <input name="website" tabindex="-1" autocomplete="off"/></label>'
  );
}

// Cache-bust existing references after the script change.
html = html.replace(/styles\.css\?v=\d+/g, 'styles.css?v=68');
html = html.replace(/src="script\.js(?:\?v=\d+)?"/g, 'src="script.js?v=68"');
if (!html.includes('Send RFQ') || !html.includes('name="website"') || !script.includes("fetch('/api/rfq'")) {
  throw new Error('RFQ markup not updated as expected. No files were changed.');
}

const cssUpdate = `
/* v68: direct-send RFQ status and invisible anti-spam honeypot. */
body.v34-porcelain .rfq-honeypot {
  position:absolute!important;left:-10000px!important;width:1px!important;
  height:1px!important;overflow:hidden!important;opacity:0!important;pointer-events:none!important;
}
body.v34-porcelain .rfq-feedback[data-state="success"]{color:#1f7654!important;font-weight:500;}
body.v34-porcelain .rfq-feedback[data-state="error"]{color:#b43b2f!important;font-weight:500;}
body.v34-porcelain .rfq-feedback[data-state="pending"]{color:#265b80!important;font-weight:500;}
body.v34-porcelain .rfq-form button[type="submit"]:disabled{opacity:.65;cursor:progress;transform:none!important;}
`;
if (!styles.includes('/* v68: direct-send RFQ status')) styles += cssUpdate;

// All checks passed. Now write the three updated files.
fs.writeFileSync('index.html', html);
fs.writeFileSync('script.js', script);
fs.writeFileSync('styles.css', styles);
console.log('RFQ direct-send update applied to index.html, script.js and styles.css.');
console.log('Vercel backend: api/rfq.mjs. Configure RESEND_API_KEY and RFQ_FROM_EMAIL before going live.');
