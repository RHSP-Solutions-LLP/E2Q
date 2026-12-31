import { requireUser } from "@/lib/auth";

export default async function RulebookLayout({ children }: { children: React.ReactNode }) {
    await requireUser();
    return children;
}
