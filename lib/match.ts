// Finds the product for each item of one enquiry
import { db } from "@/lib/db";
import { chooseProducts } from "@/lib/ai";
import { embedProducts, searchProducts } from "@/lib/embed";

const ORG = 1; // until we add login
const SURE = 90;
// The product whose SKU the customer typed. Two different SKUs in one item = not sure, so no answer
async function bySku(text: string) {
    const codes = text.match(/\b\d{8,10}\b/g);
    if (!codes) return null;
    const { rows } = await db.query(
        `select id, sku, name, coalesce(specs->>'text','') as specs, '100' as score
         from products where organization_id=$1 and is_active and sku = any($2)`, [ORG, codes]);
    return rows.length === 1 ? rows[0] as Awaited<ReturnType<typeof searchProducts>>[number] : null;
}
export async function matchEnquiry(enquiryId: string) {
    await embedProducts(); // new or changed products

    // match_confidence is empty = not tried yet
    const { rows: lines } = await db.query(
        `select id, position, customer_text, missing_detail from line_items
         where organization_id=$1 and enquiry_id=$2 and product_id is null and match_confidence is null
         order by position`, [ORG, enquiryId]);
    if (!lines.length) return [];

    const found: Awaited<ReturnType<typeof searchProducts>>[] = [];
    const exact = new Map<number, string>(); // line position -> SKU the customer wrote
    for (const l of lines) {
        const hit = await bySku(l.customer_text);
        if (hit) exact.set(l.position, hit.sku);
        found.push(hit ? [hit] : await searchProducts(l.customer_text));
    }

    // one AI call for the items without an exact SKU
    const ask = lines.map((l, i) => ({
        line: l.position as number, text: l.customer_text as string,
        options: found[i].map(({ sku, name, specs }) => ({ sku, name, specs })),
    })).filter((item) => !exact.has(item.line));
    const answers = ask.length ? await chooseProducts(ask) : [];
    for (const [line, sku] of exact)
        answers.push({ line, options: [{ sku, confidence: 100 }], missing_detail: null });

    const report = [];
    const client = await db.connect();
    try {
        await client.query("begin");
        for (const [i, l] of lines.entries()) {
            const answer = answers.find((a) => a.line === l.position);
            if (!answer) continue; // AI skipped it, try again next run

            // accept only products we offered, best first
            const options = answer.options
                .flatMap((o) => {
                    const product = found[i].find((p) => p.sku === o.sku);
                    return product ? [{ ...product, confidence: Math.min(100, Math.max(0, o.confidence)) }] : [];
                })
                .sort((a, b) => b.confidence - a.confidence);
            const [best, second] = options;

            // the code decides, not the AI
            const matched = !!best && best.confidence >= SURE && !answer.missing_detail
                && !(second && second.confidence >= SURE);

            for (const o of options)
                await client.query(
                    `insert into match_candidates (organization_id, line_item_id, product_id, confidence, found_by)
                                         values ($1,$2,$3,$4,$5) on conflict (line_item_id, product_id) do nothing`,
                    [ORG, l.id, o.id, o.confidence, exact.has(l.position) ? "sku" : "ai"]);

            const question = [l.missing_detail, answer.missing_detail].filter(Boolean).join(" | ") || null;
            await client.query(
                `update line_items set product_id=$2::bigint, match_confidence=$3,
                   missing_detail = case when $2::bigint is null then $4
                                         when quantity is null then 'Quantity not given' end
                 where id=$1`,
                [l.id, matched ? best.id : null, best?.confidence ?? 0, question]);

            report.push({ text: l.customer_text as string, matched, options, question: answer.missing_detail });
        }
        if (report.some((r) => !r.matched))
            await client.query(
                "update enquiries set status='needs_clarification' where id=$1 and status='processed'", [enquiryId]);
        await client.query("commit");
    } catch (err) {
        await client.query("rollback");
        throw err;
    } finally {
        client.release();
    }
    return report;
}