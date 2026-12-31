// Builds the quotation exactly as the customer gets it: used by the email and the read-only sent screen
export type QuoteHtmlData = {
  orgName: string;
  reference: string;
  version: number;
  date: string;
  validTill: string;
  customer: { company?: string | null; contact?: string | null; email: string };
  message: string;
  lines: {
    name: string; sku: string; quantity: number; unit: string;
    listPrice: number; discountPercent: number; lineTotal: number;
  }[];
  subtotal: number;
  gstRate: number;
  gstAmount: number;
  grandTotal: number;
};

const esc = (v: unknown) => String(v ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const inr = (n: number) => `₹${Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// email programs ignore stylesheets, so every style is written on the tag
const box = "padding:8px 10px;border:1px solid #ddd";
const cell = (value: string, align = "right") => `<td style="${box};text-align:${align}">${value}</td>`;
// Splits the message at the last "Regards" / "Thanks" line, so the quotation goes above it
export function splitSignOff(message: string): [string, string] {
  const text = message.replace(/\r/g, "");
  const found = [...text.matchAll(/^[ \t]*((best|kind|warm)[ \t]+)?(regards|thanks|thank you|sincerely)[ \t]*[,.!]?[ \t]*$/gim)].pop();
  return found ? [text.slice(0, found.index).trimEnd(), text.slice(found.index).trim()] : [text, ""];
}
export function quoteHtml(d: QuoteHtmlData) {
  const head = ["Item", "SKU", "Qty", "Unit price", "Disc %", "Total"]
    .map((h) => `<th style="${box};background:#f4f4f2;text-align:left">${h}</th>`).join("");

  const rows = d.lines.map((l) => `<tr>${cell(esc(l.name), "left")}${cell(esc(l.sku), "left")}${cell(`${Number(l.quantity)} ${esc(l.unit)}`)}${cell(inr(l.listPrice))}${cell(String(Number(l.discountPercent)))}${cell(inr(l.lineTotal))}</tr>`).join("");

  const totals: [string, number][] = [["Subtotal", d.subtotal], [`GST ${Number(d.gstRate)}%`, d.gstAmount], ["Grand total", d.grandTotal]];
  const foot = totals.map(([label, value]) => `<tr><td colspan="5" style="${box};text-align:right"><b>${label}</b></td>${cell(`<b>${inr(value)}</b>`)}</tr>`).join("");
  const [intro, sign] = splitSignOff(d.message);
  const para = (t: string) => `<p>${esc(t).replace(/\n/g, "<br>")}</p>`;

  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1a1a1a">
${para(intro)}
<p><b>Quotation ${esc(d.reference)}</b>${d.version > 1 ? ` (version ${Number(d.version)})` : ""}</p>
<table style="width:100%;border-collapse:collapse;font-size:13px"><tr>${head}</tr>${rows}${foot}</table>
<p style="color:#666">Valid till ${esc(d.validTill)}.</p>
${sign ? para(sign) : ""}
</div>`;
}