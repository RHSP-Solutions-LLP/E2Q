"use client";
// A button that is disabled and says "Please wait" while its form is running
import { useFormStatus } from "react-dom";

export default function Submit({ children, className, formAction }:
    { children: React.ReactNode; className: string; formAction?: (form: FormData) => Promise<void> }) {
    const { pending } = useFormStatus();
    return (
        <button formAction={formAction} disabled={pending} className={`${className} disabled:opacity-50`}>
            {pending ? "Please wait…" : children}
        </button>
    );
}