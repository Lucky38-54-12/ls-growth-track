import { google } from "googleapis";
import { getLuckyGoogleAuthedClient } from "@/lib/luckyGoogleAuth";
import { createSupabaseClient } from "@/lib/supabase";
import { notifySlack } from "@/lib/slackNotify";
import { reportAutomationStatus } from "@/lib/automationStatus";
import { draftMessage } from "@/lib/gmail";

type SupabaseClient = ReturnType<typeof createSupabaseClient>;

const APP_URL = process.env.APP_URL || "https://app.lsgrowth.agency";
// Compact (23KB) copy of the full letterhead logo (public/agreement-assets/logo.png,
// ~900KB) — the full-size file makes every generated invoice doc/PDF
// needlessly huge (~1MB) for an image that only ever renders at 90pt. Lives
// in the same already-public /agreement-assets path so it needs no new
// middleware.ts entry (see PUBLIC_PATHS).
const LOGO_URL = `${APP_URL}/agreement-assets/logo-small.png`;
// Was previously falling back to GOOGLE_DRIVE_FOLDER_ID (a shared env var
// also used by cold-call sheet triage) or a hardcoded ID that no longer
// resolves in production ("File not found") — switched to Lucky's general
// "L&S Growth Agency" Drive folder, confirmed reachable, so this stops
// depending on another feature's env var entirely.
const INVOICE_FOLDER_ID = "1iimwgOLjw9mQeAWQgusn9jSTiAKjgZMH";
const ACCOUNT_NUMBER = "12-3153-0167681-50"; // see reference_invoice_bank_account memory

type InvoiceTone = "overdue" | "simple";

function nzTodayISODate(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());
}

function formatNZDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-NZ", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

interface InvoiceClient {
  id: string;
  name: string;
  contact_name: string | null;
  email: string | null;
  monthly_fee: number | null;
  next_payment_due_date: string | null;
  last_invoice_drafted_due_date: string | null;
  status: string | null;
}

async function createInvoiceDoc(client: InvoiceClient): Promise<{ docId: string; url: string }> {
  const auth = await getLuckyGoogleAuthedClient();
  const docs = google.docs({ version: "v1", auth });
  const drive = google.drive({ version: "v3", auth });

  const folderId = INVOICE_FOLDER_ID;
  const created = await drive.files.create({
    requestBody: { name: `${client.name} Invoice - ${nzTodayISODate()}`, mimeType: "application/vnd.google-apps.document", parents: [folderId] },
    fields: "id",
    supportsAllDrives: true,
  });
  const docId = created.data.id!;

  // Logo first, centered — same two-step pattern as
  // createDocFromMarkedTextWithPhotos in lib/googleDocs.ts (the image's
  // inserted height needs to land before the body text's insert index is known).
  await docs.documents.batchUpdate({
    documentId: docId,
    requestBody: {
      requests: [
        { insertInlineImage: { location: { index: 1 }, uri: LOGO_URL, objectSize: { height: { magnitude: 90, unit: "PT" }, width: { magnitude: 90, unit: "PT" } } } },
        { insertText: { location: { index: 2 }, text: "\n\n" } },
        { updateParagraphStyle: { range: { startIndex: 1, endIndex: 2 }, paragraphStyle: { alignment: "CENTER" }, fields: "alignment" } },
      ],
    },
  });

  const afterLogo = await docs.documents.get({ documentId: docId, fields: "body.content" });
  const logoContent = afterLogo.data.body?.content || [];
  const insertAt = Math.max(1, (logoContent.length ? logoContent[logoContent.length - 1].endIndex || 1 : 1) - 1);

  const amount = (client.monthly_fee || 0).toLocaleString("en-NZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const invoiceDate = formatNZDate(nzTodayISODate());
  const dueDate = client.next_payment_due_date ? formatNZDate(client.next_payment_due_date) : invoiceDate;

  // "label" bolds only the "Word:" prefix up to and including the first
  // colon, matching the PDF's inline "**Payment Method:** Bank Transfer"
  // style, rather than bolding the whole line.
  type LineStyle = "heading" | "section" | "label" | "plain" | "divider";
  const lines: [string, LineStyle][] = [
    ["INVOICE", "heading"],
    [`Invoice Date: ${invoiceDate}`, "label"],
    [`Due Date: ${dueDate}`, "label"],
    ["", "divider"],
    ["From", "section"],
    ["Lucky", "plain"],
    ["LS Growth", "plain"],
    ["Email: Lucky@lsgrowth.agency", "plain"],
    ["Phone: 021 028 20190", "plain"],
    ["", "divider"],
    ["To", "section"],
    ["", "plain"],
    [client.contact_name || client.name, "plain"],
    [client.name, "plain"],
    ["", "divider"],
    ["Description of Services", "section"],
    [`Meta Ads Management – $${amount}`, "plain"],
    ["", "plain"],
    ["", "divider"],
    ["Summary", "section"],
    [`Subtotal: $${amount}`, "label"],
    [`Total Due: $${amount} NZD`, "label"],
    ["", "divider"],
    ["Payment Method: Bank Transfer", "label"],
    ["Account Name: Lucky", "label"],
    [`Account Number: ${ACCOUNT_NUMBER}`, "label"],
    ["Payment Status: Unpaid", "label"],
    ["", "divider"],
    ["Notes", "section"],
    ["Thank you for choosing LS Growth.", "plain"],
  ];

  let plainText = "";
  const headingRanges: { start: number; end: number }[] = [];
  const sectionRanges: { start: number; end: number }[] = [];
  const labelRanges: { start: number; end: number }[] = [];
  const dividerRanges: { start: number; end: number }[] = [];
  for (const [text, style] of lines) {
    const start = plainText.length;
    plainText += text + "\n";
    const end = plainText.length - 1;
    if (style === "heading") headingRanges.push({ start, end });
    else if (style === "section") sectionRanges.push({ start, end });
    else if (style === "label") labelRanges.push({ start, end: start + (text.indexOf(":") + 1 || text.length) });
    else if (style === "divider") dividerRanges.push({ start, end: start + 1 });
  }
  // "Total Due: $X NZD" bolds the trailing "NZD" too, matching the PDF.
  const totalDueLine = lines.find(([text]) => text.startsWith("Total Due:"));
  let totalDueNzdRange: { start: number; end: number } | null = null;
  if (totalDueLine) {
    const lineStart = plainText.indexOf(totalDueLine[0]);
    const nzdOffset = totalDueLine[0].lastIndexOf("NZD");
    totalDueNzdRange = { start: lineStart + nzdOffset, end: lineStart + nzdOffset + 3 };
  }

  const requests: object[] = [{ insertText: { location: { index: insertAt }, text: plainText } }];
  for (const r of headingRanges) {
    requests.push({
      updateTextStyle: { range: { startIndex: insertAt + r.start, endIndex: insertAt + r.end }, textStyle: { bold: true, fontSize: { magnitude: 18, unit: "PT" } }, fields: "bold,fontSize" },
    });
  }
  for (const r of [...sectionRanges, ...labelRanges]) {
    requests.push({ updateTextStyle: { range: { startIndex: insertAt + r.start, endIndex: insertAt + r.end }, textStyle: { bold: true }, fields: "bold" } });
  }
  if (totalDueNzdRange) {
    requests.push({ updateTextStyle: { range: { startIndex: insertAt + totalDueNzdRange.start, endIndex: insertAt + totalDueNzdRange.end }, textStyle: { bold: true }, fields: "bold" } });
  }
  // Each divider is a blank paragraph with a bottom border — the closest the
  // Docs API gets to the horizontal rules separating sections in the PDF
  // (there's no insertHorizontalRule request in the v1 API).
  for (const r of dividerRanges) {
    requests.push({
      updateParagraphStyle: {
        range: { startIndex: insertAt + r.start, endIndex: insertAt + r.end },
        paragraphStyle: {
          borderBottom: {
            width: { magnitude: 1, unit: "PT" },
            padding: { magnitude: 8, unit: "PT" },
            dashStyle: "SOLID",
            color: { color: { rgbColor: { red: 0.8, green: 0.8, blue: 0.8 } } },
          },
        },
        fields: "borderBottom",
      },
    });
  }

  await docs.documents.batchUpdate({ documentId: docId, requestBody: { requests } });

  return { docId, url: `https://docs.google.com/document/d/${docId}/edit` };
}

async function exportDocAsPdf(docId: string): Promise<Buffer> {
  const auth = await getLuckyGoogleAuthedClient();
  const drive = google.drive({ version: "v3", auth });
  const res = await drive.files.export({ fileId: docId, mimeType: "application/pdf" }, { responseType: "arraybuffer" });
  return Buffer.from(res.data as ArrayBuffer);
}

// Tone rule (per Lucky, 2026-11-17): an ongoing monthly retainer that's
// gone past its due date gets chased ("payment is overdue"); a client whose
// engagement has ended (paused/wrapped up), OR an active client whose
// invoice is only just due today (not yet late), gets a plain handoff with
// no chasing language. Previously this only checked `status`, which marked
// every active client's invoice "overdue" even when generated right on (or
// ahead of) its due date — fixed 2026-12-13.
function toneFor(client: InvoiceClient): InvoiceTone {
  if (client.status !== "active") return "simple";
  const today = nzTodayISODate();
  return client.next_payment_due_date && client.next_payment_due_date < today ? "overdue" : "simple";
}

// Shared by both the daily due-date-gated automation and the manual
// "generate now" trigger — creates the doc, exports/drafts the PDF email,
// and updates the client row. The due date used on the doc and in the email
// is always client.next_payment_due_date, whatever it's currently set to,
// so a manual early generation still shows the real due date, not today.
async function generateAndDraftInvoice(sb: SupabaseClient, client: InvoiceClient): Promise<{ url: string; draftedEmail: boolean }> {
  const { docId, url } = await createInvoiceDoc(client);

  let draftedEmail = false;
  if (client.email) {
    try {
      const pdf = await exportDocAsPdf(docId);
      const dueDate = client.next_payment_due_date ? formatNZDate(client.next_payment_due_date) : formatNZDate(nzTodayISODate());
      const { subject, body } = buildInvoiceEmail({ contactName: client.contact_name || client.name, dueDate, tone: toneFor(client) });
      await draftMessage({
        to: client.email,
        subject,
        body,
        attachments: [{ filename: `${client.name} Invoice.pdf`, content: pdf, contentType: "application/pdf" }],
      });
      draftedEmail = true;
    } catch (e) {
      // Doc still generated and visible on /dashboard/payments even if
      // the PDF export/drafting failed (e.g. client has no usable email
      // on file) — don't lose the invoice itself over this.
      console.error(`invoice automation: draft email failed for ${client.name}`, e instanceof Error ? e.message : e);
    }
  }

  await sb
    .from("lq_clients")
    .update({ pending_invoice_doc_url: url, pending_invoice_tone: toneFor(client), last_invoice_drafted_due_date: client.next_payment_due_date })
    .eq("id", client.id);

  return { url, draftedEmail };
}

// Runs daily from daily-maintenance. For each client whose payment is due
// or overdue, generates the invoice doc at most once per due cycle (tracked
// via last_invoice_drafted_due_date, not just "once per day" — an overdue
// invoice must not regenerate every single day it stays unpaid) and leaves
// it queued on pending_invoice_doc_url for Lucky to review and send himself
// from /dashboard/payments. Never sends anything itself — see
// feedback_brain_approval_gate memory.
export async function generateInvoicesIfDue(sb: SupabaseClient): Promise<{ generated: number }> {
  const today = nzTodayISODate();
  const { data: clients } = await sb
    .from("lq_clients")
    .select("id, name, contact_name, email, monthly_fee, next_payment_due_date, last_invoice_drafted_due_date, status")
    .not("next_payment_due_date", "is", null)
    .not("monthly_fee", "is", null)
    .lte("next_payment_due_date", today);

  const due = (clients || []) as InvoiceClient[];
  const toGenerate = due.filter((c) => c.last_invoice_drafted_due_date !== c.next_payment_due_date);

  const generated: { name: string; url: string; draftedEmail: boolean }[] = [];
  for (const client of toGenerate) {
    try {
      const { url, draftedEmail } = await generateAndDraftInvoice(sb, client);
      generated.push({ name: client.name, url, draftedEmail });
    } catch (e) {
      // reportAutomationStatus is an update-only no-op until a row for this
      // slug exists, so this console.error is the only thing that actually
      // surfaces a doc-generation failure anywhere.
      console.error(`invoice automation: doc generation failed for ${client.name}`, e instanceof Error ? e.stack || e.message : e);
      await reportAutomationStatus(sb, "invoice-automation", "error", `Invoice generation failed for ${client.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (generated.length > 0) {
    await notifySlack(
      `🧾 Generated ${generated.length} invoice(s) — a ready-to-send draft is sitting in Gmail Drafts for each one, double check and send yourself:\n` +
      generated.map((g) => `• ${g.name}${g.draftedEmail ? "" : " (doc only, no draft — check their email on file)"}`).join("\n")
    );
    await reportAutomationStatus(sb, "invoice-automation", "ok", `Generated ${generated.length} invoice(s)`);
  }

  return { generated: generated.length };
}

// Manual trigger from /command/payments — generates an invoice right now
// for one client regardless of whether its due date has arrived yet, using
// whatever next_payment_due_date is currently set on the row (so the doc
// and email always show the real due date, not "today").
export async function generateInvoiceNow(sb: SupabaseClient, clientId: string): Promise<{ url: string; draftedEmail: boolean }> {
  const { data: client } = await sb
    .from("lq_clients")
    .select("id, name, contact_name, email, monthly_fee, next_payment_due_date, last_invoice_drafted_due_date, status")
    .eq("id", clientId)
    .single();
  if (!client) throw new Error("Client not found");
  return generateAndDraftInvoice(sb, client as InvoiceClient);
}

// Short and plain (see writing-style.md) — just flags the invoice is up and
// when it's due, doesn't repeat the amount/bank details already on the doc
// itself. "overdue" nudges a bit harder since it's already past the due
// date; "simple" is for a client whose engagement has ended, no chasing.
function buildInvoiceEmail(opts: { contactName: string; dueDate: string; tone: InvoiceTone }): { subject: string; body: string } {
  const greeting = `Hi ${opts.contactName},`;
  if (opts.tone === "overdue") {
    return {
      subject: "invoice's overdue",
      body: `${greeting}\n\nInvoice's attached, was due ${opts.dueDate}.\n\nCheers,\nLucky`,
    };
  }
  return {
    subject: "this month's invoice",
    body: `${greeting}\n\nThis month's invoice is attached, due ${opts.dueDate}.\n\nCheers,\nLucky`,
  };
}
