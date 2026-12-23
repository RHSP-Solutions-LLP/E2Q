// Fetches new emails every minute
const run = async () => {
    try {
        const res = await fetch("http://localhost:3000/api/sync");
        console.log(new Date().toLocaleTimeString(), res.status, await res.text());
    } catch (e) {
        console.log("Is the app running?", e.message);
    }
    setTimeout(run, 60_000); // wait a minute, then run again
};
run();