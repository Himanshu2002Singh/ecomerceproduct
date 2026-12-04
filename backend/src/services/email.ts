import { env } from '../config/env.js';

export function isAuthEmailConfigured() {
  return Boolean(env.RESEND_API_KEY && (env.AUTH_EMAIL_FROM || env.ORDER_EMAIL_FROM));
}

export async function sendPasswordResetEmail(to: string, resetUrl: string) {
  const from = env.AUTH_EMAIL_FROM || env.ORDER_EMAIL_FROM;
  if (!env.RESEND_API_KEY || !from) throw new Error('Password recovery email is not configured.');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from, to: [to], subject: 'Reset your Fab Green Enterprises password',
      html: `<p>We received a request to reset your Fab Green Enterprises account password.</p><p><a href="${resetUrl}">Choose a new password</a></p><p>This link expires in 30 minutes and can only be used once. If you did not request it, you can ignore this email.</p>`,
    }),
  });
  if (!response.ok) throw new Error(`Password recovery email provider returned ${response.status}.`);
}
