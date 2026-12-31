"use client";
// A role dropdown that saves as soon as you pick a value
export default function RoleSelect({ value, roles }: { value: string; roles: string[][] }) {
    return (
        <select key={value} name="role" defaultValue={value} aria-label="Role"
            onChange={(e) => e.currentTarget.form?.requestSubmit()}
            className="rounded-full border border-outline bg-white px-3 py-2 text-xs">
            {roles.map(([role, label]) => <option key={role} value={role}>{label}</option>)}
        </select>
    );
}