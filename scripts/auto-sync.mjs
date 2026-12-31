import { readFileSync } from "node:fs";

// Read CRON_SECRET from environment or .env.local without printing it
function getCronSecret() {
    if (process.env.CRON_SECRET) return process.env.CRON_SECRET;
    try {
        const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
        const line = env.split(/\r?\n/).find((l) => /^\s*CRON_SECRET\s*=/.test(l));
        return line ? line.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "") : "";
    } catch {
        return "";
    }
}

const secret = getCronSecret();
const headers = secret ? { Authorization: `Bearer ${secret}` } : {};

// Every minute: fetch new emails, then let the AI read them
const run = async () => {
    try {
        for (const step of ["sync", "process"]) {
            const res = await fetch(`http://localhost:3000/api/${step}`, { headers });
            console.log(new Date().toLocaleTimeString(), step, res.status, await res.text());
        }
    } catch (e) {
        console.log("Is the app running?", e.message);
    }
    setTimeout(run, 60_000); // wait a minute, then run again
};
run();
