// Every minute: fetch new emails, then let the AI read them
const run = async () => {
    try {
        for (const step of ["sync", "process"]) {
            const res = await fetch(`http://localhost:3000/api/${step}`);
            console.log(new Date().toLocaleTimeString(), step, res.status, await res.text());
        }
    } catch (e) {
        console.log("Is the app running?", e.message);
    }
    setTimeout(run, 60_000); // wait a minute, then run again
};
run();