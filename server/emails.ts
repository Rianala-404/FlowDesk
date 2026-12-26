import type { AppConfig } from "./env";
import type { Db, Sql } from "./db";

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

interface LayoutOptions {
  preview: string;
  heading: string;
  paragraphs: string[];
  extraHtml?: string;
  buttonLabel?: string;
  buttonUrl?: string;
  footnote?: string;
}

function layout(options: LayoutOptions): string {
  const paragraphs = options.paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#25322b;">${paragraph}</p>`,
    )
    .join("");
  const button =
    options.buttonLabel && options.buttonUrl
      ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0;"><tr><td style="border-radius:10px;background:#1f4d3a;"><a href="${escapeHtml(options.buttonUrl)}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:600;color:#fbfaf7;text-decoration:none;">${escapeHtml(options.buttonLabel)}</a></td></tr></table>`
      : "";
  const footnote = options.footnote
    ? `<p style="margin:18px 0 0;font-size:12px;line-height:1.5;color:#6b756f;">${options.footnote}</p>`
    : "";
  return `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(options.heading)}</title></head>
<body style="margin:0;padding:0;background:#f4f2ec;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(options.preview)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2ec;padding:28px 14px;">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
      <tr><td style="padding:0 6px 16px;font-family:Georgia,'Times New Roman',serif;font-size:22px;font-weight:700;color:#14251d;">FlowDesk</td></tr>
      <tr><td style="background:#fffdf9;border:1px solid #e3ded2;border-radius:16px;padding:28px 26px;">
        <h1 style="margin:0 0 18px;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.25;font-weight:600;color:#14251d;">${escapeHtml(options.heading)}</h1>
        ${paragraphs}
        ${options.extraHtml ?? ""}
        ${button}
        ${footnote}
      </td></tr>
      <tr><td style="padding:16px 6px 0;font-size:12px;line-height:1.5;color:#7a827d;">FlowDesk — gestion des processus internes.</td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

export function verifyEmailTemplate(name: string, url: string): EmailContent {
  const displayName = escapeHtml(name);
  return {
    subject: "Confirmez votre adresse e-mail — FlowDesk",
    text: `Bonjour ${name},\n\nConfirmez votre adresse e-mail pour activer votre espace FlowDesk :\n${url}\n\nCe lien expire dans 24 heures. Si vous n’êtes pas à l’origine de cette inscription, ignorez cet e-mail.`,
    html: layout({
      preview: "Confirmez votre adresse pour activer votre espace FlowDesk.",
      heading: "Bienvenue sur FlowDesk",
      paragraphs: [
        `Bonjour ${displayName},`,
        "Confirmez votre adresse e-mail pour activer votre espace de travail. Le lien reste valable 24 heures.",
        `<a href="${escapeHtml(url)}" style="color:#1f4d3a;word-break:break-all;">${escapeHtml(url)}</a>`,
      ],
      buttonLabel: "Confirmer mon adresse",
      buttonUrl: url,
      footnote:
        "Si vous n’êtes pas à l’origine de cette inscription, ignorez simplement cet e-mail.",
    }),
  };
}

export function resetPasswordTemplate(name: string, url: string): EmailContent {
  return {
    subject: "Réinitialiser votre mot de passe — FlowDesk",
    text: `Bonjour ${name},\n\nVous avez demandé à réinitialiser votre mot de passe FlowDesk :\n${url}\n\nCe lien expire dans une heure. Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.`,
    html: layout({
      preview: "Réinitialisez votre mot de passe FlowDesk.",
      heading: "Réinitialiser votre mot de passe",
      paragraphs: [
        `Bonjour ${escapeHtml(name)},`,
        "Vous avez demandé un nouveau mot de passe. Choisissez-le dans l’heure qui suit.",
        `<a href="${escapeHtml(url)}" style="color:#1f4d3a;word-break:break-all;">${escapeHtml(url)}</a>`,
      ],
      buttonLabel: "Choisir un nouveau mot de passe",
      buttonUrl: url,
      footnote:
        "Si vous n’êtes pas à l’origine de cette demande, votre mot de passe actuel reste inchangé.",
    }),
  };
}

export function invitationTemplate(input: {
  inviteeName: string;
  inviterName: string;
  organizationName: string;
  url: string;
}): EmailContent {
  return {
    subject: `${input.inviterName} vous invite à rejoindre ${input.organizationName} sur FlowDesk`,
    text: `Bonjour ${input.inviteeName},\n\n${input.inviterName} vous invite à rejoindre l’espace ${input.organizationName} sur FlowDesk.\n\nCréez votre accès : ${input.url}\n\nCe lien expire dans 7 jours.`,
    html: layout({
      preview: `Rejoignez ${input.organizationName} sur FlowDesk.`,
      heading: `Rejoignez ${input.organizationName}`,
      paragraphs: [
        `Bonjour ${escapeHtml(input.inviteeName)},`,
        `${escapeHtml(input.inviterName)} vous invite à rejoindre l’espace de travail de <strong>${escapeHtml(input.organizationName)}</strong> sur FlowDesk.`,
        "Créez votre accès pour consulter les processus, soumettre vos demandes et suivre leur validation.",
      ],
      buttonLabel: "Rejoindre l’espace",
      buttonUrl: input.url,
      footnote:
        "Ce lien d’invitation expire dans 7 jours. Si vous n’attendiez pas cette invitation, ignorez cet e-mail.",
    }),
  };
}

export function taskAssignedTemplate(input: {
  assigneeName: string;
  requesterName: string;
  processName: string;
  requestTitle: string;
  reference: string;
  stepLabel: string;
  url: string;
}): EmailContent {
  return {
    subject: `À valider : ${input.requestTitle} (${input.reference})`,
    text: `Bonjour ${input.assigneeName},\n\n${input.requesterName} a soumis une demande « ${input.requestTitle} » (${input.reference}) dans le processus ${input.processName}.\n\nÉtape en attente : ${input.stepLabel}.\n\nOuvrir la demande : ${input.url}`,
    html: layout({
      preview: `${input.requesterName} attend votre validation sur ${input.requestTitle}.`,
      heading: "Une demande attend votre validation",
      paragraphs: [
        `Bonjour ${escapeHtml(input.assigneeName)},`,
        `<strong>${escapeHtml(input.requesterName)}</strong> a soumis « ${escapeHtml(input.requestTitle)} » (${escapeHtml(input.reference)}) dans le processus ${escapeHtml(input.processName)}.`,
        `Étape à traiter : <strong>${escapeHtml(input.stepLabel)}</strong>.`,
      ],
      buttonLabel: "Ouvrir la demande",
      buttonUrl: input.url,
    }),
  };
}

export function requestApprovedTemplate(input: {
  requesterName: string;
  requestTitle: string;
  reference: string;
  processName: string;
  url: string;
}): EmailContent {
  return {
    subject: `Demande approuvée : ${input.requestTitle} (${input.reference})`,
    text: `Bonjour ${input.requesterName},\n\nVotre demande « ${input.requestTitle} » (${input.reference}) dans le processus ${input.processName} a été approuvée.\n\nConsulter la demande : ${input.url}`,
    html: layout({
      preview: `Votre demande ${input.reference} a été approuvée.`,
      heading: "Votre demande est approuvée",
      paragraphs: [
        `Bonjour ${escapeHtml(input.requesterName)},`,
        `Votre demande « ${escapeHtml(input.requestTitle)} » (${escapeHtml(input.reference)}) dans le processus ${escapeHtml(input.processName)} a été approuvée.`,
        "Vous pouvez retrouver les validations et les commentaires dans l’historique de la demande.",
      ],
      buttonLabel: "Voir la demande",
      buttonUrl: input.url,
    }),
  };
}

export function requestRefusedTemplate(input: {
  requesterName: string;
  requestTitle: string;
  reference: string;
  processName: string;
  comment: string;
  url: string;
}): EmailContent {
  const commentBlock = input.comment
    ? `<blockquote style="margin:0 0 14px;padding:10px 14px;border-left:3px solid #b4453b;background:#fbf1ef;font-size:14px;line-height:1.6;color:#4a2723;">${escapeHtml(input.comment)}</blockquote>`
    : "";
  return {
    subject: `Demande refusée : ${input.requestTitle} (${input.reference})`,
    text: `Bonjour ${input.requesterName},\n\nVotre demande « ${input.requestTitle} » (${input.reference}) dans le processus ${input.processName} a été refusée.\n\n${input.comment ? `Motif : ${input.comment}\n\n` : ""}Consulter la demande : ${input.url}`,
    html: layout({
      preview: `Votre demande ${input.reference} a été refusée.`,
      heading: "Votre demande a été refusée",
      paragraphs: [
        `Bonjour ${escapeHtml(input.requesterName)},`,
        `Votre demande « ${escapeHtml(input.requestTitle)} » (${escapeHtml(input.reference)}) dans le processus ${escapeHtml(input.processName)} a été refusée.`,
      ],
      extraHtml: commentBlock || undefined,
      buttonLabel: "Voir la demande",
      buttonUrl: input.url,
    }),
  };
}

export interface EnqueueEmailInput {
  organizationId: string | null;
  skip?: boolean;
  to: string;
  toName?: string;
  content: EmailContent;
}

export async function enqueueEmail(tx: Db, input: EnqueueEmailInput): Promise<void> {
  if (input.skip) return;
  await tx`
    insert into public.email_outbox (organization_id, to_email, to_name, subject, html, text)
    values (
      ${input.organizationId},
      ${input.to},
      ${input.toName ?? null},
      ${input.content.subject},
      ${input.content.html},
      ${input.content.text}
    )
  `;
}

interface OutboxRow {
  id: string;
  to_email: string;
  to_name: string | null;
  subject: string;
  html: string;
  text: string;
  attempts: number;
}

export async function processOutbox(sql: Sql, config: AppConfig): Promise<number> {
  const rows = await sql<OutboxRow[]>`
    select id, to_email, to_name, subject, html, text, attempts
    from public.email_outbox
    where status = 'pending' and next_attempt_at <= now()
    order by created_at asc
    limit 20
  `;
  let processed = 0;
  for (const row of rows) {
    if (config.emailDelivery === "capture") {
      await sql`
        update public.email_outbox
        set status = 'sent', attempts = attempts + 1, provider_message_id = 'capture', sent_at = now()
        where id = ${row.id}
      `;
      processed += 1;
      continue;
    }
    if (!config.brevoApiKey) {
      await sql`
        update public.email_outbox
        set attempts = attempts + 1, last_error = 'Clé API Brevo absente',
            status = case when attempts + 1 >= 10 then 'failed' else 'pending' end,
            next_attempt_at = now() + interval '10 minutes'
        where id = ${row.id}
      `;
      continue;
    }
    try {
      const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": config.brevoApiKey,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          sender: { name: config.emailFromName, email: config.emailFromAddress },
          to: [{ email: row.to_email, name: row.to_name ?? undefined }],
          subject: row.subject,
          htmlContent: row.html,
          textContent: row.text,
        }),
      });
      if (!response.ok) {
        const errorText = (await response.text()).slice(0, 500);
        throw new Error(`Brevo ${response.status} : ${errorText}`);
      }
      const payload = (await response.json().catch(() => ({}))) as { messageId?: string };
      await sql`
        update public.email_outbox
        set status = 'sent', attempts = attempts + 1, provider_message_id = ${payload.messageId ?? null},
            sent_at = now(), last_error = null
        where id = ${row.id}
      `;
      processed += 1;
    } catch (error) {
      const attempts = row.attempts + 1;
      const message = error instanceof Error ? error.message : "Erreur d’envoi inconnue";
      await sql`
        update public.email_outbox
        set attempts = ${attempts},
            last_error = ${message.slice(0, 500)},
            status = ${attempts >= 5 ? "failed" : "pending"},
            next_attempt_at = now() + (${Math.min(attempts * attempts, 60)} * interval '1 minute')
        where id = ${row.id}
      `;
    }
  }
  return processed;
}

export async function processOutboxSafely(sql: Sql, config: AppConfig): Promise<void> {
  try {
    await processOutbox(sql, config);
  } catch (error) {
    console.error(
      "Échec du traitement des e-mails :",
      error instanceof Error ? error.message : error,
    );
  }
}
