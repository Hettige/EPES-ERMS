import nodemailer from 'nodemailer';
import { config } from './config.ts';
import { db } from './db.ts';

type Send = (mail: { from: string; to: string; subject: string; text: string; html: string }) => Promise<unknown>;

let send: Send | null = null;
/** Replaced by the tests so that nothing leaves the machine. */
export const setSender = (s: Send) => { send = s; };

function transport(): Send {
  const { host, port, user, password } = config.smtp;
  const smtp = nodemailer.createTransport({ host, port, secure: port === 465, auth: user ? { user, pass: password } : undefined });
  return (mail) => smtp.sendMail(mail);
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const html = (body: string, url: string) => `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #e2e6ec;background:#ffffff">
  <div style="background:#0f1b2d;color:#fff;padding:18px 24px;font-size:18px;border-bottom:4px solid #1d4ed8">EPES &amp; ERMS &middot; Performance and Records</div>
  <div style="padding:24px;color:#111827;font-family:Arial,sans-serif"><p>${escape(body)}</p>
    <p><a href="${escape(url)}" style="background:#1d4ed8;color:#fff;padding:10px 18px;text-decoration:none">Open the system</a></p>
    <p style="color:#5b6472;font-size:12px">You can turn notification emails off under My account.</p></div></div>`;

let busy = false;
/** Sends queued mail, giving up on a message after three attempts. */
export async function processOutbox() {
  if (busy || !config.smtp.host) return;
  busy = true;
  try {
    send ??= transport();
    const queued = await db.all(`SELECT id, to_email AS toEmail, subject, body, link, attempts FROM email_outbox
      WHERE status='queued' ORDER BY id LIMIT 20`);
    for (const m of queued) {
      const url = config.appUrl + m.link;
      try {
        await send({ from: config.smtp.from, to: m.toEmail, subject: m.subject, text: `${m.body}\n\n${url}`, html: html(m.body, url) });
        await db.run(`UPDATE email_outbox SET status='sent', sent_at=NOW(), attempts=attempts+1, error='' WHERE id=?`, [m.id]);
      } catch (e: any) {
        await db.run('UPDATE email_outbox SET attempts=attempts+1, status=?, error=? WHERE id=?',
          [m.attempts >= 2 ? 'failed' : 'queued', String(e.message).slice(0, 300), m.id]);
      }
    }
  } finally {
    busy = false;
  }
}
