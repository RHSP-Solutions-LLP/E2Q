import { embedProducts, searchProducts } from "@/lib/embed";
import { db } from "../lib/db";

async function main() {
    console.log("Products prepared:", await embedProducts());

    const wanted = process.argv[2] ? [process.argv[2]] : [
        "400cc combustion engine, air cooled",
        "Hydraulic gear pump 20 LPM",
        "Electric motor 3 phase",
        "Ball bearing 6205 ZZ",
        "Gate valve DN50 PN16",
    ];
    for (const text of wanted) {
        console.log(`\n${text}`);
        for (const p of await searchProducts(text)) console.log(`  ${p.score}  ${p.sku}  ${p.name}`);
    }
    await db.end();
}

main();