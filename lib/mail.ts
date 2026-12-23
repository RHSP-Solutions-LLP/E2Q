// Picks Gmail or Outlook, based on the saved mailbox
import * as gmail from "@/lib/gmail";
import * as outlook from "@/lib/outlook";
import { getMailbox } from "@/lib/mailbox";

export async function mail(): Promise<typeof gmail> {
    return (await getMailbox())?.provider === "microsoft_365" ? outlook : gmail;
}