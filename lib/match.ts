// Finds the product for each item of one enquiry
import { db } from "@/lib/db";
import { chooseProducts } from "@/lib/ai";
import { embedProducts, searchProducts } from "@/lib/embed";

const ORG = 1; // until we add login
const SURE = 90;

export async function matchEnquiry(enquiryId: string) {
    await embedProducts(); // new or changed products

    // match_confidence is empty = not tried yet
    const { rows: lines } = await db.query(
        `select id, position, customer_text, missing_detail from line_items
         where organization_id=$1 and enquiry_id=$2 and product_id is null and match_confidence is null
         order by position`, [ORG, enquiryId]);
    if (!lines.length) return [];

    const found: Awaited<ReturnType<typeof searchProducts>>[] = [];
    for (const l of lines) found.push(await searchProducts(l.customer_text));

    // one AI call for the whole enquiry
    const answers = await chooseProducts(lines.map((l, i) => ({
        line: l.position, text: l.customer_text,
        options: found[i].map(({ sku, name, specs }) => ({ sku, name, specs })),
    })));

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
                     values ($1,$2,$3,$4,'ai') on conflict (line_item_id, product_id) do nothing`,
                    [ORG, l.id, o.id, o.confidence]);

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