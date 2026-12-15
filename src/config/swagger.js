const env = require('./env');

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'Nafs API',
    version: '2.2.0',
    description:
      'REST APIs for the Nafs mobile therapist + client platform. Includes email OTP verification, shared onboarding, role-aware profiles, dashboard summaries, and Stripe Checkout payments.',
  },
  servers: [
    { url: 'https://myva.ae/api/v1', description: 'Production (myva.ae)' },
    { url: `${env.app.url}/api/v1`, description: 'Current host' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': { get: { security: [], summary: 'Health', responses: { 200: { description: 'OK' } } } },
    '/app/bootstrap': { get: { security: [], summary: 'App bootstrap / language', responses: { 200: { description: 'OK' } } } },
    '/auth/login': { post: { security: [], summary: 'Login', responses: { 200: { description: 'OK' } } } },
    '/auth/social': {
      post: {
        security: [],
        summary:
          'Google/Apple sign-in: verify Firebase ID token, find-or-create NAFS user, return JWT + is_new_user',
        responses: {
          200: { description: 'Signed in (existing)' },
          201: { description: 'Signed in (new user created)' },
        },
      },
    },
    '/auth/register': {
      post: {
        security: [],
        summary: 'Register therapist or client (sends email verification OTP)',
        responses: { 201: { description: 'Created' } },
      },
    },
    '/auth/verify-email': {
      post: { security: [], summary: 'Verify email with OTP', responses: { 200: { description: 'OK' } } },
    },
    '/auth/resend-verification': {
      post: { security: [], summary: 'Resend email verification OTP', responses: { 200: { description: 'OK' } } },
    },
    '/auth/forgot-password': {
      post: { security: [], summary: 'Send password-reset OTP email', responses: { 200: { description: 'OK' } } },
    },
    '/auth/delete-account': {
      post: {
        summary:
          'Permanently delete the signed-in account (CASCADE). Optional body: { password?, reason? }',
        responses: { 200: { description: 'Deleted' } },
      },
    },
    '/auth/me': {
      get: {
        summary: 'Current user + role profile (therapist_profiles or client_profiles) + onboarding',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/onboarding': {
      get: { summary: 'Get onboarding state (client or therapist)', responses: { 200: { description: 'OK' } } },
      put: { summary: 'Save onboarding/setup data (role from JWT)', responses: { 200: { description: 'OK' } } },
    },
    '/profile': {
      get: {
        summary:
          'Get profile (therapist includes licenses, degrees, certifications, profile.cv_url)',
        responses: { 200: { description: 'OK' } },
      },
      patch: {
        summary: 'Update profile; therapist may sync licenses/degrees/certifications arrays',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/profile/cv': {
      post: { summary: 'Upload therapist CV (multipart field cv)', responses: { 200: { description: 'OK' } } },
      delete: { summary: 'Remove therapist CV', responses: { 200: { description: 'OK' } } },
    },
    '/profile/cv/{userId}': {
      get: { summary: 'Download CV (owner or admin)', responses: { 200: { description: 'File' } } },
    },
    '/application/identity': { put: { summary: 'Therapist application identity step', responses: { 200: { description: 'OK' } } } },
    '/application/submit': { post: { summary: 'Submit therapist application', responses: { 200: { description: 'OK' } } } },
    '/home/dashboard': {
      get: {
        summary:
          'Role-aware home dashboard. Client includes today_tasks (mood/journal/session) plus today_exercises / my_plan (real exercise ids).',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/sessions': {
      get: { summary: 'List sessions', responses: { 200: { description: 'OK' } } },
      post: { summary: 'Book session', responses: { 201: { description: 'Created' } } },
    },
    '/clients': {
      get: { summary: 'List clients', responses: { 200: { description: 'OK' } } },
      post: { summary: 'Create client', responses: { 201: { description: 'Created' } } },
    },
    '/wallet': { get: { summary: 'Wallet balance', responses: { 200: { description: 'OK' } } } },
    '/payment-methods': {
      get: { summary: 'Saved payment methods (Figma Payment Methods)', responses: { 200: { description: 'OK' } } },
      post: { summary: 'Add payment method', responses: { 201: { description: 'Created' } } },
    },
    '/payment-methods/{id}': {
      patch: { summary: 'Edit / set default payment method', responses: { 200: { description: 'OK' } } },
      delete: { summary: 'Remove payment method', responses: { 200: { description: 'OK' } } },
    },
    '/billing-history': { get: { summary: 'Billing history (Figma)', responses: { 200: { description: 'OK' } } } },
    '/payments/options': {
      get: {
        summary: 'Checkout payment rails + Stripe publishable key (provider: stripe when configured)',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/payments/return': {
      get: {
        security: [],
        summary: 'Stripe Checkout redirect target for the app webview',
        responses: { 200: { description: 'HTML return page' } },
      },
    },
    '/payments/{bookingId}/status': {
      get: {
        summary: 'Poll booking payment status (auto-confirms when Stripe session is paid)',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/payments/stripe/webhook': {
      post: {
        security: [],
        summary: 'Stripe webhook (checkout.session.completed) — confirms booking after pay',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/payments/webhook': {
      post: {
        security: [],
        summary: 'Legacy Moyasar webhook (fallback when Stripe is off)',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/admin/stripe-status': {
      get: {
        security: [],
        summary: 'Stripe configured / live_mode status (requires X-Setup-Key)',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/admin/stripe-config': {
      post: {
        security: [],
        summary: 'Save Stripe publishable + secret keys to app_secrets (requires X-Setup-Key)',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/payouts': {
      get: { summary: 'List payout requests', responses: { 200: { description: 'OK' } } },
      post: { summary: 'Request payout', responses: { 201: { description: 'Created' } } },
    },
    '/vacations': {
      get: { summary: 'List vacation blocks', responses: { 200: { description: 'OK' } } },
      post: { summary: 'Create vacation', responses: { 201: { description: 'Created' } } },
    },
    '/chats': { get: { summary: 'Chat threads', responses: { 200: { description: 'OK' } } } },
    '/ai/conversations': {
      get: { summary: 'List Mira AI conversations for current user', responses: { 200: { description: 'OK' } } },
      post: { summary: 'Create empty AI conversation', responses: { 201: { description: 'Created' } } },
    },
    '/ai/conversations/{id}': {
      patch: { summary: 'Rename AI conversation', responses: { 200: { description: 'OK' } } },
      delete: { summary: 'Delete AI conversation + messages', responses: { 200: { description: 'OK' } } },
    },
    '/ai/conversations/{id}/messages': {
      get: { summary: 'AI conversation message history', responses: { 200: { description: 'OK' } } },
      post: { summary: 'Append user/assistant messages', responses: { 201: { description: 'Created' } } },
    },
    '/mood/checkins': {
      get: { summary: 'List mood check-ins', responses: { 200: { description: 'OK' } } },
      post: { summary: 'Create mood check-in', responses: { 201: { description: 'Created' } } },
    },
    '/mood/detector': { post: { summary: 'Save mood detector result', responses: { 201: { description: 'Created' } } } },
    '/journals': {
      get: {
        summary:
          'List journal entries (block_count + preview_block; search q also matches text blocks)',
        responses: { 200: { description: 'OK' } },
      },
      post: {
        summary:
          'Create journal entry with ordered blocks[] (text|audio|image|video). Upload media via POST /privacy/media/upload with purpose=journal first. Legacy body/media_url/notes/media still accepted.',
        responses: { 201: { description: 'Created' } },
      },
    },
    '/journals/prompt': {
      get: {
        summary: 'Next unanswered rotating journal prompt for this user',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/journals/{id}': {
      get: {
        summary: 'Get journal entry with ordered blocks[] (legacy body + media_url kept)',
        responses: { 200: { description: 'OK' } },
      },
      put: {
        summary:
          'Update journal entry. If blocks[] is sent, replaces all blocks; omitted blocks leave existing ones unchanged. Accepts prompt_id.',
        responses: { 200: { description: 'OK' } },
      },
      delete: {
        summary: 'Delete journal entry and attached journal media files',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/journal-prompts': {
      get: { summary: 'Admin: list journal prompts', responses: { 200: { description: 'OK' } } },
      post: { summary: 'Admin: create journal prompt', responses: { 201: { description: 'Created' } } },
    },
    '/assessments': {
      get: { summary: 'List assessments', responses: { 200: { description: 'OK' } } },
      post: { summary: 'Start assessment', responses: { 201: { description: 'Created' } } },
    },
    '/goals': {
      get: { summary: 'Get user goals', responses: { 200: { description: 'OK' } } },
      put: { summary: 'Save user goals', responses: { 200: { description: 'OK' } } },
    },
    '/exercises': {
      get: {
        summary: 'Exercise library (DB catalogue; includes audio_url / video_url / media_url)',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/admin/panel/exercises': {
      get: { summary: 'Admin: list exercises (incl. inactive)', responses: { 200: { description: 'OK' } } },
      post: { summary: 'Admin: create exercise', responses: { 201: { description: 'Created' } } },
    },
    '/admin/panel/exercises/{id}': {
      patch: { summary: 'Admin: update exercise metadata', responses: { 200: { description: 'OK' } } },
      delete: {
        summary: 'Admin: permanently delete exercise (catalogue + plan + uploads)',
        responses: { 200: { description: 'Deleted' } },
      },
    },
    '/admin/panel/exercises/{id}/media': {
      post: {
        summary: 'Admin: upload video/audio/thumbnail (multipart file + kind)',
        responses: { 200: { description: 'Uploaded' } },
      },
    },
    '/exercises/{id}': {
      get: {
        summary: 'Exercise detail with playable media_url',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/plan/exercises': {
      get: {
        summary: "List this user's My Plan items (not the full catalogue)",
        responses: { 200: { description: 'OK' } },
      },
      post: {
        summary: 'Add exercise to My Plan ({ exercise_id }, idempotent)',
        responses: { 201: { description: 'Created' }, 200: { description: 'Already on plan' } },
      },
    },
    '/plan/exercises/{exercise_id}': {
      delete: {
        summary: 'Remove exercise from My Plan',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/plan/exercises/{exercise_id}/complete': {
      post: {
        summary: 'Mark a plan exercise complete for today (also logs exercise_completions)',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/progress/summary': {
      get: {
        summary:
          'Progress tab weekly/monthly summary (mood, plan %, exercises, triggers, ai_input). Query: period, tz_offset',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/progress/insight': {
      get: {
        summary: 'Cached Progress AI insight for the current period (or null)',
        responses: { 200: { description: 'OK' } },
      },
      put: {
        summary: 'Upsert Progress AI insight text generated by the app',
        responses: { 200: { description: 'Saved' } },
      },
    },
    '/specialists': { get: { summary: 'Browse specialists', responses: { 200: { description: 'OK' } } } },
    '/bookings': {
      get: { summary: 'My bookings', responses: { 200: { description: 'OK' } } },
      post: { summary: 'Create booking', responses: { 201: { description: 'Created' } } },
    },
    '/bookings/{id}/checkout-summary': {
      get: { summary: 'Figma Checkout screen payload (summary + methods + price)', responses: { 200: { description: 'OK' } } },
    },
    '/bookings/{id}/pay': {
      post: {
        summary: 'Confirm & Pay — opens Stripe Checkout (returns pay_url) or confirms free in dev',
        responses: { 200: { description: 'OK — includes pay_url when Stripe is on' } },
      },
    },
    '/bookings/{id}/checkout': {
      post: { summary: 'Confirm booking after Stripe/Moyasar payment is verified', responses: { 200: { description: 'OK' } } },
    },
    '/devices': {
      get: { summary: 'List devices', responses: { 200: { description: 'OK' } } },
      post: { summary: 'Register device', responses: { 201: { description: 'Created' } } },
    },
    '/notifications/preferences': {
      get: { summary: 'Notification preferences', responses: { 200: { description: 'OK' } } },
      patch: { summary: 'Update notification preferences', responses: { 200: { description: 'OK' } } },
    },
    '/privacy/consents': {
      get: { summary: 'List privacy consents', responses: { 200: { description: 'OK' } } },
      put: { summary: 'Update privacy consents', responses: { 200: { description: 'OK' } } },
    },
    '/privacy/media': {
      get: {
        summary: 'List Voice & Photo recordings (excludes purpose=journal)',
        responses: { 200: { description: 'OK' } },
      },
      post: {
        summary: 'Add a media recording by URL',
        responses: { 201: { description: 'Created' } },
      },
    },
    '/privacy/media/upload': {
      post: {
        summary:
          'Upload audio/photo/video (multipart file + optional thumbnail). purpose=recording|journal. Limits: photo 10MB, audio 25MB, video 100MB. Disk-backed.',
        responses: { 201: { description: 'Saved' } },
      },
    },
    '/privacy/media/{id}/file': {
      get: {
        summary: 'Stream media file (owner only; supports HTTP Range / 206)',
        responses: { 200: { description: 'Binary' }, 206: { description: 'Partial Content' } },
      },
    },
    '/privacy/media/{id}/thumbnail': {
      get: {
        summary: 'Stream media thumbnail (owner only)',
        responses: { 200: { description: 'Binary' } },
      },
    },
    '/privacy/media/{id}': {
      delete: { summary: 'Delete a media recording and its files', responses: { 200: { description: 'OK' } } },
    },
    '/privacy/export': {
      post: { summary: 'Request data export (journal includes blocks)', responses: { 201: { description: 'Created' } } },
    },
    '/privacy/retention': { get: { summary: 'Retention policy', responses: { 200: { description: 'OK' } } } },
    '/faqs': { get: { security: [], summary: 'FAQ list', responses: { 200: { description: 'OK' } } } },
  },
};
