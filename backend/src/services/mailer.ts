import nodemailer from 'nodemailer';
import { SMTP_URL, MAIL_FROM, NODE_ENV } from '../config.js';

const transporter = SMTP_URL ? nodemailer.createTransport(SMTP_URL) : null;

if (!transporter && NODE_ENV === 'production') {
    console.warn('[mail] SMTP_URL is not set. Invitations, resets, and reminders will not be delivered.');
}

export interface MailMessage {
    to: string;
    subject: string;
    text: string;
    html?: string;
}

/**
 * Sends a message, or logs it when no transport is configured.
 *
 * Falling back to the console keeps invite and reset flows usable in
 * development — the link is still recoverable — without pretending delivery
 * succeeded. Delivery failures never abort the calling request: an invite row
 * exists either way and can be resent.
 */
export async function sendMail(message: MailMessage): Promise<{ delivered: boolean; reason?: string }> {
    if (!transporter) {
        console.log('\n──── mail (not sent: SMTP_URL unset) ────');
        console.log(`to:      ${message.to}`);
        console.log(`subject: ${message.subject}`);
        console.log(message.text);
        console.log('─────────────────────────────────────────\n');
        return { delivered: false, reason: 'SMTP_URL is not configured' };
    }

    try {
        await transporter.sendMail({ from: MAIL_FROM, ...message });
        return { delivered: true };
    } catch (error) {
        const reason = error instanceof Error ? error.message : 'unknown mail error';
        console.error('[mail] delivery failed:', reason);
        return { delivered: false, reason };
    }
}

const shell = (heading: string, body: string, action?: { label: string; url: string }) => `
<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:32px 24px;color:#0B1420">
  <p style="font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#9A6E28;margin:0 0 18px">Verge Academy</p>
  <h1 style="font-size:22px;margin:0 0 14px">${heading}</h1>
  <div style="font-size:15px;line-height:1.6;color:#3C4753">${body}</div>
  ${action ? `<p style="margin:26px 0"><a href="${action.url}" style="background:#0B1420;color:#fff;text-decoration:none;padding:12px 22px;display:inline-block;font-weight:600">${action.label}</a></p>
  <p style="font-size:13px;color:#6A7684;word-break:break-all">Or paste this into your browser:<br>${action.url}</p>` : ''}
  <p style="font-size:12px;color:#8894A1;margin-top:30px;border-top:1px solid #E1E6EB;padding-top:16px">
    Verge Academy is operated by Spade Security Services. A Certificate of Completion documents course completion; it is not a government license or professional certification unless the program expressly states otherwise.
  </p>
</div>`;

export const inviteEmail = (params: { fullName: string; organizationName: string; url: string }): MailMessage => ({
    to: '',
    subject: `${params.organizationName} assigned you compliance training`,
    text: `Hi ${params.fullName},\n\n${params.organizationName} has assigned you required workplace training on Verge Academy.\n\nSet your password and start here:\n${params.url}\n\nThis link works once and expires in 14 days.`,
    html: shell(
        `${params.organizationName} assigned you training`,
        `<p>Hi ${params.fullName},</p><p>You have required workplace training to complete. Set your password to get started — the link works once and expires in 14 days.</p>`,
        { label: 'Set password and start', url: params.url },
    ),
});

export const verifyEmailEmail = (params: { fullName: string; url: string; hours: number }): MailMessage => ({
    to: '',
    subject: 'Confirm your email address',
    text: `Hi ${params.fullName},\n\nConfirm this address to finish setting up your Verge Academy account:\n${params.url}\n\nThe link expires in ${params.hours} hours. If you did not create an account, you can ignore this message.`,
    html: shell(
        'Confirm your email address',
        `<p>Hi ${params.fullName},</p><p>Confirm this address to finish setting up your account. Your training records are issued against it, so it needs to be one you can actually reach.</p><p>The link expires in ${params.hours} hours. If you did not create an account, no action is needed.</p>`,
        { label: 'Confirm email address', url: params.url },
    ),
});

export const passwordResetEmail = (params: { fullName: string; url: string; minutes: number }): MailMessage => ({
    to: '',
    subject: 'Reset your Verge Academy password',
    text: `Hi ${params.fullName},\n\nUse this link to choose a new password:\n${params.url}\n\nIt expires in ${params.minutes} minutes. If you did not request this, you can ignore it.`,
    html: shell(
        'Reset your password',
        `<p>Hi ${params.fullName},</p><p>Choose a new password using the button below. The link expires in ${params.minutes} minutes. If you did not ask for this, no action is needed.</p>`,
        { label: 'Choose a new password', url: params.url },
    ),
});

export const questionAnsweredEmail = (params: { learnerName: string; courseTitle: string; question: string; answer: string; responderName: string; url: string }): MailMessage => ({
    to: '',
    subject: `Your question about ${params.courseTitle} has been answered`,
    text: `Hi ${params.learnerName},\n\n${params.responderName} answered your question about "${params.courseTitle}".\n\nYou asked:\n"${params.question}"\n\nAnswer:\n${params.answer}\n\nSee it here:\n${params.url}`,
    html: shell(
        'Your question has been answered',
        `<p>Hi ${params.learnerName},</p><p><strong>${params.responderName}</strong> answered your question about <strong>${params.courseTitle}</strong>.</p><p style="color:#6A7684">You asked:</p><blockquote style="border-left:3px solid #E1E6EB;margin:8px 0 14px;padding:2px 0 2px 14px">${params.question}</blockquote><p style="color:#6A7684">Answer:</p><blockquote style="border-left:3px solid #9A6E28;margin:8px 0 0;padding:2px 0 2px 14px">${params.answer}</blockquote>`,
        { label: 'Open your training', url: params.url },
    ),
});

export const reminderEmail = (params: { fullName: string; courseTitle: string; url: string; dueAt?: Date | null }): MailMessage => ({
    to: '',
    subject: `Reminder: ${params.courseTitle} is not finished`,
    text: `Hi ${params.fullName},\n\nYour assigned training "${params.courseTitle}" is still incomplete.${params.dueAt ? `\nDue ${params.dueAt.toDateString()}.` : ''}\n\nContinue here:\n${params.url}`,
    html: shell(
        'Your training is still open',
        `<p>Hi ${params.fullName},</p><p><strong>${params.courseTitle}</strong> is assigned to you and not yet complete.${params.dueAt ? ` It is due ${params.dueAt.toDateString()}.` : ''}</p>`,
        { label: 'Continue training', url: params.url },
    ),
});

export const questionRoutedEmail = (params: { contactName: string; learnerName: string; courseTitle: string; question: string; url: string }): MailMessage => ({
    to: '',
    subject: `A question about ${params.courseTitle} needs your answer`,
    text: `Hi ${params.contactName},\n\n${params.learnerName} asked a question during "${params.courseTitle}":\n\n"${params.question}"\n\nAnswer here:\n${params.url}`,
    html: shell(
        'An employee asked a question',
        `<p>Hi ${params.contactName},</p><p>${params.learnerName} asked this during <strong>${params.courseTitle}</strong>:</p><blockquote style="border-left:3px solid #E1E6EB;margin:14px 0;padding:2px 0 2px 14px;color:#3C4753">${params.question}</blockquote><p>SB 553 expects your designated knowledgeable person to respond.</p>`,
        { label: 'Answer this question', url: params.url },
    ),
});
