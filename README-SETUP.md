# Metal Foil Inc. — Direct-Send RFQ (Version 68)

The existing **Prepare an RFQ** button currently opens Outlook or another local email client. This update changes it to **Send RFQ** and sends the filled-out form as a formatted email through a Vercel serverless function. No customer email client is needed.

## Apply to the current website

1. Save or download your **current Metal Foil Inc. website source** (the GitHub repository), and extract it to a folder containing `index.html`, `script.js`, `styles.css` and `vercel.json`.
2. Copy `apply-rfq-update.mjs` and the new `api/rfq.mjs` folder/file from this ZIP into the website root. Preserve the `api/` folder structure. You can also copy the `tests/` folder if you want to run tests.
3. From that website folder run **`node apply-rfq-update.mjs`** *once*. This edits **only** the existing RFQ submission behavior, the RFQ form text, and the small status CSS. It preserves the map, logo, inventory and all other sections.
4. Commit/upload your website source, including the `api/rfq.mjs` file, to GitHub (`main`). Vercel will deploy the static site plus `/api/rfq` function.

The ZIP contains a **drop-in upgrade for your existing project, not a replacement copy of the whole website**. It is deliberately packaged this way to avoid losing assets and site edits already in GitHub.

## Required email setup (once)

Resend's email API is used for sending. You **must configure it before the form can send real emails**:

1. Set up a sending domain (for example `metalfoilinc.us`) in [Resend's Domains page](https://resend.com/domains). Complete the DNS/domain verification instructions in Resend. This proves you have permission to send from that domain.
2. Create a Resend API key at [resend.com/api-keys](https://resend.com/api-keys).
3. Open your existing **Vercel** project → **Settings → Environment Variables** and set:

   | Name | Example / value | Required? |
   | --- | --- | --- |
   | `RESEND_API_KEY` | Your private API key | **Yes** |
   | `RFQ_FROM_EMAIL` | `rfq@metalfoilinc.us` (must be an address on a verified sender domain) | **Yes** |
   | `RFQ_TO_EMAIL` | `sales@metalfoil.us` | Optional; this is the code default |

4. Add the variables for **Production** (and **Preview** if testing on Vercel previews), then redeploy the project so the function receives them.
5. Submit **one test RFQ** from the deployed site, confirm the on-page success state, and check that the message appears in the configured sales inbox. Check the Resend dashboard and spam folder if necessary.

**Do not put the API key in client-side JavaScript, HTML, a public GitHub file or a ZIP.** Do not use an unverified sender domain.

## What buyers experience

- They fill the existing required fields for Company, Contact Name, Email, Grade, Thickness, Width, Length and Quantity, with optional Phone, Origin/Compliance and Special Requirements.
- They click **Send RFQ**, see a temporary Sending status, and then see success **only when the mail service accepts the request**. The form stays populated if the send fails.
- The email sent to the sales inbox contains all the fields in a readable text format and uses the buyer's email address as the **Reply-To** address. Messages are sent *from your verified domain*, not forged as coming from the buyer.
- The backup **Copy RFQ details** button is retained.

## Security and operational notes

- Submission validates required fields and max lengths on the server and uses a hidden honeypot field to discourage trivial spam; the endpoint restricts browser Origin and size. These protections are helpful but **not a substitute for rate limiting and CAPTCHA** on a high-volume public website. Consider enabling Vercel WAF/rate-limiting rules or adding Turnstile if abuse occurs.
- API keys remain on the server. The browser never sees the Resend secret.
- A provider success response means Resend accepted the email, **not that it reached the sales inbox**. Confirm real inbox delivery in testing.
- The email provider processes submitted RFQ data; handle it under your business privacy policy.
- Resend and Vercel may have usage limits or fees depending on the plan.

## Technical tests

`node --test tests/rfq.test.mjs`

No third-party npm packages are required: the Vercel function uses built-in `fetch` and standard JavaScript. `api/rfq.mjs` is the serverless backend and is automatically routed to `/api/rfq` on Vercel.
