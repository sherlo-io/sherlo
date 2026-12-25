/**
 * The person a personal token belongs to. `name` is one string, as they signed up with it. `email`
 * is null when the service has none for the account.
 */
export type PersonOfToken = { name: string; email: string | null };
