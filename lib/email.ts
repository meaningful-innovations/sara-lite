/**
 * Email notification helper using Resend
 * Docs: https://resend.com/docs/send-with-nextjs
 */

import { Resend } from 'resend';

export interface EmailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

// Initialize Resend (will be undefined if API key not set)
const resend = process.env.RESEND_API_KEY 
  ? new Resend(process.env.RESEND_API_KEY)
  : null;

export async function sendEmail(options: EmailOptions): Promise<void> {
  // Always log for debugging
  console.log('='.repeat(60));
  console.log('📧 EMAIL NOTIFICATION');
  console.log('='.repeat(60));
  console.log(`To: ${options.to}`);
  console.log(`Subject: ${options.subject}`);
  console.log('='.repeat(60));

  // If Resend is configured, send actual email
  if (resend && process.env.FROM_EMAIL) {
    try {
      await resend.emails.send({
        from: process.env.FROM_EMAIL,
        to: options.to,
        subject: options.subject,
        text: options.text,
        html: options.html,
      });
      console.log('✅ Email sent successfully via Resend');
    } catch (error) {
      console.error('❌ Failed to send email via Resend:', error);
      // Don't throw - we don't want email failures to break agent runs
    }
  } else {
    console.log('⚠️  Email not sent: RESEND_API_KEY or FROM_EMAIL not configured');
    console.log('   Set these environment variables to enable email notifications');
  }
  
  console.log('='.repeat(60));
}

export function generateAgentNotificationEmail(
  agentName: string,
  rowCount: number,
  timestamp: Date,
  agentId: string
): EmailOptions {
  const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
  const agentUrl = `${baseUrl}/sara-agents/${agentId}`;

  const subject = `SARA Agent Update: ${agentName}`;
  const text = `
Your SARA Agent "${agentName}" has completed a run.

Results:
- Rows returned: ${rowCount}
- Run time: ${timestamp.toLocaleString()}

View full results and history:
${agentUrl}

---
This is an automated notification from SARA.
  `.trim();

  const html = `
<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background-color: #4F46E5; color: white; padding: 20px; border-radius: 8px 8px 0 0; }
    .content { background-color: #f9fafb; padding: 20px; border: 1px solid #e5e7eb; }
    .results { background-color: white; padding: 15px; border-radius: 6px; margin: 15px 0; }
    .button { display: inline-block; background-color: #4F46E5; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; margin-top: 15px; }
    .footer { text-align: center; color: #6b7280; font-size: 12px; margin-top: 20px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1 style="margin: 0;">SARA Agent Update</h1>
    </div>
    <div class="content">
      <p>Your SARA Agent <strong>"${agentName}"</strong> has completed a run.</p>
      
      <div class="results">
        <h3 style="margin-top: 0;">Results</h3>
        <ul style="list-style: none; padding: 0;">
          <li>📊 <strong>Rows returned:</strong> ${rowCount}</li>
          <li>🕒 <strong>Run time:</strong> ${timestamp.toLocaleString()}</li>
        </ul>
      </div>
      
      <a href="${agentUrl}" class="button">View Full Results</a>
      
      <div class="footer">
        <p>This is an automated notification from SARA.</p>
      </div>
    </div>
  </div>
</body>
</html>
  `.trim();

  return {
    to: '', // Will be set by caller
    subject,
    text,
    html,
  };
}

