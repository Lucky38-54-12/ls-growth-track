import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import MailComposer from "nodemailer/lib/mail-composer";

// "lucky" is lucky@lsgrowth.agency itself, a real Google Workspace mailbox
// (added 2026-12-22) — distinct from "gmail" (GMAIL_USER, actually
// lsgrowthagency.co@gmail.com, the IMAP/drafting account, see lib/email.ts).
// Automated onboarding/recap emails send from this account now so the From
// header actually matches the address Lucky wants them coming from.
export type MailAccount = "gmail" | "zoho" | "lucky";

const ACCOUNTS: Record<MailAccount, { host: string; user: string; pass: string }> = {
  gmail: { host: "imap.gmail.com", user: process.env.GMAIL_USER!, pass: process.env.GMAIL_APP_PASSWORD! },
  zoho: { host: "imap.zoho.com.au", user: process.env.ZOHO_EMAIL_USER!, pass: process.env.ZOHO_EMAIL_APP_PASSWORD! },
  lucky: { host: "imap.gmail.com", user: process.env.LUCKY_EMAIL_USER!, pass: process.env.LUCKY_EMAIL_APP_PASSWORD! },
};

// Gmail and Zoho use different names for the same special folders. Google
// Workspace mail (the "lucky" account) uses the same folder names as plain
// Gmail since it's the same underlying infrastructure.
export const SPECIAL_FOLDERS: Record<MailAccount, { sent: string; trash: string; archive: string; drafts: string }> = {
  gmail: { sent: "[Gmail]/Sent Mail", trash: "[Gmail]/Trash", archive: "[Gmail]/All Mail", drafts: "[Gmail]/Drafts" },
  zoho: { sent: "Sent", trash: "Trash", archive: "Archive", drafts: "Drafts" },
  lucky: { sent: "[Gmail]/Sent Mail", trash: "[Gmail]/Trash", archive: "[Gmail]/All Mail", drafts: "[Gmail]/Drafts" },
};

export interface InboxMessage {
  uid: number;
  messageId: string;
  from: string;
  fromEmail: string;
  to: string;
  subject: string;
  date: string;
  snippet: string;
  seen: boolean;
  hasAttachment: boolean;
}

export interface MessageDetail extends InboxMessage {
  bodyHtml: string;
  bodyText: string;
  to: string;
}

function getClient(account: MailAccount = "gmail") {
  const { host, user, pass } = ACCOUNTS[account];
  return new ImapFlow({
    host,
    port: 993,
    secure: true,
    auth: { user, pass },
    logger: false,
  });
}

// Fetches the most recent messages from any IMAP mailbox (e.g. "INBOX" or "[Gmail]/Sent Mail").
export async function fetchMailbox(mailbox: string, limit = 40, account: MailAccount = "gmail"): Promise<InboxMessage[]> {
  const client = getClient(account);
  const messages: InboxMessage[] = [];

  try {
    await client.connect();
    const info = await client.mailboxOpen(mailbox);
    if (!info || info.exists === 0) return [];

    const start = Math.max(1, info.exists - limit + 1);
    const range = `${start}:${info.exists}`;

    for await (const msg of client.fetch(range, {
      uid: true,
      flags: true,
      envelope: true,
      bodyStructure: true,
    })) {
      const env = msg.envelope;
      const fromAddr = env?.from?.[0];
      const toAddr = env?.to?.[0];
      const hasAttachment = !!(msg.bodyStructure && JSON.stringify(msg.bodyStructure).includes('"attachment"'));
      messages.push({
        uid: msg.uid,
        messageId: env?.messageId || String(msg.uid),
        from: fromAddr?.name || fromAddr?.address || "",
        fromEmail: fromAddr?.address?.toLowerCase() || "",
        to: toAddr?.address?.toLowerCase() || "",
        subject: env?.subject || "(No subject)",
        date: env?.date ? new Date(env.date).toISOString() : new Date().toISOString(),
        snippet: "",
        seen: msg.flags?.has("\\Seen") ?? false,
        hasAttachment,
      });
    }

    messages.reverse(); // newest first
  } finally {
    await client.logout().catch(() => {});
  }

  return messages;
}

// Fetches every inbox message received on or after `since`, regardless of how
// many that is (fetchMailbox above is capped by sequence-number `limit`).
export async function fetchMailboxSince(mailbox: string, since: Date, account: MailAccount = "gmail"): Promise<InboxMessage[]> {
  const client = getClient(account);
  const messages: InboxMessage[] = [];

  try {
    await client.connect();
    const info = await client.mailboxOpen(mailbox);
    if (!info || info.exists === 0) return [];

    const uids = await client.search({ since }, { uid: true });
    if (!uids || uids.length === 0) return [];

    for await (const msg of client.fetch(uids, {
      uid: true,
      flags: true,
      envelope: true,
      bodyStructure: true,
    }, { uid: true })) {
      const env = msg.envelope;
      const fromAddr = env?.from?.[0];
      const toAddr = env?.to?.[0];
      const hasAttachment = !!(msg.bodyStructure && JSON.stringify(msg.bodyStructure).includes('"attachment"'));
      messages.push({
        uid: msg.uid,
        messageId: env?.messageId || String(msg.uid),
        from: fromAddr?.name || fromAddr?.address || "",
        fromEmail: fromAddr?.address?.toLowerCase() || "",
        to: toAddr?.address?.toLowerCase() || "",
        subject: env?.subject || "(No subject)",
        date: env?.date ? new Date(env.date).toISOString() : new Date().toISOString(),
        snippet: "",
        seen: msg.flags?.has("\\Seen") ?? false,
        hasAttachment,
      });
    }

    messages.reverse(); // newest first
  } finally {
    await client.logout().catch(() => {});
  }

  return messages;
}

// Searches inbox for messages from a specific email address, newest first.
export async function searchInboxByFrom(fromEmail: string, account: MailAccount = "gmail"): Promise<InboxMessage[]> {
  const client = getClient(account);
  const messages: InboxMessage[] = [];
  try {
    await client.connect();
    const info = await client.mailboxOpen("INBOX");
    if (!info || info.exists === 0) return [];
    const uids = await client.search({ from: fromEmail }, { uid: true });
    if (!uids || uids.length === 0) return [];
    for await (const msg of client.fetch(uids, { uid: true, flags: true, envelope: true }, { uid: true })) {
      const env = msg.envelope;
      const fromAddr = env?.from?.[0];
      const toAddr = env?.to?.[0];
      messages.push({
        uid: msg.uid,
        messageId: env?.messageId || String(msg.uid),
        from: fromAddr?.name || fromAddr?.address || "",
        fromEmail: fromAddr?.address?.toLowerCase() || "",
        to: toAddr?.address?.toLowerCase() || "",
        subject: env?.subject || "(No subject)",
        date: env?.date ? new Date(env.date).toISOString() : new Date().toISOString(),
        snippet: "",
        seen: msg.flags?.has("\\Seen") ?? false,
        hasAttachment: false,
      });
    }
    messages.reverse();
  } finally {
    await client.logout().catch(() => {});
  }
  return messages;
}

// Searches inbox by subject keyword, newest first. Unlike fetchMessageDetail,
// this never marks anything as read — it only fetches envelope data, so it's
// safe to call from a passive "ask the brain" query without mutating
// Lucky's real inbox unread state.
export async function searchInboxByKeyword(query: string, account: MailAccount = "gmail"): Promise<InboxMessage[]> {
  const client = getClient(account);
  const messages: InboxMessage[] = [];
  try {
    await client.connect();
    const info = await client.mailboxOpen("INBOX");
    if (!info || info.exists === 0) return [];
    const uids = await client.search({ subject: query }, { uid: true });
    if (!uids || uids.length === 0) return [];
    for await (const msg of client.fetch(uids, { uid: true, flags: true, envelope: true }, { uid: true })) {
      const env = msg.envelope;
      const fromAddr = env?.from?.[0];
      const toAddr = env?.to?.[0];
      messages.push({
        uid: msg.uid,
        messageId: env?.messageId || String(msg.uid),
        from: fromAddr?.name || fromAddr?.address || "",
        fromEmail: fromAddr?.address?.toLowerCase() || "",
        to: toAddr?.address?.toLowerCase() || "",
        subject: env?.subject || "(No subject)",
        date: env?.date ? new Date(env.date).toISOString() : new Date().toISOString(),
        snippet: "",
        seen: msg.flags?.has("\\Seen") ?? false,
        hasAttachment: false,
      });
    }
    messages.reverse();
  } finally {
    await client.logout().catch(() => {});
  }
  return messages;
}

export async function archiveMessage(uid: number, account: MailAccount = "gmail"): Promise<void> {
  const client = getClient(account);
  try {
    await client.connect();
    await client.mailboxOpen("INBOX");
    await client.messageMove(String(uid), SPECIAL_FOLDERS[account].archive, { uid: true });
  } finally {
    await client.logout().catch(() => {});
  }
}

export async function trashMessage(uid: number, mailbox = "INBOX", account: MailAccount = "gmail"): Promise<void> {
  const client = getClient(account);
  const box = mailbox === "sent" ? SPECIAL_FOLDERS[account].sent : "INBOX";
  try {
    await client.connect();
    await client.mailboxOpen(box);
    await client.messageMove(String(uid), SPECIAL_FOLDERS[account].trash, { uid: true });
  } finally {
    await client.logout().catch(() => {});
  }
}

export async function markAsUnread(uid: number, mailbox = "INBOX", account: MailAccount = "gmail"): Promise<void> {
  const client = getClient(account);
  const box = mailbox === "sent" ? SPECIAL_FOLDERS[account].sent : "INBOX";
  try {
    await client.connect();
    await client.mailboxOpen(box);
    await client.messageFlagsRemove(String(uid), ["\\Seen"], { uid: true });
  } finally {
    await client.logout().catch(() => {});
  }
}

// Puts a message straight into the Gmail/Zoho Drafts folder instead of
// sending it — built via nodemailer's MailComposer (raw MIME, no transport)
// then IMAP-APPENDed with the \Draft flag. Used by automations that should
// leave something ready for Lucky to review and send himself (see
// feedback_brain_approval_gate memory) rather than ever sending on their
// own — the existing IMAP app-password auth already in this file is enough,
// no separate Gmail-API OAuth scope needed.
export async function draftMessage(opts: {
  to: string; subject: string; body: string; account?: MailAccount;
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
}): Promise<void> {
  const account = opts.account || "gmail";
  const { user } = ACCOUNTS[account];
  const composer = new MailComposer({
    from: user,
    to: opts.to,
    subject: opts.subject,
    text: opts.body,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.6;white-space:pre-wrap">${opts.body}</div>`,
    attachments: opts.attachments,
  });
  const raw: Buffer = await new Promise((resolve, reject) => {
    composer.compile().build((err, message) => (err ? reject(err) : resolve(message)));
  });

  const client = getClient(account);
  try {
    await client.connect();
    await client.append(SPECIAL_FOLDERS[account].drafts, raw, ["\\Draft"]);
  } finally {
    await client.logout().catch(() => {});
  }
}

// Fetches full content of a single message by UID from the given mailbox.
export async function fetchMessageDetail(uid: number, mailbox = "INBOX", account: MailAccount = "gmail"): Promise<MessageDetail> {
  const client = getClient(account);

  try {
    await client.connect();
    await client.mailboxOpen(mailbox);

    // Fetch by UID — pass { uid: true } as the third arg so imapflow treats the range as UIDs
    let raw: Buffer = Buffer.alloc(0);
    for await (const msg of client.fetch(String(uid), { uid: true, source: true }, { uid: true })) {
      if (msg.source) raw = Buffer.from(msg.source);
    }

    if (raw.length === 0) throw new Error("Message not found");

    // Mark as read (inbox only; no need to mark sent mail as read)
    if (mailbox === "INBOX") {
      await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true }).catch(() => {});
    }

    const parsed = await simpleParser(raw);
    const fromAddr = parsed.from?.value?.[0];
    const toVal = parsed.to;
    const toAddr = toVal && !Array.isArray(toVal) ? toVal.value?.[0] : Array.isArray(toVal) ? toVal[0]?.value?.[0] : undefined;

    let bodyHtml = (parsed.html || "").toString();
    if (bodyHtml) {
      // Sandbox external content — strip scripts, remove tracking pixels, rewrite external links to open in new tab
      bodyHtml = bodyHtml
        .replace(/<script[\s\S]*?<\/script>/gi, "")
        .replace(/<img[^>]+src=["'][^"']*track[^"']*["'][^>]*>/gi, "")
        .replace(/(<a\s)/gi, '$1target="_blank" rel="noopener noreferrer" ');
    }

    const bodyText = parsed.text || "";
    const snippet = bodyText.replace(/\s+/g, " ").trim().slice(0, 200);

    return {
      uid,
      messageId: parsed.messageId || String(uid),
      from: fromAddr?.name || fromAddr?.address || "",
      fromEmail: fromAddr?.address?.toLowerCase() || "",
      to: toAddr?.address || "",
      subject: parsed.subject || "(No subject)",
      date: parsed.date?.toISOString() || new Date().toISOString(),
      snippet,
      seen: true,
      hasAttachment: (parsed.attachments || []).length > 0,
      bodyHtml,
      bodyText,
    };
  } finally {
    await client.logout().catch(() => {});
  }
}
