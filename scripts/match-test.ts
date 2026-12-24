import { matchEnquiry } from "../lib/match";
import { db } from "../lib/db";

async function main() {
    // newest enquiry that still has items to match
    const { rows: [e] } = await db.query(
        `select e.id, e.reference, e.subject from enquiries e
         where exists (select 1 from line_items l where l.enquiry_id=e.id
                       and l.product_id is null and l.match_confidence is null)
         order by e.id desc limit 1`);
    if (!e) console.log("No enquiry has items waiting to be matched.");
    else {
        console.log(`${e.reference}: ${e.subject}`);
        for (const r of await matchEnquiry(e.id)) {
            console.log(`\n${r.text}\n  ${r.matched ? "MATCHED" : r.options.length ? "PERSON CHOOSES" : "NO PRODUCT FOUND"}`);
            for (const o of r.options) console.log(`  ${o.confidence}%  ${o.sku}  ${o.name}`);
            if (r.question) console.log(`  Ask: ${r.question}`);
        }
    }
    await db.end();
}

main();