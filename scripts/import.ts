import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { importFile, type Kind } from "../lib/import";
import { db } from "../lib/db";

async function main() {
    const [kind, path] = process.argv.slice(2);
    if (!["products", "pricing", "customers"].includes(kind) || !path)
        return console.log('Use: scripts/import.ts products|pricing|customers "file.xlsx"');
    console.log(await importFile(kind as Kind, basename(path), readFileSync(path)));
    await db.end();
}

main();