# O2C Studio

Order-to-Cash workspace for an advertising agency. Its main Dashboard aggregates dopyty, cenové ponuky, produkciu, faktúry a platby into a four-stage pipeline board with stage-specific details and transitions.

## Project structure

```text
O2C/
|-- schema.sql
|-- index.html
|-- package.json
|-- vite.config.ts
|-- tsconfig.json
|-- tsconfig.app.json
|-- tsconfig.node.json
|-- .env.example
|-- supabase/
|   `-- migrations/
|       |-- 20261004001000_quote_module.sql
|       |-- 20261004002000_production_module.sql
|       |-- 20261004003000_invoicing_and_lifecycle.sql
|       `-- 20261004004000_link_manual_orders_to_clients.sql
`-- src/
    |-- App.tsx
    |-- main.tsx
    |-- index.css
    |-- types.ts
    |-- vite-env.d.ts
    |-- components/
    |   |-- AuthScreen.tsx
    |   |-- Dashboard.tsx
    |   |-- InquiryScreen.tsx
    |   |-- InvoicesScreen.tsx
    |   |-- O2CPipelineBoard.tsx
    |   |-- ProductionScreen.tsx
    |   |-- QuotesScreen.tsx
    |   `-- WorkspaceSetup.tsx
    `-- lib/
        `-- supabase.ts
```

## Dependencies

Runtime: `react`, `react-dom`, `@supabase/supabase-js`, `lucide-react`.

Development: `vite`, `@vitejs/plugin-react`, `typescript`, `tailwindcss`, `@tailwindcss/vite`, `@types/react`, `@types/react-dom`.

## Run locally

1. Install Node.js 20.19+ (or 22.12+) and npm.
2. Run `npm install` in this folder.
3. To use the interactive demo without a backend, run `npm run dev` and open the URL printed by Vite. Demo changes persist in this browser's local storage.
4. To connect Supabase, create a project and run the complete `schema.sql` once in the Supabase SQL Editor. If the earlier O2C schema is already installed, run the migrations in order: quote module, production module, invoicing and lifecycle, then `supabase/migrations/20261004004000_link_manual_orders_to_clients.sql`.
5. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the Supabase project settings. The browser anon/publishable key is expected; never put a `service_role` key in a `VITE_` variable.
6. Restart Vite with `npm run dev`. Register through the app, confirm the email if email confirmation is enabled, sign in, and create the initial workspace. The SQL RPC creates the workspace and its owner membership atomically.

## Deploy

Run `npm run build`; publish the generated `dist/` directory to a static host and configure the same two public Supabase environment variables in that host. Configure the Supabase Auth site URL and redirect URLs for the deployed origin. Keep database writes behind the authenticated client and RLS; do not expose a service-role key in the frontend.

The schema scopes all operational records to a workspace and enables RLS on every table. The initial policies allow authenticated workspace members to manage operational data; refine role-level access and add an invitation workflow before opening the system to a larger production team.

Invoice overdue status is refreshed when a workspace opens the invoice screen and is also calculated for display at load time. No scheduled database job is installed; configure `pg_cron` or an external scheduler calling `mark_workspace_invoices_overdue(workspace_id)` if overdue transitions must happen while nobody is using the app.

The Dashboard pipeline has four lanes: inquiries, quotes, orders/production, and invoices. Drag-and-drop only starts a forward transition: inquiry drops open a prefilled quote draft, accepted quotes convert idempotently to orders, and delivered orders open an invoice draft. The final invoice lane uses the explicit payment action. Accepted quotes require stored per-line costs for an actual margin; historic quote lines without cost data are marked as having no calculable margin. Manually created production orders are linked to a workspace client (reusing a case-insensitive name match and retaining a provided email), so billing can reuse the client relationship. Manual orders still open invoice drafts with a blank line and require the operator to enter line allocation and tax explicitly.