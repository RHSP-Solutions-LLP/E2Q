// "Sign in with Microsoft / Google". We only ask who the person is, not for their mail.
const PROVIDERS = {
    microsoft: {
        authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
        token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
        scope: "openid profile User.Read",
        keys: () => ({ client_id: process.env.MS_CLIENT_ID!, client_secret: process.env.MS_CLIENT_SECRET! }),
    },
    google: {
        authorize: "https://accounts.google.com/o/oauth2/v2/auth",
        token: "https://oauth2.googleapis.com/token",
        scope: "openid email",
        keys: () => ({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET! }),
    },
};

export type Provider = keyof typeof PROVIDERS;
export const isProvider = (name: string): name is Provider => Object.hasOwn(PROVIDERS, name);

export const redirectUri = (provider: Provider, origin: string) =>
    `${process.env.APP_URL || origin}/api/auth/${provider}/callback`;

export function authorizeUrl(provider: Provider, redirect_uri: string, state: string) {
    const p = PROVIDERS[provider];
    return `${p.authorize}?${new URLSearchParams({
        client_id: p.keys().client_id, redirect_uri, state,
        response_type: "code", scope: p.scope, prompt: "select_account",
    })}`;
}

// Swaps the one-time code for a token, then asks whose it is. Returns null if unsure
export async function signedInEmail(provider: Provider, code: string, redirect_uri: string) {
    const p = PROVIDERS[provider];
    const tokens = await (await fetch(p.token, {
        method: "POST", cache: "no-store",
        body: new URLSearchParams({ ...p.keys(), redirect_uri, code, grant_type: "authorization_code" }),
    })).json();
    if (!tokens.access_token) return null;

    const url = provider === "google"
        ? "https://openidconnect.googleapis.com/v1/userinfo"
        : "https://graph.microsoft.com/v1.0/me";
    const me = await (await fetch(url, {
        headers: { Authorization: `Bearer ${tokens.access_token}` }, cache: "no-store",
    })).json();

    let email: string | undefined;
    if (provider === "google") {
        // trust it only when Google itself runs that address
        if (me.email_verified && (me.hd || me.email?.endsWith("@gmail.com"))) email = me.email;
    } else {
        // the sign-in name, never "mail": another company's admin can type any address into "mail"
        email = me.userPrincipalName;
    }
    return email?.toLowerCase() ?? null;
}
