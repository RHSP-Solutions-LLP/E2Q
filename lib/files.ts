// Turns any attachment into something the AI can read
//Why part 2 exists

//Picture your website: a customer emails an Excel list of items. You can open it because your laptop has Excel. The AI can't open Excel or Word files. It reads text, PDFs and pictures. So we need a translator between your saved file and the AI.
import mammoth from "mammoth";
import * as XLSX from "xlsx";

export type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

const MEDIA: Record<string, string> = {
    pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
};
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_CHARS = 100_000;

// Returns null when we cannot read the file, so a person can check it
export async function readAttachment(name: string, data: Buffer): Promise<Part[] | null> {
    const ext = name.split(".").pop()!.toLowerCase();
    if (data.length > MAX_BYTES) return null;
    const label = { text: `--- Attachment: ${name} ---` };

    // PDFs (typed or scanned) and pictures go to the AI as they are
    if (MEDIA[ext]) return [label, { inlineData: { mimeType: MEDIA[ext], data: data.toString("base64") } }];

    let text: string;
    if (["xlsx", "xls", "xlsm", "csv"].includes(ext)) {
        const book = XLSX.read(data, ext === "csv" ? { raw: true } : {});
        text = book.SheetNames.map((s) => `Sheet ${s}:\n${XLSX.utils.sheet_to_csv(book.Sheets[s], { blankrows: false })}`).join("\n");
    } else if (ext === "docx") {
        const { value } = await mammoth.convertToHtml({ buffer: data });
        text = value.replace(/<img[^>]*>/g, ""); // HTML keeps the tables; pictures are dropped
    } else if (ext === "txt") {
        text = data.toString("utf8");
    } else return null; // old .doc, zip, CAD drawings and so on

    if (text.length > MAX_CHARS) return null; // never quote from half a file
    return [label, { text }];
}

// Email HTML to plain text, keeping table rows readable
export const htmlToText = (html: string) => html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/(td|th)>/gi, " | ")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/\n\s*\n+/g, "\n").trim();