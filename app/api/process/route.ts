// Runs the AI on enquiries that are waiting
import { processEnquiries } from "@/lib/extract";

export async function GET() {
    if (!process.env.GEMINI_API_KEY) return Response.json({ error: "GEMINI_API_KEY is missing" }, { status: 500 });
    return Response.json(await processEnquiries());
}