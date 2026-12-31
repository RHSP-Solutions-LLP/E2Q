"use client";

import { useActionState, useState } from "react";
import { signIn } from "./actions";

const box = "w-full rounded-full border border-outline px-5 py-3 text-sm outline-none focus:border-accent";

export default function LoginForm() {
    const [error, action, busy] = useActionState(signIn, "");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");

    return (
        <form action={action} className="mt-6 space-y-3">
            <input name="email" type="email" required placeholder="Email" aria-label="Email" autoComplete="username"
                value={email} onChange={(e) => setEmail(e.target.value)} className={box} />
            <input name="password" type="password" required placeholder="Password" aria-label="Password"
                autoComplete="current-password"
                value={password} onChange={(e) => setPassword(e.target.value)} className={box} />
            {error && <p className="text-sm text-accent">{error}</p>}
            <button disabled={busy} className="w-full rounded-full bg-ink px-5 py-3 text-sm font-medium text-white">
                {busy ? "Signing in..." : "Sign in"}
            </button>
        </form>
    );
}