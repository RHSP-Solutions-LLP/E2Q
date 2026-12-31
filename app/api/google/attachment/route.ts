// WHAT: Downloads an email attachment (from Gmail or Outlook) and sends it to the browser.
// WHEN: Runs when a user clicks an attachment link (GET /api/google/attachment?message=...&part=...).
// USES: lib/mail.ts (which calls Gmail API or Microsoft Graph API).
// USED BY: app/enquiries/[id]/page.tsx
import { getUser } from "@/lib/auth";
import { savedFile } from "@/lib/storage";
import { NextRequest } from "next/server";
import { mail } from "@/lib/mail";

// MIME types (file format labels) that are safe to preview right inside a browser tab
const viewable = ["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp"];

// Looks up the requested attachment and returns its raw file bytes with safe headers
export async function GET(req: NextRequest) {
    if (!(await getUser())) return Response.json({ error: "Unauthorized" }, { status: 401 });
    const q = req.nextUrl.searchParams;
    const part = q.get("part") ?? "";
    const file = part.startsWith("storage/")
        ? await savedFile(part) // our own copy
        : await (await mail()).getAttachment(q.get("message") ?? "", part); // older emails
    if (!file) return new Response("Not found", { status: 404 });
    const open = viewable.includes(file.type);
    return new Response(new Uint8Array(file.data), {
        headers: {
            // Unknown file types are sent as generic binary data so the browser downloads instead of running them
            "Content-Type": open ? file.type : "application/octet-stream",
            // "inline" opens in the tab; "attachment" forces a file download
            "Content-Disposition": `${open ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
            // Tells the browser not to guess a different file type (security protection)
            "X-Content-Type-Options": "nosniff",
        },
    });
}