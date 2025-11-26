# SARA Agents - Email & Automated Execution Setup

## 📧 Email Notifications Setup

### Option 1: Resend (Recommended - Easy & Modern)

**Step 1: Get Resend API Key**

1. Go to [resend.com](https://resend.com)
2. Sign up for free account (100 emails/day free)
3. Verify your domain OR use their testing domain
4. Copy your API key

**Step 2: Add to Environment Variables**

Add to `.env.local`:

```env
RESEND_API_KEY=re_your_api_key_here
FROM_EMAIL=onboarding@resend.dev  # Use resend.dev for testing, or your-email@your-domain.com for production
```

**Step 3: Test It**

```bash
# Run an agent manually with notifications enabled
# Check console logs for "✅ Email sent successfully"
```

---

### Option 2: SendGrid

**Step 1: Install**

```bash
npm install @sendgrid/mail
```

**Step 2: Update `lib/email.ts`**

```typescript
import sgMail from "@sendgrid/mail";

sgMail.setApiKey(process.env.SENDGRID_API_KEY!);

export async function sendEmail(options: EmailOptions): Promise<void> {
  if (process.env.SENDGRID_API_KEY) {
    await sgMail.send({
      to: options.to,
      from: process.env.FROM_EMAIL!,
      subject: options.subject,
      text: options.text,
      html: options.html,
    });
  }
}
```

**Step 3: Add Environment Variables**

```env
SENDGRID_API_KEY=SG.your_api_key_here
FROM_EMAIL=your-email@your-domain.com
```

---

### Option 3: AWS SES, Mailgun, etc.

Update `lib/email.ts` with your provider's SDK following their documentation.

---

## ⏰ Automated Execution Setup

Agents need a scheduler to run automatically. Choose one option:

### Option 1: Vercel Cron Jobs (Easiest for Vercel deployments)

**Already configured!** The `vercel.json` file is set up.

**Schedule:**

```json
{
  "crons": [
    {
      "path": "/api/cron/run-agents",
      "schedule": "0 6 * * *"
    }
  ]
}
```

This runs **daily at 6:00 AM UTC**.

**To change schedule:**

- `0 6 * * *` - Daily at 6 AM
- `0 */6 * * *` - Every 6 hours
- `0 9 * * 1` - Every Monday at 9 AM
- `*/30 * * * *` - Every 30 minutes

**Deploy to Vercel:**

```bash
vercel deploy --prod
```

Vercel will automatically set up the cron job!

**Security (Optional):**
Add to `.env`:

```env
CRON_SECRET=your-random-secret-key-here
```

---

### Option 2: External Cron Service (Free & Easy)

Use a service like [cron-job.org](https://cron-job.org) or [EasyCron](https://www.easycron.com):

**Step 1: Deploy your app**

```bash
vercel deploy --prod
# or deploy to any hosting provider
```

**Step 2: Create cron job**

- URL: `https://your-app.vercel.app/api/cron/run-agents`
- Method: GET
- Schedule: Daily at 6:00 AM
- Header: `Authorization: Bearer your-cron-secret` (if CRON_SECRET set)

**Step 3: Test**
Visit the URL manually to verify it works.

---

### Option 3: System Crontab (Linux/macOS servers)

**Step 1: Create script**

```bash
#!/bin/bash
# /home/user/scripts/run-sara-agents.sh

curl -X GET https://your-app.com/api/cron/run-agents \
  -H "Authorization: Bearer your-cron-secret"
```

**Step 2: Make executable**

```bash
chmod +x /home/user/scripts/run-sara-agents.sh
```

**Step 3: Add to crontab**

```bash
crontab -e

# Add this line (runs daily at 6 AM):
0 6 * * * /home/user/scripts/run-sara-agents.sh >> /var/log/sara-agents.log 2>&1
```

---

### Option 4: GitHub Actions (For GitHub-hosted projects)

**Create `.github/workflows/run-agents.yml`:**

```yaml
name: Run SARA Agents

on:
  schedule:
    - cron: "0 6 * * *" # Daily at 6 AM UTC
  workflow_dispatch: # Allow manual trigger

jobs:
  run-agents:
    runs-on: ubuntu-latest
    steps:
      - name: Trigger SARA Agents
        run: |
          curl -X GET ${{ secrets.APP_URL }}/api/cron/run-agents \
            -H "Authorization: Bearer ${{ secrets.CRON_SECRET }}"
```

**Add secrets:**

- `APP_URL`: Your deployed app URL
- `CRON_SECRET`: Your cron secret

---

## 🧪 Testing

### Test Email Notifications

**Step 1: Create a test agent**

1. Go to `/sara-agents`
2. Create new agent with notifications enabled
3. Use your email address

**Step 2: Run manually**

1. Click "Run" button on the agent
2. Check console logs for email status
3. Check your inbox

**Expected Console Log:**

```
============================================================
📧 EMAIL NOTIFICATION
============================================================
To: your-email@example.com
Subject: SARA Agent Update: Test Agent
============================================================
✅ Email sent successfully via Resend
============================================================
```

---

### Test Automated Execution

**Step 1: Test the cron endpoint**

```bash
# Local testing
curl http://localhost:3000/api/cron/run-agents

# Production testing
curl https://your-app.vercel.app/api/cron/run-agents \
  -H "Authorization: Bearer your-cron-secret"
```

**Step 2: Check response**

```json
{
  "success": true,
  "timestamp": "2024-01-20T06:00:00.000Z",
  "totalAgents": 5,
  "executed": 3,
  "successful": 3,
  "failed": 0,
  "results": [...]
}
```

**Step 3: Verify in UI**

1. Go to `/sara-agents`
2. Check "Last Run" timestamps
3. Click "History" to see new runs

---

## 🔐 Security Best Practices

### 1. Protect Cron Endpoint

**Add CRON_SECRET to environment:**

```env
CRON_SECRET=generate-a-random-secure-key-here
```

**Generate random secret:**

```bash
# macOS/Linux
openssl rand -base64 32

# Or use online generator: https://randomkeygen.com
```

### 2. Rate Limiting

For production, consider adding rate limiting to prevent abuse:

```typescript
// In route.ts
import { Ratelimit } from "@upstash/ratelimit";

const ratelimit = new Ratelimit({
  redis: redis,
  limiter: Ratelimit.slidingWindow(10, "1 h"),
});
```

### 3. Monitoring

Set up monitoring to track:

- Cron job execution success/failure
- Email delivery rates
- Agent run duration
- Error rates

---

## 🎯 Frequency Logic

The system intelligently determines which agents to run:

| Frequency | Runs When                              |
| --------- | -------------------------------------- |
| Daily     | If 23+ hours since last run            |
| Weekly    | If 167+ hours (7 days) since last run  |
| Monthly   | If 719+ hours (30 days) since last run |

This prevents duplicate runs if cron fires multiple times.

---

## 📊 Monitoring & Logs

### Check Cron Execution

**Vercel:**

```bash
vercel logs --follow
```

**System Crontab:**

```bash
tail -f /var/log/sara-agents.log
```

### Check Email Status

All emails log to console:

```
✅ Email sent successfully via Resend
❌ Failed to send email via Resend: [error]
⚠️  Email not sent: RESEND_API_KEY or FROM_EMAIL not configured
```

---

## 🐛 Troubleshooting

### Emails Not Sending

**Check 1: API Key Set?**

```bash
echo $RESEND_API_KEY
# Should show: re_xxxxx
```

**Check 2: FROM_EMAIL Set?**

```bash
echo $FROM_EMAIL
# Should show: your-email@domain.com
```

**Check 3: Console Logs**
Look for:

- `✅ Email sent successfully` (working)
- `⚠️ Email not sent: RESEND_API_KEY not configured` (not set up)
- `❌ Failed to send email` (configuration error)

**Check 4: Resend Dashboard**
Go to [resend.com/emails](https://resend.com/emails) to see delivery status

---

### Cron Not Running

**Check 1: Vercel Cron Configured?**

```bash
# Check vercel.json exists and has crons
cat vercel.json
```

**Check 2: Deployed to Production?**
Vercel cron only works on production deployments:

```bash
vercel deploy --prod
```

**Check 3: Test Manually**

```bash
curl https://your-app.vercel.app/api/cron/run-agents
```

**Check 4: Vercel Dashboard**
Go to Vercel → Your Project → Settings → Cron Jobs

---

### Agents Not Running

**Check 1: Agents Enabled?**

- Go to `/sara-agents`
- Ensure agents show "Enabled" status

**Check 2: Last Run Time**

- If `lastRunAt` is recent, agent may not be "due" yet
- Wait for frequency period to pass

**Check 3: Query Valid?**

- Test query manually in Insights page
- Check for SQL errors

**Check 4: Data Source Connected?**

- Go to `/data-sources`
- Ensure connection status is "connected"

---

## 📝 Environment Variables Summary

Add these to `.env.local` (development) and Vercel Environment Variables (production):

```env
# Required for email notifications
RESEND_API_KEY=re_your_api_key_here
FROM_EMAIL=your-email@your-domain.com

# Optional but recommended for security
CRON_SECRET=your-random-secret-here

# Already configured (from main setup)
DATABASE_URL=your-database-url
NEXTAUTH_URL=https://your-app.com
NEXTAUTH_SECRET=your-nextauth-secret
OPENAI_API_KEY=your-openai-key
```

---

## ✅ Checklist

**Email Setup:**

- [ ] Install Resend or email provider
- [ ] Set `RESEND_API_KEY` environment variable
- [ ] Set `FROM_EMAIL` environment variable
- [ ] Test by running an agent manually
- [ ] Verify email received

**Automated Execution:**

- [ ] Choose scheduling method (Vercel Cron / External / System)
- [ ] Configure cron job
- [ ] Set `CRON_SECRET` (optional but recommended)
- [ ] Deploy to production
- [ ] Test cron endpoint manually
- [ ] Wait for scheduled run and verify

**Verification:**

- [ ] Check agent "Last Run" updates automatically
- [ ] Verify emails arrive on schedule
- [ ] Monitor console logs for errors
- [ ] Test with multiple agents

---

## 🎉 Success!

Once set up, your SARA Agents will:

1. ✅ Run automatically on schedule
2. ✅ Send email notifications
3. ✅ Store historical results
4. ✅ Work in the background without manual intervention

Your agents are now fully automated! 🚀

---

**Need Help?**

- Resend Docs: https://resend.com/docs
- Vercel Cron Docs: https://vercel.com/docs/cron-jobs
- Check console logs for detailed error messages
