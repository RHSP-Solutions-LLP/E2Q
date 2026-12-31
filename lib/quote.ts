// Works out a quotation and saves it. All money maths lives here.
import { cleanEmails } from "@/lib/clarify";
import { db } from "@/lib/db";
import { decide } from "@/lib/decide";
import { isSent } from "@/lib/lock";

const ORG = 1; // until we add login

export type QuoteLine = {
    line_item_id: string; product_id: string; sku: string; name: string; item_type: "manufactured" | "traded";
    quantity: number; unit: string; list_price: number; discount_percent: number; line_total: number;
};

// money is added up in paise (whole numbers), so there are no rounding surprises
const paise = (rupees: number) => Math.round(rupees * 100);

// The numbers for one enquiry. "discounts" holds what the user typed: line item id -> percent
export async function calculate(enquiryId: string, discounts: Record<string, number> = {}, gstTyped?: number) {
    const { rows: [e] } = await db.query(
        `select e.intent, e.customer_id, c.industry, coalesce(c.price_book, o.default_price_book) as price_book
         from enquiries e join organizations o on o.id = e.organization_id
         left join customers c on c.id = e.customer_id
         where e.organization_id=$1 and e.id=$2`, [ORG, enquiryId]);
    if (!e) throw new Error("Enquiry not found");

    // each item with today's price (customer's price book first, else Standard) and any discount rule
    const { rows } = await db.query(
        `select l.id as line_item_id, l.position, l.quantity, l.unit, p.id as product_id, p.sku, p.name, p.item_type,
           (select pp.list_price from product_prices pp
             where pp.product_id = p.id and pp.price_book in ($3, 'Standard')
               and pp.valid_from <= current_date and (pp.valid_until is null or pp.valid_until >= current_date)
             order by (pp.price_book = $3) desc, pp.valid_from desc limit 1) as list_price,
           (select (r.settings ->> 'percent')::numeric from rules r
             where r.organization_id = l.organization_id and r.is_active
               and r.type in ('customer_discount', 'general_discount')
               and (r.customer_id is null or r.customer_id = $4)
               and (r.industry is null or lower(r.industry) = lower($5))
               and (r.product_id is null or r.product_id = p.id)
               and (r.valid_from is null or r.valid_from <= current_date)
               and (r.valid_until is null or r.valid_until >= current_date)
             order by (r.type = 'customer_discount') desc, 1 desc limit 1) as rule_discount
         from line_items l left join products p on p.id = l.product_id
         where l.organization_id=$1 and l.enquiry_id=$2 order by l.position`,
        [ORG, enquiryId, e.price_book, e.customer_id, e.industry]);

    // what stops us from quoting
    const problems: string[] = rows.flatMap((r) =>
        !r.product_id ? [`Item ${r.position}: choose a product`]
            : !r.quantity ? [`Item ${r.position}: add a quantity`]
                : r.list_price === null ? [`Item ${r.position}: ${r.name} has no price`] : []);
    if (!rows.length) problems.push("No items to quote");

    const lines: QuoteLine[] = rows.filter((r) => r.product_id && r.quantity && r.list_price !== null).map((r) => {
        const percent = Math.min(100, Math.max(0, Number(discounts[r.line_item_id] ?? r.rule_discount ?? 0) || 0));
        const total = Math.round(Number(r.quantity) * Number(r.list_price) * (100 - percent) + 1e-6); // in paise
        return {
            line_item_id: r.line_item_id, product_id: r.product_id, sku: r.sku, name: r.name, item_type: r.item_type,
            quantity: Number(r.quantity), unit: r.unit, list_price: Number(r.list_price),
            discount_percent: percent, line_total: total / 100,
        };
    });

    // GST and validity come from the Rulebook's settings
    const { rows: settings } = await db.query(
        `select settings ->> 'limit' as key, (settings ->> 'value')::numeric as value from rules
         where organization_id=$1 and type='business_rule' and is_active`, [ORG]);
    const setting = (key: string) => {
        const found = settings.find((s) => s.key === key);
        if (!found) throw new Error(`Rulebook setting missing: ${key}`);
        return Number(found.value);
    };
    const intent = e.intent ?? "budgetary";
    const gstRate = Math.min(100, Math.max(0, gstTyped ?? setting("gst_rate")));
    const validDays = setting(`valid_days_${intent}`);

    const subtotal = lines.reduce((sum, l) => sum + paise(l.line_total), 0);
    const traded = lines.filter((l) => l.item_type === "traded").reduce((sum, l) => sum + paise(l.line_total), 0);
    const gst = Math.round(subtotal * gstRate / 100);
    const tradedShare = subtotal ? Math.round(traded * 10000 / subtotal) / 100 : 0;

    const approval = await decide(ORG, {
        traded_share: tradedShare, order_value: subtotal / 100, industry: e.industry ?? undefined, intent,
    });

    return {
        lines, problems, validDays, gstRate, tradedShare,
        subtotal: subtotal / 100, gstAmount: gst / 100, grandTotal: (subtotal + gst) / 100,
        needsDirector: approval.needsDirector, reasons: approval.reasons,
    };
}

// everything that, if changed, means an approval no longer counts
const fingerprint = (lines: { line_item_id: string; product_id: string; quantity: unknown; list_price: unknown; discount_percent: unknown }[]) =>
    lines.map((l) => [l.line_item_id, l.product_id, Number(l.quantity), Number(l.list_price), Number(l.discount_percent)].join(":"))
        .sort().join("|");

// The latest quote of an enquiry, with what you typed in it
export async function getDraft(enquiryId: string) {
    const { rows: [quote] } = await db.query(
        "select * from quotes where organization_id=$1 and enquiry_id=$2 order by version desc limit 1", [ORG, enquiryId]);
    if (!quote) return null;
    const { rows: lines } = await db.query("select * from quote_lines where quote_id=$1", [quote.id]);
    const discounts: Record<string, number> =
        Object.fromEntries(lines.map((l) => [l.line_item_id, Number(l.discount_percent)]));
    return { ...quote, lines, discounts, gst: Number(quote.gst_rate) } as {
        gst: number; sent_at: Date | null; valid_until: Date | null; approval_status: Approval;
        message: string | null; cc_email: string | null; lines: QuoteLine[]; discounts: Record<string, number>;
    };
}

export type Approval = "not_needed" | "needed" | "pending" | "approved";

// Where approval stands. A request or approval counts only while the items and prices are unchanged
export function approvalFor(draft: { approval_status: string; lines: QuoteLine[] } | null,
    q: { needsDirector: boolean; lines: QuoteLine[] }): Approval {
    if (!q.needsDirector) return "not_needed";
    const asked = draft?.approval_status === "pending" || draft?.approval_status === "approved";
    return asked && fingerprint(draft.lines) === fingerprint(q.lines) ? draft.approval_status as Approval : "needed";
}

// Saves the draft. A quote that was already sent is kept, and a new version is made
export async function saveQuote(enquiryId: string, discounts: Record<string, number> = {}, message: string | null = null, gst?: number, cc?: string) {
    if (await isSent(enquiryId)) throw new Error("This quotation has already been sent and cannot be changed.");
    const q = await calculate(enquiryId, discounts, gst);
    if (q.problems.length) throw new Error(q.problems.join(". "));

    const client = await db.connect();
    try {
        await client.query("begin");
        await client.query("select id from enquiries where id=$1 for update", [enquiryId]); // one save at a time
        const { rows: [last] } = await client.query(
            "select * from quotes where organization_id=$1 and enquiry_id=$2 order by version desc limit 1", [ORG, enquiryId]);
        const draft = last && !last.sent_at ? last : null;

        const old = draft ? (await client.query("select * from quote_lines where quote_id=$1", [draft.id])).rows : [];
        const approval = approvalFor(draft && { ...draft, lines: old }, q);
        // keep "" when cleared; preserve last version's cc_email when cc was not submitted
        const nextCc = cc !== undefined ? cleanEmails(cc) : (last?.cc_email ?? null);

        const values = [q.validDays, q.gstRate, q.subtotal, q.gstAmount, q.grandTotal, q.tradedShare,
            approval, q.reasons, message, nextCc];
        let id: string;
        if (draft) {
            id = draft.id;
            await client.query(
                `update quotes set valid_days=$2, gst_rate=$3, subtotal=$4, gst_amount=$5, grand_total=$6, traded_share=$7,
                   approval_status=$8, approval_reasons=$9, message=coalesce($10, message), cc_email=$11, updated_at=now()
                 where id=$1`, [id, ...values]);
            await client.query("delete from quote_lines where quote_id=$1", [id]);
        } else {
            ({ rows: [{ id }] } = await client.query(
                `insert into quotes (valid_days, gst_rate, subtotal, gst_amount, grand_total, traded_share,
                   approval_status, approval_reasons, message, cc_email, organization_id, enquiry_id, version)
                 values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
                [...values, ORG, enquiryId, (last?.version ?? 0) + 1]));
        }
        for (const l of q.lines)
            await client.query(
                `insert into quote_lines (organization_id, quote_id, line_item_id, product_id, sku, name, item_type,
                   quantity, unit, list_price, discount_percent, line_total)
                 values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
                [ORG, id, l.line_item_id, l.product_id, l.sku, l.name, l.item_type, l.quantity, l.unit,
                    l.list_price, l.discount_percent, l.line_total]);
        await client.query("commit");
        return { ...q, id, approval };
    } catch (err) {
        await client.query("rollback");
        throw err;
    } finally {
        client.release();
    }
}