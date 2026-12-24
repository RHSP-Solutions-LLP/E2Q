// Search products by meaning, not by exact words
import { GoogleGenAI } from "@google/genai";
import { db } from "@/lib/db";

const ORG = 1; // until we add login
const MODEL = "gemini-embedding-2";

// Turns each text into 768 numbers
async function embed(texts: string[]) {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
    const res = await ai.models.embedContent({
        model: MODEL,
        contents: texts.map((text) => ({ parts: [{ text }] })), // one result per text
        config: { outputDimensionality: 768 },
    });
    if (res.embeddings?.length !== texts.length) throw new Error("Embedding count does not match");
    return res.embeddings.map((e) => JSON.stringify(e.values));
}

// Fills the numbers for products that don't have them yet (new or changed)
export async function embedProducts() {
    let total = 0;
    while (true) {
        const { rows } = await db.query(
            `select id, name, category, specs->>'text' as specs from products
             where organization_id=$1 and embedding is null order by id limit 50`, [ORG]);
        if (!rows.length) return total;
        const vectors = await embed(rows.map((p) => `title: ${p.name} | text: ${p.category ?? ""}. ${p.specs ?? ""}`));
        for (const [i, p] of rows.entries())
            await db.query("update products set embedding=$2::vector where id=$1", [p.id, vectors[i]]);
        total += rows.length;
    }
}

// The products closest in meaning to what the customer wrote
export async function searchProducts(wanted: string, limit = 5) {
    const [vector] = await embed([`task: search result | query: ${wanted}`]);
    const { rows } = await db.query(
        `select id, sku, name, coalesce(specs->>'text','') as specs, round((1 - (embedding <=> $2::vector))::numeric * 100, 1) as score
         from products where organization_id=$1 and is_active and embedding is not null
         order by embedding <=> $2::vector limit $3`, [ORG, vector, limit]);
    return rows as { id: string; sku: string; name: string; specs: string; score: string }[];
}