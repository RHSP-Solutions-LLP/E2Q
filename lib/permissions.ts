// Central role permission rules (always enforced on the server, not only hidden in UI)
import type { Role } from "@/lib/auth";

export const canManageCustomers = (role: Role) => role !== "sales_engineer";
export const canManageSettings = (role: Role) => role !== "sales_engineer";
export const canManageMailbox = (role: Role) => role === "admin";
export const canApproveQuote = (role: Role) => role === "admin" || role === "commercial_director";
