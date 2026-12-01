# PanindaTrack

A clean, minimalist product price list and inventory management application with a permanent online database.

![PanindaTrack](https://img.shields.io/badge/Node.js-18+-green) ![License](https://img.shields.io/badge/license-MIT-blue)

## Features

- 📦 **Product Management** - Add, edit, delete products with categories
- 💰 **Price Tracking** - Philippine Peso formatting (₱)
- 🏷️ **Category Filtering** - Filter products by category with counts
- 📊 **Sales Recording** - Record sales with automatic stock deduction
- 📈 **Stock Logs** - Complete history of stock movements (in/out/sales)
- 🔄 **Real-time Sync** - Data persists across devices via online database
- 🎨 **Clean UI** - Minimalist design with responsive layout
- 🔒 **Secure** - Environment-based configuration, no secrets in frontend

## Tech Stack

| Layer | Technology |
|-------|------------|
| **Frontend** | Vanilla HTML/CSS/JS (ES Modules) |
| **Backend** | Node.js 18+ + Express |
| **Database** | PostgreSQL (Supabase recommended) |
| **Deployment** | Railway, Render, Fly.io, any Node.js host |

## Quick Start (Local Development)

### Prerequisites
- Node.js 18+
- Supabase account (free tier) for database

### 1. Clone and Install
```bash
git clone <your-repo>
cd panindatrack
npm install
```

### 2. Set Up Database (Supabase)

1. Create a free project at [supabase.com](https://supabase.com)
2. Go to **Settings → Database** and copy:
   - Host: `db.xxxxxxxxxxxxxxxxx.supabase.co`
   - Password: (your database password)
3. Run the schema setup:

```bash
# Create .env from template
cp .env.example .env

# Edit .env with your Supabase credentials
# Then run:
npm run db:setup
npm run db:seed
```

### 3. Start Development Server
```bash
npm run dev
```
Open http://localhost:3000

---

## Deployment Guide (No Docker Required)

All platforms below **auto-detect Node.js** from `package.json` — just push your repo.

### Option 1: Railway (Easiest — Recommended)

1. **Push to GitHub** (already done)

2. **Deploy on Railway**
   - Go to [railway.app](https://railway.app) → Sign in with GitHub
   - **"New Project"** → **"Deploy from GitHub repo"** → Select `panindatrack`
   - Railway auto-detects Node.js (uses `npm start`)

3. **Add Environment Variables** in Railway Dashboard → **Variables** tab:
   ```env
   NODE_ENV=production
   PORT=3000
   DB_HOST=db.xxxxxxxxxxxxxxxxx.supabase.co
   DB_PORT=5432
   DB_NAME=postgres
   DB_USER=postgres
   DB_PASSWORD=your-supabase-password
   DB_SSL=true
   SESSION_SECRET=your-64-char-random-string
   CORS_ORIGIN=https://your-app-name.railway.app
   ```
   > **Generate SESSION_SECRET**: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

4. **Deploy** — Railway builds and deploys automatically (2-3 min)

5. **Initialize Database** (one-time, after first deploy):
   - Railway Dashboard → Your Service → **Shell** tab
   - Run:
     ```bash
     npm run db:setup
     npm run db:seed
     ```

6. **Visit your app**: `https://your-app-name.railway.app`

---

### Option 2: Render

1. Go to [render.com](https://render.com) → Sign in with GitHub
2. **"New +"** → **"Web Service"** → Connect your repo
3. Settings:
   - **Runtime**: `Node` (auto-detected)
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Plan**: `Free`
4. Add **Environment Variables** (same as Railway above)
5. **Create Web Service** → Deploys in ~3 min
6. **Shell** → Run `npm run db:setup && npm run db:seed`

---

### Option 3: Fly.io

```bash
# Install flyctl
curl -L https://fly.io/install.sh | sh

# Login and launch (detects Node.js automatically)
fly launch

# Set secrets
fly secrets set DB_HOST=... DB_PASSWORD=... SESSION_SECRET=...

# Deploy
fly deploy

# Run DB setup
fly ssh console -C "npm run db:setup && npm run db:seed"
```

---

### Option 4: Any VPS / Server with Node.js

```bash
# On your server
git clone <your-repo>
cd panindatrack
npm install --production

# Create .env with your credentials
cp .env.example .env
# Edit .env

# Setup database
npm run db:setup
npm run db:seed

# Run with PM2 (process manager)
npm install -g pm2
pm2 start server/index.js --name panindatrack
pm2 save
pm2 startup
```

---

## Database Schema

### Products
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| name | VARCHAR(255) | Product name |
| price | DECIMAL(10,2) | Price in PHP |
| quantity | INTEGER | Current stock |
| category | VARCHAR(100) | Product category |
| created_at | TIMESTAMPTZ | Auto-set |
| updated_at | TIMESTAMPTZ | Auto-updated |

### Sales
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| total_amount | DECIMAL(10,2) | Sale total |
| created_at | TIMESTAMPTZ | Sale timestamp |

### Sale Items
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| sale_id | UUID | FK → sales |
| product_id | UUID | FK → products |
| product_name | VARCHAR(255) | Denormalized name |
| quantity | INTEGER | Qty sold |
| unit_price | DECIMAL(10,2) | Price at time of sale |
| subtotal | DECIMAL(10,2) | Computed (qty × price) |

### Stock Logs
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| product_id | UUID | FK → products |
| product_name | VARCHAR(255) | Denormalized name |
| action | VARCHAR(20) | stock_in, stock_out, sale, adjustment |
| quantity_changed | INTEGER | Amount changed |
| previous_quantity | INTEGER | Before change |
| new_quantity | INTEGER | After change |
| reference_id | UUID | Links to sale_id etc. |
| reference_type | VARCHAR(20) | sale, manual, etc. |
| notes | TEXT | Optional notes |
| created_at | TIMESTAMPTZ | Timestamp |

---

## API Endpoints

### Products
```
GET    /api/products              # List all (filter: ?category=X)
GET    /api/products/categories   # Categories with counts
GET    /api/products/:id          # Single product
POST   /api/products              # Create product
PUT    /api/products/:id          # Update product
DELETE /api/products/:id          # Delete product
POST   /api/products/:id/stock    # Adjust stock {action, quantity, notes}
GET    /api/products/:id/stock-logs # Product stock history
```

### Sales
```
GET  /api/sales                   # List sales (paginated)
GET  /api/sales/:id               # Sale with items
POST /api/sales                   # Record sale {items: [{product_id, quantity}]}
GET  /api/sales/stats/summary     # Stats (period: today/week/month)
```

### Stock Logs
```
GET /api/stock-logs               # All logs (filter: product_id, action, dates)
GET /api/stock-logs/stats/summary # Movement stats
```

### Health
```
GET /api/health                   # Health check
```

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `PORT` | No | Server port (default: 3000) |
| `NODE_ENV` | No | `development` or `production` |
| `DB_HOST` | Yes* | PostgreSQL host |
| `DB_PORT` | No | PostgreSQL port (default: 5432) |
| `DB_NAME` | Yes* | Database name |
| `DB_USER` | Yes* | Database user |
| `DB_PASSWORD` | Yes* | Database password |
| `DB_SSL` | No | `true` for Supabase/managed DB |
| `DATABASE_URL` | Yes* | Alternative: full connection string |
| `SESSION_SECRET` | Yes | Random 32+ char string |
| `CORS_ORIGIN` | No | Frontend URL for CORS |

*Either individual DB vars OR `DATABASE_URL` required.

---

## Project Structure

```
panindatrack/
├── public/                 # Static frontend
│   ├── index.html
│   ├── css/styles.css
│   └── js/app.js
├── server/                 # Backend
│   ├── index.js           # Express server
│   ├── db/
│   │   ├── pool.js        # PG connection pool
│   │   ├── setup.js       # Schema creation
│   │   └── seed.js        # Initial data
│   └── routes/
│       ├── products.js
│       ├── sales.js
│       └── stockLogs.js
├── package.json
├── .env.example
├── .gitignore
└── README.md
```

---

## Common Commands

```bash
# Development
npm run dev          # Start with file watching (--watch)
npm run db:setup     # Create database tables
npm run db:seed      # Seed initial products

# Production
npm start            # Start server (node server/index.js)
```

---

## Troubleshooting

### Database Connection Failed
- Verify Supabase project is active (not paused)
- Check IP allowlist in Supabase (allow all: `0.0.0.0/0`)
- Confirm credentials in `.env` match Supabase dashboard

### CORS Errors
- Set `CORS_ORIGIN` to your deployed frontend URL
- For local dev: `http://localhost:3000`

### Products Not Loading
- Check browser console for API errors
- Verify `/api/health` returns `database: "connected"`
- Run `npm run db:setup` and `npm run db:seed` again

### Railway/Render Deploy Fails
- Check build logs for missing dependencies
- Ensure `package.json` has `"start": "node server/index.js"`
- Verify all required env vars are set
- Check Node.js version: `"engines": { "node": ">=18.0.0" }`

---

## License

MIT License - feel free to use for personal or commercial projects.

## Support

For issues, check:
1. Browser console (F12) for errors
2. Server logs (Railway/Render/Fly.io dashboard)
3. Database connection via Supabase dashboard