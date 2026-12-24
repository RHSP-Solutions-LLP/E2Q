// Shows what the AI will receive from a file
import { readFileSync } from "fs";
import { basename } from "path";
import { readAttachment } from "../lib/files";

const path = process.argv[2];
readAttachment(basename(path), readFileSync(path)).then((parts) => {
    if (!parts) return console.log("Cannot read this file. A person will check it.");
    for (const p of parts)
        console.log("text" in p ? p.text : `[${p.inlineData.mimeType} file, sent to the AI as it is]`);
});