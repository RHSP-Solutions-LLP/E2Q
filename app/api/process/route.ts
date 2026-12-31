// Runs the AI on enquiries that are waiting
import { getUser, isCron } from "@/lib/auth";
import { processEnquiries } from "@/lib/extract";

export async function GET(req: Request) {
    if (!isCron(req) && !(await getUser()))
        return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (!process.env.GEMINI_API_KEY) return Response.json({ error: "GEMINI_API_KEY is missing" }, { status: 500 });
    return Response.json(await processEnquiries());
}