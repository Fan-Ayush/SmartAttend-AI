// Local email relay for SmartAttend AI account approvals.
// Runs on YOUR computer only. When a new account is created, the app calls
// http://localhost:8787/notify-account-request and this script sends a real
// approval email to the owner inbox via Gmail SMTP. No third-party service.
//
// Setup:
//   1. In Gmail: enable 2-Step Verification, then create an "App password"
//      (16 characters). https://myaccount.google.com/apppasswords
//   2. Copy scripts/.env.relay.example to scripts/.env.relay and fill it in.
//   3. Run:  npm run relay
//   4. Keep this terminal open while the app is in use.

import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ENV_PATH = join(__dirname, '.env.relay');

function loadEnvFile() {
  const env = {};
  if (!existsSync(ENV_PATH)) return env;
  const text = readFileSync(ENV_PATH, 'utf8');
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    let key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

const env = { ...process.env, ...loadEnvFile() };
const PORT = Number(env.RELAY_PORT || 8787);
const OWNER_EMAIL = env.OWNER_EMAIL || 'smartattendai1006@gmail.com';
const GMAIL_USER = env.GMAIL_USER;
const GMAIL_APP_PASSWORD = env.GMAIL_APP_PASSWORD;

if (!GMAIL_USER || !GMAIL_APP_PASSWORD) {
  console.error(
    '[relay] Missing GMAIL_USER or GMAIL_APP_PASSWORD.\n' +
      'Copy scripts/.env.relay.example to scripts/.env.relay and fill in your Gmail address and app password.'
  );
  process.exit(1);
}

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD },
});

function buildEmail({ email, fullName, role, branch, phone, createdAt, appUrl }) {
  const when = createdAt ? new Date(createdAt).toLocaleString() : '—';
  const subject = `[SmartAttend AI] New ${role || 'account'} request: ${email}`;

  const row = (label, value) =>
    `<tr><td style="padding:8px 12px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;color:#334155;width:150px;">${label}</td><td style="padding:8px 12px;border:1px solid #e2e8f0;color:#0f172a;">${value || '—'}</td></tr>`;

  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:0 auto;padding:24px;color:#0f172a;">
      <h2 style="margin:0 0 6px;">New account approval request</h2>
      <p style="color:#475569;margin:0 0 18px;">A new account was created in SmartAttend AI and is waiting for your approval.</p>
      <table style="border-collapse:collapse;width:100%;">
        ${row('Email', email)}
        ${row('Full name', fullName)}
        ${row('Requested role', role)}
        ${row('Branch', branch)}
        ${row('Phone', phone)}
        ${row('Created at', when)}
      </table>
      <div style="margin-top:22px;padding:14px 16px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;color:#1e40af;">
        <strong>To approve:</strong> sign in to SmartAttend AI as the owner, open
        <strong>Account approvals</strong>, and click <strong>Approve</strong>.
      </div>
      ${appUrl ? `<p style="margin-top:18px;"><a href="${appUrl}" style="background:#2563eb;color:#ffffff;padding:11px 20px;text-decoration:none;border-radius:7px;font-weight:600;">Open SmartAttend AI</a></p>` : ''}
      <p style="margin-top:24px;color:#94a3b8;font-size:12px;">Sent automatically by your local SmartAttend AI email relay.</p>
    </div>`;

  return { subject, html };
}

const server = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== 'POST' || req.url !== '/notify-account-request') {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }

  let body = '';
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', async () => {
    try {
      const data = JSON.parse(body || '{}');
      const { subject, html } = buildEmail(data);

      await transporter.sendMail({
        from: `"SmartAttend AI" <${GMAIL_USER}>`,
        to: OWNER_EMAIL,
        subject,
        html,
      });

      console.log(`[relay] Approval email sent for ${data.email} -> ${OWNER_EMAIL}`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    } catch (error) {
      console.error('[relay] Failed to send email:', error.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
  });
});

server.listen(PORT, () => {
  console.log(`[relay] SmartAttend AI email relay running at http://localhost:${PORT}`);
  console.log(`[relay] Approval emails will be sent to ${OWNER_EMAIL}`);
});
