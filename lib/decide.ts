// The ONE place where approval rules are applied


/* Part	What it does
Facts	The list of things a rule can check
isTrue	Checks one condition. Text ignores capitals and extra spaces
applyRules	Finds the rules where every condition is true
decide	Loads this company's switched-on, in-date rules, then applies them*/


import { db } from "@/lib/db";

export type Facts = {
    traded_share?: number; // % of the bill that is traded items
    order_value?: number;  // total before GST, in rupees
    industry?: string;
    intent?: string;       // "firm" or "budgetary"
};

export type Condition = { fact: keyof Facts; op: ">" | ">=" | "<" | "<=" | "="; value: number | string };

export type Rule = { id: string; title: string; settings: { conditions: Condition[] } };

const clean = (v: unknown) => String(v).trim().toLowerCase();

function isTrue({ fact, op, value }: Condition, facts: Facts) {
    const actual = facts[fact];
    if (actual === undefined) return false; // we don't know this fact
    if (op === "=") return clean(actual) === clean(value);
    const a = Number(actual), b = Number(value);
    if (op === ">") return a > b;
    if (op === ">=") return a >= b;
    if (op === "<") return a < b;
    if (op === "<=") return a <= b;
    return false;
}

// a rule fits only when ALL its conditions are true. One fitting rule is enough for approval.
export function applyRules(rules: Rule[], facts: Facts) {
    const hits = rules.filter((r) => r.settings.conditions.every((c) => isTrue(c, facts)));
    return {
        needsDirector: hits.length > 0,
        reasons: hits.map((r) => r.title),
        ruleIds: hits.map((r) => r.id),
    };
}

export async function decide(organizationId: number, facts: Facts) {
    const { rows } = await db.query<Rule>(
        `select r.id, r.title, r.settings
         from rules r join organizations o on o.id = r.organization_id
         where r.organization_id = $1 and r.type = 'approval_rule' and r.is_active
           and (r.valid_from  is null or r.valid_from  <= (now() at time zone o.timezone)::date)
           and (r.valid_until is null or r.valid_until >= (now() at time zone o.timezone)::date)
         order by r.id`, [organizationId]);
    return applyRules(rows, facts);
}