// Works out and saves a quotation for one enquiry, e.g. quote-test.ts INQ-2026-0058
import { saveQuote } from "../lib/quote";
import { db } from "../lib/db";

async function main() {
    const { rows: [e] } = await db.query("select id from enquiries where reference=$1", [process.argv[2]]);
    if (!e) console.log("No enquiry with that number");
    else {
        const q = await saveQuote(e.id);
        console.table(q.lines.map(({ name, quantity, list_price, discount_percent, line_total }) =>
            ({ name, quantity, list_price, discount_percent, line_total })));
        console.log({
            subtotal: q.subtotal, gst: q.gstAmount, grandTotal: q.grandTotal, validDays: q.validDays,
            tradedShare: q.tradedShare, approval: q.approval, reasons: q.reasons
        });
    }
    await db.end();
}

main().catch((err) => { console.error(err.message); process.exit(1); });