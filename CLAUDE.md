# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Entry notification system (入室通知システム) for educational facilities. When students check in using their name, parents receive email notifications. Built as a serverless application using Cloudflare Workers, D1 database, and Resend API for email delivery.

**Tech Stack:**
- Backend: Cloudflare Workers (serverless)
- Database: Cloudflare D1 (SQLite)
- Email: Resend API
- Frontend: Static HTML/JavaScript (no build process)

## Development Commands

### Local Development

```bash
# Start local API server (from api/ directory)
cd api
wrangler dev

# Start local web server for frontend testing (from public/ directory)
cd public
python3 -m http.server 8080
```

### Database Operations

```bash
# List all databases
wrangler d1 list

# Create database (initial setup)
wrangler d1 create entry-notification-db

# Apply schema to database
wrangler d1 execute entry-notification-db --file=../schema.sql

# Query database directly
wrangler d1 execute entry-notification-db --command="SELECT * FROM students"

# Check today's entry logs
wrangler d1 execute entry-notification-db --command="SELECT * FROM entry_logs WHERE DATE(entry_time) = DATE('now')"
```

### Deployment

```bash
# Deploy API (from api/ directory)
cd api
wrangler deploy

# Deploy frontend to Cloudflare Pages
wrangler pages deploy public --project-name=entry-notification

# View live logs
wrangler tail
```

### Secrets Management

```bash
# Set Resend API key
wrangler secret put RESEND_API_KEY

# Set sender email address
wrangler secret put FROM_EMAIL

# List configured secrets
wrangler secret list
```

## Architecture

### Database Schema

Two main tables defined in [schema.sql](schema.sql):

1. **students**: Student information (id, name, name_kana, parent_email, parent_name)
2. **entry_logs**: Check-in history (id, student_id, entry_time) with foreign key to students

Indexes on name, name_kana, student_id, and entry_time for performance.

### API Structure

[api/notify.js](api/notify.js) implements a single Cloudflare Worker with these endpoints:

- `GET /students` - List all students (ordered by name_kana)
- `POST /students` - Create new student
- `PUT /students/:id` - Update student info
- `DELETE /students/:id` - Delete student
- `GET /stats` - Get total student count and today's check-in count
- `POST /entry` - Record check-in and send email notification

All endpoints return JSON and include CORS headers to allow cross-origin requests from the frontend.

### Email Flow

When `POST /entry` is called:
1. Fetches student record from D1
2. Inserts entry_log record with current timestamp
3. Sends email via Resend API to parent_email
4. Email includes student name, parent name, and formatted timestamp in JST

Email template is at [api/notify.js:188-197](api/notify.js#L188-L197).

### Frontend Architecture

Two static HTML files (no build process required):

- **[public/index.html](public/index.html)**: Student check-in interface
  - Search students by name
  - Display filtered results
  - Submit check-in

- **[public/admin.html](public/admin.html)**: Admin interface for managing students
  - CRUD operations for students
  - Display stats (total students, today's check-ins)
  - No authentication (should be protected by Cloudflare Access)

Both files contain inline CSS and JavaScript. They reference `API_URL` which must be configured after deploying the API.

### Configuration Requirements

After deployment, update API_URL in both HTML files:

- [public/index.html](public/index.html): Search for `YOUR_API_ENDPOINT_HERE`
- [public/admin.html](public/admin.html): Search for `YOUR_API_ENDPOINT_HERE`

Replace with actual Cloudflare Workers URL (e.g., `https://entry-notification.your-subdomain.workers.dev`).

### Environment Variables

Required secrets (set via `wrangler secret put`):

- `RESEND_API_KEY`: Resend API key for email sending
- `FROM_EMAIL`: Sender email address (must be verified domain in Resend)

Database binding in [api/wrangler.toml](api/wrangler.toml):

- `DB`: Bound to D1 database (requires updating `database_id` after creation)

## Important Notes

- **No package.json**: This project has no npm dependencies. Uses Wrangler CLI directly.
- **No authentication**: Admin interface has no built-in auth. Use Cloudflare Access for production.
- **Japanese language**: UI, emails, and database content are in Japanese.
- **Timezone**: Email timestamps formatted in JST (Asia/Tokyo).
- **Cost optimization**: Designed to run within free tiers (100 students, ~2000 emails/month).
