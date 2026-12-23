const bcrypt = require('bcryptjs');
const { pool, query } = require('../config/db');

async function runSeed() {
  const passwordHash = await bcrypt.hash('Password123!', 10);

  await query(
    `INSERT INTO users (email, phone, password_hash, full_name, role, locale, is_verified, is_active)
     VALUES (:email, :phone, :password_hash, :full_name, 'therapist', 'en', 1, 1)
     ON DUPLICATE KEY UPDATE
       full_name = VALUES(full_name),
       role = 'therapist',
       password_hash = VALUES(password_hash),
       password_changed_at = NOW(),
       is_verified = 1,
       is_active = 1`,
    {
      email: 'demo@nafs.app',
      phone: '+966500000000',
      password_hash: passwordHash,
      full_name: 'Dr. Sara Alami',
    }
  );

  const users = await query(`SELECT id FROM users WHERE email = :email`, { email: 'demo@nafs.app' });
  const therapistId = users[0].id;

  await query(
    `INSERT INTO therapist_profiles
      (user_id, identity_number, gender, date_of_birth, bio, working_capacity, years_experience, city, country, address, session_fee_default)
     VALUES
      (:user_id, 'ID-998877', 'female', '1988-04-12',
       'Licensed clinical psychologist specializing in anxiety, couples, and trauma-informed care.',
       'individual', 12, 'Riyadh', 'Saudi Arabia', 'Olaya District', 350.00)
     ON DUPLICATE KEY UPDATE bio = VALUES(bio), years_experience = VALUES(years_experience),
       session_fee_default = COALESCE(session_fee_default, VALUES(session_fee_default))`,
    { user_id: therapistId }
  );

  await query(
    `INSERT INTO therapist_applications
      (user_id, status, step, submitted_at, reviewed_at, identity_payload, experience_payload, admin_tech_payload)
     VALUES
      (:user_id, 'approved', 'submitted', NOW(), NOW(), :identity, :experience, :admin_tech)
     ON DUPLICATE KEY UPDATE status = 'approved', step = 'submitted'`,
    {
      user_id: therapistId,
      identity: JSON.stringify({ full_name: 'Dr. Sara Alami', identity_number: 'ID-998877' }),
      experience: JSON.stringify({ years_experience: 12, specializations: ['clinical', 'marriage'] }),
      admin_tech: JSON.stringify({ city: 'Riyadh', video_provider: 'custom' }),
    }
  );

  const specs = [
    ['clinical', 'Clinical Psychologist', 'أخصائي نفسي إكلينيكي'],
    ['marriage', 'Marriage Counseling', 'إرشاد زوجي'],
    ['anxiety', 'Anxiety & Stress', 'القلق والتوتر'],
    ['trauma', 'Trauma Therapy', 'علاج الصدمات'],
    ['child', 'Child & Adolescent', 'الأطفال والمراهقون'],
  ];
  for (const [slug, name_en, name_ar] of specs) {
    await query(
      `INSERT INTO specializations (slug, name_en, name_ar)
       VALUES (:slug, :name_en, :name_ar)
       ON DUPLICATE KEY UPDATE name_en = VALUES(name_en), name_ar = VALUES(name_ar)`,
      { slug, name_en, name_ar }
    );
  }

  const allSpecs = await query(`SELECT id FROM specializations WHERE is_active = 1`);
  for (const s of allSpecs.slice(0, 3)) {
    await query(
      `INSERT IGNORE INTO therapist_specializations (therapist_id, specialization_id)
       VALUES (:tid, :sid)`,
      { tid: therapistId, sid: s.id }
    );
  }

  await query(
    `INSERT INTO therapist_licenses (therapist_id, license_number, expiry_date, issuer)
     SELECT :tid, 'SCFHS-445566', '2028-12-31', 'SCFHS'
     FROM DUAL WHERE NOT EXISTS (
       SELECT 1 FROM therapist_licenses WHERE therapist_id = :tid AND license_number = 'SCFHS-445566'
     )`,
    { tid: therapistId }
  );

  await query(
    `INSERT INTO therapist_degrees (therapist_id, degree_title, institution, year_awarded)
     SELECT :tid, 'PhD Clinical Psychology', 'King Saud University', 2016
     FROM DUAL WHERE NOT EXISTS (
       SELECT 1 FROM therapist_degrees WHERE therapist_id = :tid AND degree_title = 'PhD Clinical Psychology'
     )`,
    { tid: therapistId }
  );

  await query(
    `INSERT INTO wallets (user_id, balance, currency)
     VALUES (:uid, 5240.00, 'SAR')
     ON DUPLICATE KEY UPDATE balance = VALUES(balance)`,
    { uid: therapistId }
  );
  const wallets = await query(`SELECT id FROM wallets WHERE user_id = :uid`, { uid: therapistId });
  const walletId = wallets[0].id;

  const txCount = await query(`SELECT COUNT(*) AS c FROM wallet_transactions WHERE user_id = :uid`, {
    uid: therapistId,
  });
  if (!txCount[0].c) {
    await query(
      `INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, currency, description, reference_type)
       VALUES
       (:wid, :uid, 'session_fee', 350.00, 'SAR', 'Session with Ahmad', 'session'),
       (:wid, :uid, 'session_fee', 350.00, 'SAR', 'Session with Lina', 'session'),
       (:wid, :uid, 'payout', 1000.00, 'SAR', 'Weekly payout', 'payout')`,
      { wid: walletId, uid: therapistId }
    );
  }

  const clients = [
    ['Ahmad Hassan', 'ahmad@example.com', '+966501111111'],
    ['Lina Omar', 'lina@example.com', '+966502222222'],
    ['Yousef Ali', 'yousef@example.com', '+966503333333'],
  ];
  for (const [full_name, email, phone] of clients) {
    const existing = await query(
      `SELECT id FROM therapist_clients WHERE therapist_id = :tid AND email = :email`,
      { tid: therapistId, email }
    );
    if (!existing.length) {
      await query(
        `INSERT INTO therapist_clients (therapist_id, full_name, email, phone, status)
         VALUES (:tid, :full_name, :email, :phone, 'active')`,
        { tid: therapistId, full_name, email, phone }
      );
    }
  }

  const clientRows = await query(`SELECT id, full_name FROM therapist_clients WHERE therapist_id = :tid`, {
    tid: therapistId,
  });
  const sessionCount = await query(`SELECT COUNT(*) AS c FROM sessions WHERE therapist_id = :tid`, {
    tid: therapistId,
  });
  if (!sessionCount[0].c && clientRows.length) {
    const c1 = clientRows[0].id;
    await query(
      `INSERT INTO sessions
        (therapist_id, client_id, title, session_type, status, starts_at, ends_at, duration_minutes, fee_amount, currency, join_url)
       VALUES
        (:tid, :c1, 'Follow-up session', 'video', 'scheduled',
         DATE_ADD(NOW(), INTERVAL 2 HOUR), DATE_ADD(NOW(), INTERVAL 170 MINUTE), 50, 350.00, 'SAR',
         'https://meet.nafs.app/demo-room'),
        (:tid, :c1, 'Initial assessment', 'video', 'completed',
         DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY) + INTERVAL 50 MINUTE, 50, 350.00, 'SAR',
         NULL)`,
      { tid: therapistId, c1 }
    );
  }

  for (let day = 0; day <= 4; day += 1) {
    await query(
      `INSERT INTO availability_slots (therapist_id, weekday, start_time, end_time)
       SELECT :tid, :day, '09:00:00', '17:00:00' FROM DUAL
       WHERE NOT EXISTS (
         SELECT 1 FROM availability_slots WHERE therapist_id = :tid AND weekday = :day
       )`,
      { tid: therapistId, day }
    );
  }

  await query(
    `INSERT INTO payment_methods (user_id, brand, last4, exp_month, exp_year, is_default)
     SELECT :uid, 'visa', '4242', 12, 2028, 1 FROM DUAL
     WHERE NOT EXISTS (SELECT 1 FROM payment_methods WHERE user_id = :uid)`,
    { uid: therapistId }
  );

  const faqCount = await query(`SELECT COUNT(*) AS c FROM faqs`);
  if (!faqCount[0].c) {
    await query(
      `INSERT INTO faqs (question_en, answer_en, question_ar, answer_ar, sort_order) VALUES
       ('How do I join a video session?', 'Open Home or Calendar and tap Join on the upcoming session card.',
        'كيف أنضم لجلسة فيديو؟', 'افتح الرئيسية أو التقويم واضغط انضمام على بطاقة الجلسة.', 1),
       ('When do I get paid?', 'Session earnings are added to your wallet after completed sessions. Request a payout from the Earnings tab; requests are reviewed within 3-5 business days.',
        'متى أحصل على مستحقاتي؟', 'تُضاف الأرباح بعد اكتمال الجلسات ويتم التحويل أسبوعياً.', 2)`
    );
  }

  // Categorise the starter FAQs and add therapist-facing ones (idempotent).
  await query(
    `UPDATE faqs SET category = 'telehealth' WHERE category IS NULL AND question_en = 'How do I join a video session?'`
  );
  await query(
    `UPDATE faqs SET category = 'earnings' WHERE category IS NULL AND question_en = 'When do I get paid?'`
  );
  const therapistFaqs = [
    ['earnings', 'What is the minimum payout amount?', 'You can request a payout once your available balance reaches the minimum shown on the Earnings tab.', 10],
    ['earnings', 'What happens if a payout is rejected?', 'The amount is returned to your wallet and you are notified in the app.', 11],
    ['bookings', 'How do I cancel or reschedule a session?', 'Open the session from the Calendar tab and choose cancel; contact the client to agree a new time.', 12],
    ['bookings', 'Where do I add notes for a session?', 'On the Calendar tab, tap View Notes on the session card to read or add notes.', 13],
    ['telehealth', 'What if the video connection drops during a session?', 'Rejoin from the session card. If the problem continues, switch to an audio session and report the issue from Settings.', 14],
    ['compliance', 'How is client data protected?', 'Client information is confidential and only visible to you and the platform as described in the Privacy Policy.', 15],
    ['compliance', 'Why is my license marked as pending?', 'Credentials are reviewed by the Nafs team; you will be notified once verification is complete.', 16],
  ];
  for (const [category, q, a, order] of therapistFaqs) {
    await query(
      `INSERT INTO faqs (question_en, answer_en, category, audience, sort_order)
       SELECT :q, :a, :category, 'therapist', :order FROM DUAL
       WHERE NOT EXISTS (SELECT 1 FROM faqs WHERE question_en = :q)`,
      { q, a, category, order }
    );
  }

  await query(
    `INSERT INTO policies (slug, title_en, body_en, title_ar, body_ar)
     VALUES
     ('privacy', 'Privacy Policy', 'Read the full Nafs Privacy Policy at https://myva.ae/privacy-policy/. It covers the website and the Nafs mobile app, including wellbeing data, Mira, optional photo mood check, and account deletion.',
      'سياسة الخصوصية', 'اقرأ سياسة خصوصية نفس كاملة على https://myva.ae/privacy-policy/. وهي تغطي الموقع وتطبيق نفس، بما في ذلك بيانات الرفاهية ومساعد ميرا وفحص المزاج الاختياري بالصورة وحذف الحساب.'),
     ('terms', 'Terms of Use', 'By using Nafs you agree to platform terms for telehealth practice.',
      'شروط الاستخدام', 'باستخدام نفس فإنك توافق على شروط المنصة.')
     ON DUPLICATE KEY UPDATE title_en = VALUES(title_en)`
  );

  // Therapist-facing platform policies (idempotent).
  const therapistPolicies = [
    ['clinical-conduct', 'Clinical Conduct', 'Therapists must practise within their licensed scope, keep accurate session notes and escalate safeguarding concerns immediately.', 10],
    ['cancellation', 'Cancellation & No-show Policy', 'Cancel or reschedule at least 24 hours before a session. Sessions missed by the client without notice may be marked as no-show.', 11],
    ['payouts', 'Payouts & Fees', 'Session fees are credited to your wallet once a session is completed. Payouts are reviewed by the Nafs team and settle to your bank account.', 12],
    ['telehealth', 'Telehealth Standards', 'Conduct video and audio sessions from a private location with a stable connection and keep recordings only where the client has consented.', 13],
  ];
  for (const [slug, title, body, order] of therapistPolicies) {
    await query(
      `INSERT INTO policies (slug, title_en, body_en, audience, sort_order)
       VALUES (:slug, :title, :body, 'therapist', :order)
       ON DUPLICATE KEY UPDATE audience = 'therapist'`,
      { slug, title, body, order }
    );
  }

  // Demo client (patient) for mood / journal / booking flows.
  // Always force role=client + known password so polluted test accounts can be repaired.
  await query(
    `INSERT INTO users (email, phone, password_hash, full_name, role, locale, is_verified, is_active)
     VALUES (:email, :phone, :password_hash, :full_name, 'client', 'en', 1, 1)
     ON DUPLICATE KEY UPDATE
       full_name = VALUES(full_name),
       role = 'client',
       phone = VALUES(phone),
       password_hash = VALUES(password_hash),
       password_changed_at = NOW(),
       is_verified = 1,
       is_active = 1`,
    {
      email: 'client@nafs.app',
      phone: '+966504444444',
      password_hash: passwordHash,
      full_name: 'Noura Client',
    }
  );
  const clientUsers = await query(`SELECT id FROM users WHERE email = :email`, {
    email: 'client@nafs.app',
  });
  const clientUserId = clientUsers[0].id;

  // Strip therapist leftovers if this account was flipped to therapist during testing.
  await query(`DELETE FROM therapist_specializations WHERE therapist_id = :uid`, { uid: clientUserId }).catch(
    () => {}
  );
  await query(`DELETE FROM therapist_licenses WHERE therapist_id = :uid`, { uid: clientUserId }).catch(() => {});
  await query(`DELETE FROM therapist_degrees WHERE therapist_id = :uid`, { uid: clientUserId }).catch(() => {});
  await query(`DELETE FROM therapist_applications WHERE user_id = :uid`, { uid: clientUserId }).catch(() => {});
  await query(`DELETE FROM therapist_profiles WHERE user_id = :uid`, { uid: clientUserId }).catch(() => {});

  await query(
    `INSERT INTO client_profiles
      (user_id, gender, city, country, preferred_language, preferred_therapist_gender, concerns, about, onboarding_completed)
     VALUES
      (:uid, 'female', 'Riyadh', 'Saudi Arabia', 'en', 'any', :concerns, 'Demo client account', 1)
     ON DUPLICATE KEY UPDATE
       gender = VALUES(gender),
       city = VALUES(city),
       country = VALUES(country),
       preferred_language = VALUES(preferred_language),
       preferred_therapist_gender = VALUES(preferred_therapist_gender),
       concerns = VALUES(concerns),
       about = VALUES(about),
       onboarding_completed = 1`,
    { uid: clientUserId, concerns: JSON.stringify(['anxiety', 'sleep']) }
  );
  await query(
    `INSERT INTO user_onboarding (user_id, role, step, completed, completed_at, payload)
     VALUES (:uid, 'client', 'done', 1, NOW(), :payload)
     ON DUPLICATE KEY UPDATE
       role = 'client',
       completed = 1,
       step = 'done',
       completed_at = NOW(),
       payload = VALUES(payload)`,
    {
      uid: clientUserId,
      payload: JSON.stringify({ goals: ['Sleep better', 'Reduce anxiety'], completed: true }),
    }
  );
  await query(
    `INSERT INTO user_onboarding (user_id, role, step, completed, completed_at)
     VALUES (:uid, 'therapist', 'done', 1, NOW())
     ON DUPLICATE KEY UPDATE completed = 1, step = 'done'`,
    { uid: therapistId }
  );

  // Progress tab sample: ~7 days of check-ins (causes + symptoms in tags) + exercise completions.
  const moodCount = await query(`SELECT COUNT(*) AS c FROM mood_checkins WHERE user_id = :uid`, {
    uid: clientUserId,
  });
  if (Number(moodCount[0].c) < 5) {
    const progressMoods = [
      { daysAgo: 6, mood: 'nervous', tags: ['Work', 'Racing Thoughts'] },
      { daysAgo: 5, mood: 'tired', tags: ['Studies', 'Fatigue'] },
      { daysAgo: 4, mood: 'calm', tags: ['Family'] },
      { daysAgo: 3, mood: 'happy', tags: ['Sleep'] },
      { daysAgo: 2, mood: 'sad', tags: ['Loneliness', 'Want to Cry'] },
      { daysAgo: 1, mood: 'balanced', tags: ['Work', 'Health'] },
      { daysAgo: 0, mood: 'calm', tags: ['Work'] },
    ];
    for (const row of progressMoods) {
      await query(
        `INSERT INTO mood_checkins (user_id, mood, intensity, note, tags, checked_in_at)
         VALUES (:uid, :mood, :intensity, :note, :tags, DATE_SUB(UTC_TIMESTAMP(), INTERVAL :days DAY))`,
        {
          uid: clientUserId,
          mood: row.mood,
          intensity: 6,
          note: 'Progress seed check-in',
          tags: JSON.stringify(row.tags),
          days: row.daysAgo,
        }
      );
    }
  }

  // Ensure My Plan items + completion history for Progress cards.
  for (const exerciseId of ['box_breathing', 'evening_wind_down', 'understand_yourself']) {
    await query(
      `INSERT INTO user_exercise_plan (user_id, exercise_id, scheduled_for, added_at)
       VALUES (:uid, :exercise_id, NULL, DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 DAY))
       ON DUPLICATE KEY UPDATE exercise_id = VALUES(exercise_id)`,
      { uid: clientUserId, exercise_id: exerciseId }
    );
  }
  const completionCount = await query(
    `SELECT COUNT(*) AS c FROM exercise_completions WHERE user_id = :uid`,
    { uid: clientUserId }
  ).catch(() => [{ c: 0 }]);
  if (Number(completionCount[0]?.c || 0) < 5) {
    const completions = [
      { daysAgo: 6, exercise_id: 'box_breathing' },
      { daysAgo: 5, exercise_id: 'box_breathing' },
      { daysAgo: 4, exercise_id: 'evening_wind_down' },
      { daysAgo: 3, exercise_id: 'box_breathing' },
      { daysAgo: 2, exercise_id: 'understand_yourself' },
      { daysAgo: 1, exercise_id: 'box_breathing' },
      { daysAgo: 0, exercise_id: 'box_breathing' },
      { daysAgo: 0, exercise_id: 'evening_wind_down' },
    ];
    for (const row of completions) {
      await query(
        `INSERT INTO exercise_completions (user_id, exercise_id, completed_at)
         VALUES (:uid, :exercise_id, DATE_SUB(UTC_TIMESTAMP(), INTERVAL :days DAY))`,
        { uid: clientUserId, exercise_id: row.exercise_id, days: row.daysAgo }
      );
      await query(
        `UPDATE user_exercise_plan SET completed_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL :days DAY)
         WHERE user_id = :uid AND exercise_id = :exercise_id`,
        { uid: clientUserId, exercise_id: row.exercise_id, days: row.daysAgo }
      );
    }
  }

  const journalCount = await query(`SELECT COUNT(*) AS c FROM journal_entries WHERE user_id = :uid`, {
    uid: clientUserId,
  });
  if (!journalCount[0].c) {
    await query(
      `INSERT INTO journal_entries (user_id, entry_type, title, body, mood_tag, is_pinned, entry_date)
       VALUES (:uid, 'gratitude', 'Three good things', 'Family call, tea, finished work early.', 'grateful', 1, CURDATE())`,
      { uid: clientUserId }
    );
  }
  // A few more journal rows so Progress ai_input.journal_entries is non-trivial.
  const journalExtra = await query(`SELECT COUNT(*) AS c FROM journal_entries WHERE user_id = :uid`, {
    uid: clientUserId,
  });
  if (Number(journalExtra[0].c) < 4) {
    for (let i = 1; i <= 3; i += 1) {
      await query(
        `INSERT INTO journal_entries (user_id, entry_type, title, body, mood_tag, is_pinned, entry_date)
         VALUES (:uid, 'text', :title, :body, 'calm', 0, DATE_SUB(CURDATE(), INTERVAL :days DAY))`,
        {
          uid: clientUserId,
          title: `Progress note ${i}`,
          body: `Seed journal entry ${i}`,
          days: i,
        }
      );
    }
  }

  // Rotating journal prompts (idempotent seed for the backend-managed pool)
  const promptSeed = [
    [1, 'What are you grateful for today?', 'ما الذي تشعر بالامتنان له اليوم؟'],
    [2, 'What emotion showed up most strongly for you today?', 'ما هو الشعور الذي ظهر بقوة أكبر اليوم؟'],
    [3, 'Describe one moment you want to remember.', 'صف لحظة واحدة تريد أن تتذكرها.'],
    [4, 'What is one thing you can let go of right now?', 'ما الشيء الذي يمكنك التخلي عنه الآن؟'],
    [5, 'How did you take care of yourself today?', 'كيف اعتنيت بنفسك اليوم؟'],
  ];
  for (const [sort, en, ar] of promptSeed) {
    const existing = await query(`SELECT id FROM journal_prompts WHERE text_en = :en LIMIT 1`, { en });
    if (!existing.length) {
      await query(
        `INSERT INTO journal_prompts (text_en, text_ar, sort_order, is_active)
         VALUES (:en, :ar, :sort, 1)`,
        { en, ar, sort }
      );
    }
  }

  await query(
    `INSERT INTO user_goals (user_id, goals)
     VALUES (:uid, :goals)
     ON DUPLICATE KEY UPDATE goals = VALUES(goals)`,
    { uid: clientUserId, goals: JSON.stringify(['Sleep better', 'Reduce anxiety', 'Weekly check-in']) }
  );

  await query(
    `INSERT INTO notification_preferences (user_id)
     VALUES (:uid)
     ON DUPLICATE KEY UPDATE user_id = user_id`,
    { uid: clientUserId }
  );
  await query(
    `INSERT INTO notification_preferences (user_id)
     VALUES (:uid)
     ON DUPLICATE KEY UPDATE user_id = user_id`,
    { uid: therapistId }
  );

  await query(
    `INSERT INTO user_consents (user_id, consent_key, enabled)
     VALUES
       (:uid, 'mood_detector', 1),
       (:uid, 'session_recording', 0),
       (:uid, 'ai_insights', 1)
     ON DUPLICATE KEY UPDATE enabled = VALUES(enabled)`,
    { uid: clientUserId }
  );

  // Platform admin for https://myva.ae/admin/
  await query(
    `INSERT INTO users (email, phone, password_hash, full_name, role, locale, is_verified, is_active)
     VALUES (:email, :phone, :password_hash, :full_name, 'admin', 'en', 1, 1)
     ON DUPLICATE KEY UPDATE
       role = 'admin',
       is_verified = 1,
       is_active = 1,
       password_hash = VALUES(password_hash),
       full_name = VALUES(full_name)`,
    {
      email: 'admin@myva.ae',
      phone: '+971500000001',
      password_hash: passwordHash,
      full_name: 'Nafs Admin',
    }
  );

  return {
    therapist: { email: 'demo@nafs.app', password: 'Password123!' },
    client: { email: 'client@nafs.app', password: 'Password123!' },
    admin: { email: 'admin@myva.ae', password: 'Password123!' },
  };
}

if (require.main === module) {
  runSeed()
    .then((accounts) => {
      console.log('Seed complete.');
      console.log(`  Therapist: ${accounts.therapist.email} / ${accounts.therapist.password}`);
      console.log(`  Client:    ${accounts.client.email} / ${accounts.client.password}`);
      console.log(`  Admin:     ${accounts.admin.email} / ${accounts.admin.password}`);
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await pool.end();
    });
}

module.exports = { runSeed };
