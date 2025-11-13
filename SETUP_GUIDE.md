# Setup Guide - Customer Onboarding Platform

## Prerequisites

- Node.js 18+ installed
- Supabase account (https://supabase.com)
- Anthropic API key (optional for AI features)

## Step 1: Install Dependencies

Already done! 502 packages installed with 0 vulnerabilities.

```bash
# If you need to reinstall:
npm install
```

## Step 2: Configure Supabase

### 2.1 Get Your Supabase Credentials

1. Go to https://supabase.com/dashboard
2. Select your project: `hbaeuiunbctqugfcmtif`
3. Go to Settings > Database
4. Copy the **Connection String** (password included)
5. Go to Settings > API
6. Copy **URL** and **anon public** key
7. Copy **service_role** key (keep this secret!)

### 2.2 Update .env File

Edit `C:/Users/perjo/customer-onboarding-platform/.env`:

```env
# Replace these with your actual values:
DATABASE_URL="postgresql://postgres.hbaeuiunbctqugfcmtif:YOUR_PASSWORD@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres.hbaeuiunbctqugfcmtif:YOUR_PASSWORD@aws-0-eu-central-1.pooler.supabase.com:5432/postgres"

NEXT_PUBLIC_SUPABASE_URL="https://hbaeuiunbctqugfcmtif.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="eyJhbGc..." # Your actual anon key
SUPABASE_SERVICE_ROLE_KEY="eyJhbGc..." # Your actual service role key

# Optional - for AI features:
ANTHROPIC_API_KEY="sk-ant-api03-..."
```

## Step 3: Run Database Migrations

Create the database tables in Supabase:

```bash
cd C:/Users/perjo/customer-onboarding-platform

# Push schema to Supabase (creates all 11 tables)
npx prisma db push

# Or run migrations (recommended for production)
npx prisma migrate deploy
```

## Step 4: Verify Setup

```bash
# Generate Prisma Client (should already be done)
npx prisma generate

# Open Prisma Studio to verify database connection
npx prisma studio
```

This will open http://localhost:5555 where you can see your database tables.

## Step 5: Run Development Server

```bash
npm run dev
```

Open http://localhost:3000 to see your app!

## What's Been Built So Far

### ✅ Core Infrastructure (lib/)
- `lib/supabase/client.ts` - Client-side Supabase (for 'use client' components)
- `lib/supabase/server.ts` - Server-side Supabase (for Server Components)
- `lib/supabase/middleware.ts` - Middleware auth handling
- `lib/supabase/admin.ts` - Admin client (service role)
- `lib/financial.ts` - Financial calculations (DTI, affordability, etc.)

### ✅ Database Schema (prisma/schema.prisma)
11 tables:
- organizations (multi-tenant)
- users (RBAC)
- customers (onboarding flow)
- customer_finances (isolated for PCI-DSS)
- documents (OCR + AI)
- conversations + messages
- sheets (Excel-like tabs)
- user_consents (GDPR)
- audit_log

### ✅ Type Safety (types/)
- `types/supabase.ts` - TypeScript types for all database tables

## Next Steps

### Immediate Tasks:
1. Add your Supabase credentials to `.env`
2. Run database migrations (`npx prisma db push`)
3. Continue building UI components

### Features to Build:
- Multi-step onboarding form (6 steps)
- Excel-like dashboard with AG Grid
- Invite link generation
- Document upload + OCR
- Real-time messaging
- GDPR compliance features

## Troubleshooting

### "Missing required environment variable: DATABASE_URL"
- Make sure `.env` file exists in project root
- Check that `DATABASE_URL` is set with your actual Supabase password

### Prisma client not found
```bash
npx prisma generate
```

### Can't connect to database
- Verify your Supabase password is correct
- Check that your IP is allowed in Supabase > Settings > Database > Connection pooling

## Security Notes

- `.env` is already in `.gitignore` - never commit it!
- `SUPABASE_SERVICE_ROLE_KEY` bypasses Row Level Security - use only in server-side code
- All financial data is stored in cents to avoid float precision errors
- Soft deletes implemented for GDPR compliance

## Documentation

- Architecture: `C:/Users/perjo/onboarding-platform-architecture.md`
- Build Demo: `C:/Users/perjo/BUILD_DEMONSTRATION.md`
- Claude Sub-Agents: `C:/Users/perjo/.claude/agents/`
- Skills: `C:/Users/perjo/.claude/skills/`

## Support

Having issues? Check:
1. Supabase dashboard for connection status
2. Browser console for errors
3. Terminal for build errors
