# Microsoft Update Intelligence & Change Manager
Next.js 15 (App Router) + Supabase. Phase 1: login and a dashboard that reads real data.

## Run
1. `cp .env.example .env.local`, then paste the publishable key from Supabase > Project Settings > API Keys.
2. `npm install && npm run dev`
3. Create a user in Supabase > Authentication, then add a `profiles` row (id = user id, org_id, role_id). Create the organization first and call `seed_default_products` with the service role.
4. Microsoft sign-in: enable the Azure provider in Supabase > Authentication > Providers.

## Database
Project ref `tyfalkozksgihvmkbzeo` (eu-central-1). Export the schema: `supabase link --project-ref tyfalkozksgihvmkbzeo && supabase db pull`.

## Not built yet
Connectors (MSRC, Graph, NVD, CISA), CVE pages, impact assessment, approvals, email center and Graph sending, scheduled jobs.
