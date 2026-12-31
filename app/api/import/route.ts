// Receives an Excel file from the upload screen
import { getUser } from "@/lib/auth";
import { canManageSettings } from "@/lib/permissions";
import { importFile, type Kind } from "@/lib/import";

export async function POST(request: Request) {
    const user = await getUser();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (!canManageSettings(user.role)) return Response.json({ error: "Forbidden" }, { status: 403 });
    const form = await request.formData();
    const kind = String(form.get("kind"));
    const file = form.get("file");
    if (!["products", "pricing", "customers"].includes(kind) || !(file instanceof File))
        return Response.json({ error: "Choose a file" }, { status: 400 });
    if (file.size > 5 * 1024 * 1024) return Response.json({ error: "File is larger than 5 MB" }, { status: 400 });

    try {
        return Response.json(await importFile(kind as Kind, file.name, Buffer.from(await file.arrayBuffer())));
    } catch (err) {
        console.error(err);
        return Response.json({ error: (err as Error).message }, { status: 400 });
    }
}