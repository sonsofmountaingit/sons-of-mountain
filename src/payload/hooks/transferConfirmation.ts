import type { CollectionAfterChangeHook } from 'payload'
import { afterResponse } from '@/lib/after-response'
import { sendFlow } from '@/lib/email-flows'
import { createEmailLog } from '@/lib/email-logger'
import { resend, FROM } from '@/lib/resend'
import { escapeHtml } from '@/lib/escape-html'

const TRIGGER = 'order_transfer_confirmation'
const SUBJECT = 'Вашата резервация е пренасочена — Sons of Mountains'

// Transactional transfer-confirmation note, consistent with the other Bulgarian
// transactional emails, sent directly when no Email Flow is configured.
function buildTransferHtml(firstName: string, transferNote: string): string {
  const name = escapeHtml(firstName) || 'приключенец'
  const note = escapeHtml(transferNote)
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f5f5f5;font-family:Arial,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:32px 24px;background:#fff">
  <h2 style="margin:0 0 16px 0;font-size:20px;color:#111">Вашата резервация е пренасочена</h2>
  <p style="margin:0 0 12px 0;font-size:14px;color:#333;line-height:1.6">Здравейте, ${name}!</p>
  <p style="margin:0 0 12px 0;font-size:14px;color:#333;line-height:1.6">Вашата поръчка беше пренасочена към нова дата/програма от нашия екип. Ето детайлите на пренасочването:</p>
  <p style="margin:0 0 16px 0;font-size:13px;color:#555;background:#f5f5f5;padding:12px;border-radius:4px;line-height:1.6">${note}</p>
  <p style="margin:0;font-size:14px;color:#333;line-height:1.6">Ако имате въпроси, просто отговорете на този имейл — ние сме тук, за да помогнем.</p>
  <p style="margin:24px 0 0 0;font-size:13px;color:#888">Планирайте следващото си приключение на <a href="https://sonsofmountains.com" style="color:#0a58ca">sonsofmountains.com</a></p>
</div></body></html>`
}

/**
 * Sends a transfer-confirmation email to the order's email whenever the
 * transferNote changed (i.e. an admin item transfer just happened). Never
 * blocks the save: the send runs after the response and failures only log.
 */
export const sendTransferConfirmation: CollectionAfterChangeHook = async ({ doc, previousDoc, operation, req }) => {
  if (operation !== 'update') return doc
  const note = (doc as { transferNote?: string | null }).transferNote
  if (!note || note === (previousDoc as { transferNote?: string | null })?.transferNote) return doc

  const email = doc.email
  const documentId = String(doc.id)

  afterResponse(async () => {
    try {
      const flow = await sendFlow(TRIGGER, { email, firstName: doc.firstName }, {
        orderId: documentId,
        transferNote: note,
      }, req.payload, { skipDuplicateCheck: true })
      if (flow.sent || flow.logId) return

      // No configured flow (or nothing queued): send the transactional note
      // directly through Resend so the customer always gets a confirmation.
      await resend.emails.send({ from: FROM, to: email, subject: SUBJECT, html: buildTransferHtml(doc.firstName ?? '', note) })
      await createEmailLog(req.payload, {
        trigger: TRIGGER,
        recipient: email,
        subject: SUBJECT,
        status: 'sent',
        sentAt: new Date().toISOString(),
        context: { orderId: documentId, transferNote: note },
      })
    } catch (error) {
      await createEmailLog(req.payload, {
        trigger: TRIGGER,
        recipient: email,
        subject: SUBJECT,
        status: 'failed',
        error: error instanceof Error ? error.message : String(error),
        context: { orderId: documentId, transferNote: note },
      }).catch(() => {})
      console.error(`Transfer confirmation email failed for order ${documentId}:`, error)
    }
  })

  return doc
}
