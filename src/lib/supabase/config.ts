// Public values only. The publishable key is safe in the browser; RLS protects the data.
const LIVE = { url: "https://qnfenbetcdqwcrlvwffr.supabase.co", key: "sb_publishable_lGY_OUDWb1-GD343w79IgA_OuTllSN-" };
// The test copy (Supabase branch "test"): sample data only, never real students.
const TEST = { url: "https://jriptmdzjtynfqfrsokm.supabase.co", key: "sb_publishable_iavgn9IRyuVTqQsptWpEVw_QhNdubKZ" };

// Only the live site uses the live database. A Vercel preview always uses the test copy, and a local run too unless
// NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_KEY point it to a local database.
export const IS_TEST = process.env.NEXT_PUBLIC_CRM_ENV !== "production";
const db = IS_TEST ? TEST : LIVE;
export const SUPABASE_URL = (IS_TEST && process.env.NEXT_PUBLIC_SUPABASE_URL) || db.url;
export const SUPABASE_KEY = (IS_TEST && process.env.NEXT_PUBLIC_SUPABASE_KEY) || db.key;

// Staff sign in with a username. Supabase Auth stores it as an internal address that never receives mail.
export const emailForUsername = (username: string) => `${username.trim().toLowerCase()}@crm.apsthai.local`;
