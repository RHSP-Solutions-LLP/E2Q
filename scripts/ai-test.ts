import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { readAttachment } from "../lib/files";
import { extract } from "../lib/ai";

async function main() {
    const path = process.argv[2];
    const parts = await readAttachment(basename(path), readFileSync(path));
    if (!parts) return console.log("Could not read this file");

    const email = { text: "Received: Wednesday, 23 December 2026\nSubject: Quotation request\nPlease quote the items in the attachment." };
    console.log(JSON.stringify(await extract([email, ...parts]), null, 2));
}

main();