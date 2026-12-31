import { redirect } from "next/navigation";
import { getUser, testLoginOn } from "@/lib/auth";
import { testLogin } from "./actions";
import LoginForm from "./LoginForm";

const button = "w-full rounded-full border border-outline px-5 py-3 text-sm font-medium";
const errors: Record<string, string> = {
    noaccess: "You don't have access. Ask your admin.",
    failed: "Sign-in did not work. Please try again.",
};
const test = [
    ["admin@test.local", "Login as Admin"],
    ["director@test.local", "Login as Director"],
    ["sales@test.local", "Login as Sales"],
];

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
    if (await getUser()) redirect("/dashboard");
    const error = errors[(await searchParams).error ?? ""];

    return (
        <main className="mx-auto mt-16 max-w-sm rounded-3xl bg-white p-8 shadow-soft">
            <h1 className="text-2xl font-semibold">Sign in to E2Q</h1>
            <p className="mt-1 text-sm text-muted">Use your work account.</p>

            {error && <p className="mt-4 text-sm text-accent">{error}</p>}
            <LoginForm />

            <div className="mt-6 space-y-3 border-t border-outline pt-6">
                <a href="/api/auth/microsoft" className={`${button} block text-center hover:bg-elevated`}>Sign in with Microsoft</a>
                <a href="/api/auth/google" className={`${button} block text-center hover:bg-elevated`}>Sign in with Google</a>

                {testLoginOn() && (
                    <form action={testLogin} className="space-y-3">
                        {test.map(([email, label]) => (
                            <button key={email} name="email" value={email} className={`${button} hover:bg-elevated`}>
                                {label}
                            </button>
                        ))}
                    </form>
                )}
            </div>
        </main>
    );
}
