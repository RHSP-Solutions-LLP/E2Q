import { decide } from "../lib/decide";
import { db } from "../lib/db";

async function main() {
    for (const traded_share of [10, 30, 42])
        console.log(traded_share, await decide(1, { traded_share }));
    await db.end();
}

main();