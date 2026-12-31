"use client";
// A button that asks "are you sure?" before it submits its form
export default function ConfirmButton({ message, className, children }:
    { message: string; className: string; children: React.ReactNode }) {
    return (
        <button className={className} onClick={(e) => { if (!confirm(message)) e.preventDefault(); }}>
            {children}
        </button>
    );
}