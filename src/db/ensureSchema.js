const { pool } = require('../config/db');

/**
 * Idempotent schema patches for live deploys (no DROP / data wipe).
 */
async function ensureSchema() {
  const conn = await pool.getConnection();
  try {
    await conn.query(`SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci`);

    // Hostinger DBs often default to utf8mb4_general_ci while schema.sql uses
    // utf8mb4_unicode_ci. Align live tables so ENUM/string compares succeed.
    for (const table of ['faqs', 'policies', 'sessions', 'vacation_blocks']) {
      try {
        await conn.query(
          `ALTER TABLE \`${table}\` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
        );
      } catch (err) {
        if (err.code !== 'ER_NO_SUCH_TABLE') throw err;
      }
    }

    await conn.query(`
      CREATE TABLE IF NOT EXISTS client_profiles (
        user_id BIGINT UNSIGNED PRIMARY KEY,
        gender ENUM('male','female','unspecified') NOT NULL DEFAULT 'unspecified',
        date_of_birth DATE NULL,
        city VARCHAR(120) NULL,
        country VARCHAR(120) NULL,
        timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Riyadh',
        preferred_language ENUM('en','ar') NOT NULL DEFAULT 'en',
        preferred_therapist_gender ENUM('male','female','any') NOT NULL DEFAULT 'any',
        concerns JSON NULL,
        about TEXT NULL,
        emergency_contact_name VARCHAR(120) NULL,
        emergency_contact_phone VARCHAR(32) NULL,
        onboarding_completed TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_cp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS user_onboarding (
        user_id BIGINT UNSIGNED PRIMARY KEY,
        role ENUM('therapist','client') NOT NULL,
        step VARCHAR(64) NOT NULL DEFAULT 'start',
        payload JSON NULL,
        completed TINYINT(1) NOT NULL DEFAULT 0,
        completed_at DATETIME NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_onb_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS email_outbox (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        to_email VARCHAR(190) NOT NULL,
        subject VARCHAR(200) NOT NULL,
        body TEXT NOT NULL,
        purpose VARCHAR(64) NULL,
        meta JSON NULL,
        status ENUM('queued','sent','failed','logged') NOT NULL DEFAULT 'logged',
        error_message TEXT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_email_outbox_to (to_email)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Default session fee for therapist Admin screen
    try {
      await conn.query(`
        ALTER TABLE therapist_profiles
        ADD COLUMN session_fee_default DECIMAL(12,2) NULL AFTER video_meeting_url
      `);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') throw err;
    }

    // Optional family session fee from consultant setup (consultation_fee.family_session_fee)
    try {
      await conn.query(`
        ALTER TABLE therapist_profiles
        ADD COLUMN family_session_fee DECIMAL(12,2) NULL AFTER session_fee_default
      `);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') throw err;
    }

    // Therapist practice scope (age groups / session formats / modalities) as JSON
    try {
      await conn.query(`
        ALTER TABLE therapist_profiles
        ADD COLUMN practice_scope JSON NULL AFTER session_fee_default
      `);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') throw err;
    }

    // Therapist headline (short tagline) + therapeutic frameworks
    try {
      await conn.query(`
        ALTER TABLE therapist_profiles
        ADD COLUMN headline VARCHAR(120) NULL
      `);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') throw err;
    }
    try {
      await conn.query(`
        ALTER TABLE therapist_profiles
        ADD COLUMN frameworks JSON NULL
      `);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') throw err;
    }

    // FAQ category + audience (therapist / client)
    try {
      await conn.query(`ALTER TABLE faqs ADD COLUMN category VARCHAR(40) NULL AFTER answer_ar`);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }
    try {
      await conn.query(
        `ALTER TABLE faqs ADD COLUMN audience ENUM('all','therapist','client') NOT NULL DEFAULT 'all' AFTER category`
      );
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }

    await conn.query(`
      CREATE TABLE IF NOT EXISTS session_reviews (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        session_id BIGINT UNSIGNED NOT NULL UNIQUE,
        therapist_id BIGINT UNSIGNED NOT NULL,
        client_user_id BIGINT UNSIGNED NOT NULL,
        rating TINYINT UNSIGNED NOT NULL,
        comment VARCHAR(500) NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_review_therapist (therapist_id),
        CONSTRAINT fk_review_session FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
        CONSTRAINT fk_review_therapist FOREIGN KEY (therapist_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_review_client FOREIGN KEY (client_user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await conn.query(`
      CREATE TABLE IF NOT EXISTS revoked_tokens (
        token_hash CHAR(64) PRIMARY KEY,
        expires_at DATETIME NOT NULL,
        INDEX idx_revoked_expires (expires_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await conn.query(`
      CREATE TABLE IF NOT EXISTS session_calls (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        session_id BIGINT UNSIGNED NOT NULL,
        caller_id BIGINT UNSIGNED NOT NULL,
        callee_id BIGINT UNSIGNED NOT NULL,
        status ENUM('ringing','accepted','declined','missed','cancelled') NOT NULL DEFAULT 'ringing',
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        answered_at DATETIME NULL,
        INDEX idx_call_session (session_id, status),
        INDEX idx_call_callee (callee_id, status),
        CONSTRAINT fk_call_session FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
        CONSTRAINT fk_call_caller FOREIGN KEY (caller_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_call_callee FOREIGN KEY (callee_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await conn.query(`
      CREATE TABLE IF NOT EXISTS credential_documents (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        therapist_id BIGINT UNSIGNED NOT NULL,
        owner_type ENUM('license','degree','certification') NOT NULL,
        owner_id BIGINT UNSIGNED NOT NULL,
        filename VARCHAR(190) NOT NULL,
        mime VARCHAR(60) NOT NULL,
        data MEDIUMBLOB NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_cred_doc_owner (owner_type, owner_id),
        CONSTRAINT fk_cred_doc_therapist FOREIGN KEY (therapist_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    // Existing DBs may still have the 2-value ENUM — widen it for certifications.
    try {
      await conn.query(
        `ALTER TABLE credential_documents
         MODIFY owner_type ENUM('license','degree','certification') NOT NULL`
      );
    } catch (err) {
      if (err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }

    await conn.query(`
      CREATE TABLE IF NOT EXISTS user_avatars (
        user_id BIGINT UNSIGNED PRIMARY KEY,
        mime VARCHAR(40) NOT NULL,
        data MEDIUMBLOB NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_avatar_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS therapist_certifications (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        therapist_id BIGINT UNSIGNED NOT NULL,
        certification_title VARCHAR(160) NOT NULL,
        issuing_body VARCHAR(160) NOT NULL,
        year_awarded INT NULL,
        document_url VARCHAR(500) NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_cert_therapist FOREIGN KEY (therapist_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS therapist_cvs (
        therapist_id BIGINT UNSIGNED PRIMARY KEY,
        filename VARCHAR(190) NOT NULL,
        mime VARCHAR(60) NOT NULL,
        data MEDIUMBLOB NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_cv_therapist FOREIGN KEY (therapist_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    try {
      await conn.query(`ALTER TABLE therapist_degrees ADD COLUMN certifies_age_group VARCHAR(20) NULL AFTER year_awarded`);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') throw err;
    }

    try {
      await conn.query(`ALTER TABLE users ADD COLUMN password_changed_at TIMESTAMP NULL`);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') throw err;
    }

    // Social sign-in (Google / Apple via Firebase) — password_hash may be NULL
    try {
      await conn.query(`ALTER TABLE users MODIFY password_hash VARCHAR(255) NULL`);
    } catch (err) {
      if (err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }

    await conn.query(`
      CREATE TABLE IF NOT EXISTS social_identities (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        user_id BIGINT UNSIGNED NOT NULL,
        provider VARCHAR(20) NOT NULL,
        provider_uid VARCHAR(255) NOT NULL,
        email VARCHAR(255) NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_provider_uid (provider, provider_uid),
        KEY idx_social_user (user_id),
        CONSTRAINT fk_social_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Mira AI Assistant saved conversations (separate from therapist chat_threads)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS ai_conversations (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        user_id BIGINT UNSIGNED NOT NULL,
        title VARCHAR(120) NULL,
        last_message_at DATETIME NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_aic_user_last (user_id, last_message_at),
        CONSTRAINT fk_aic_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await conn.query(`
      CREATE TABLE IF NOT EXISTS ai_messages (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        conversation_id BIGINT UNSIGNED NOT NULL,
        role ENUM('user','assistant') NOT NULL,
        content TEXT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_aim_conv (conversation_id, id),
        CONSTRAINT fk_aim_conv FOREIGN KEY (conversation_id) REFERENCES ai_conversations(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Specialization icons + the therapeutic modalities catalogue
    try {
      await conn.query(`ALTER TABLE specializations ADD COLUMN icon VARCHAR(40) NULL AFTER name_ar`);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') throw err;
    }
    await conn.query(`
      CREATE TABLE IF NOT EXISTS modalities (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        slug VARCHAR(40) NOT NULL UNIQUE,
        name_en VARCHAR(120) NOT NULL,
        name_ar VARCHAR(120) NULL,
        sort_order INT NOT NULL DEFAULT 0,
        is_active TINYINT(1) NOT NULL DEFAULT 1
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await conn.query(`
      INSERT IGNORE INTO modalities (slug, name_en, name_ar, sort_order) VALUES
        ('cbt', 'Cognitive Behavioral (CBT)', 'العلاج المعرفي السلوكي', 1),
        ('emdr', 'EMDR Therapy', 'العلاج بإزالة التحسس وإعادة المعالجة', 2),
        ('act', 'Acceptance & Commitment (ACT)', 'العلاج بالقبول والالتزام', 3),
        ('psychodynamic', 'Psychodynamic Therapy', 'العلاج الديناميكي النفسي', 4),
        ('mbct', 'Mindfulness-Based (MBCT)', 'العلاج المعرفي القائم على اليقظة', 5),
        ('dbt', 'Dialectical Behavior (DBT)', 'العلاج الجدلي السلوكي', 6),
        ('sfbt', 'Solution-Focused (SFBT)', 'العلاج الموجه نحو الحلول', 7),
        ('cft', 'Compassion-Focused (CFT)', 'العلاج المرتكز على التعاطف', 8)
    `);
    await conn.query(`
      UPDATE specializations SET icon = CASE slug
        WHEN 'anxiety' THEN 'anxiety' WHEN 'trauma' THEN 'trauma' WHEN 'marriage' THEN 'heart'
        WHEN 'child' THEN 'child' WHEN 'clinical' THEN 'clinical' ELSE icon END
      WHERE icon IS NULL
    `);

    try {
      await conn.query(`ALTER TABLE therapist_profiles ADD COLUMN session_duration_minutes INT NOT NULL DEFAULT 50`);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') throw err;
    }

    for (const [col, def] of [['bank_name', 'VARCHAR(120)'], ['bank_account_holder', 'VARCHAR(120)'], ['iban', 'VARCHAR(40)']]) {
      try {
        await conn.query(`ALTER TABLE therapist_profiles ADD COLUMN ${col} ${def} NULL`);
      } catch (err) {
        if (err.code !== 'ER_DUP_FIELDNAME') throw err;
      }
    }

    // Therapist languages (native + other spoken)
    try {
      await conn.query(`ALTER TABLE therapist_profiles ADD COLUMN native_language VARCHAR(40) NULL`);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') throw err;
    }
    try {
      await conn.query(`ALTER TABLE therapist_profiles ADD COLUMN languages JSON NULL`);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') throw err;
    }

    // Remember which sessions / bookings a vacation block cancelled so deleting
    // the block can restore them.
    for (const table of ['sessions', 'bookings']) {
      try {
        await conn.query(`ALTER TABLE ${table} ADD COLUMN cancelled_by_vacation_id BIGINT UNSIGNED NULL`);
      } catch (err) {
        if (err.code !== 'ER_DUP_FIELDNAME' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
      }
    }

    // The payout FAQ used to say "weekly"; payouts are on request (3-5 business days).
    await conn.query(
      `UPDATE faqs SET answer_en = 'Session earnings are added to your wallet after completed sessions. Request a payout from the Earnings tab; requests are reviewed within 3-5 business days.'
       WHERE question_en = 'When do I get paid?' AND answer_en LIKE '%weekly%'`
    ).catch(() => {});

    for (const col of ['start_time', 'end_time']) {
      try {
        await conn.query(`ALTER TABLE vacation_blocks ADD COLUMN ${col} TIME NULL`);
      } catch (err) {
        if (err.code !== 'ER_DUP_FIELDNAME' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
      }
    }

    try {
      await conn.query(`ALTER TABLE bookings ADD COLUMN payment_invoice_id VARCHAR(255) NULL`);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') throw err;
    }
    try {
      await conn.query(`ALTER TABLE bookings ADD COLUMN payment_id VARCHAR(255) NULL, ADD UNIQUE KEY uq_booking_payment (payment_id)`);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME' && err.code !== 'ER_DUP_KEYNAME') throw err;
    }
    // Stripe Checkout session ids (cs_test_/cs_live_) regularly exceed 64 chars.
    // Widen existing Hostinger columns that were created as VARCHAR(64).
    for (const col of ['payment_invoice_id', 'payment_id']) {
      try {
        await conn.query(`ALTER TABLE bookings MODIFY COLUMN ${col} VARCHAR(255) NULL`);
      } catch (err) {
        if (err.code !== 'ER_BAD_FIELD_ERROR' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
      }
    }
    // Figma Checkout price summary: session fee + client service fee = total.
    for (const [col, def] of [
      ['service_fee', 'DECIMAL(12,2) NOT NULL DEFAULT 0'],
      ['total_amount', 'DECIMAL(12,2) NULL'],
    ]) {
      try {
        await conn.query(`ALTER TABLE bookings ADD COLUMN ${col} ${def}`);
      } catch (err) {
        if (err.code !== 'ER_DUP_FIELDNAME') throw err;
      }
    }
    try {
      await conn.query(
        `ALTER TABLE payment_methods ADD COLUMN method_type ENUM('card','apple_pay','google_pay') NOT NULL DEFAULT 'card' AFTER brand`
      );
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }

    for (const [col, def] of [['reply', 'TEXT'], ['replied_at', 'TIMESTAMP']]) {
      try {
        await conn.query(`ALTER TABLE contact_messages ADD COLUMN ${col} ${def} NULL`);
      } catch (err) {
        if (err.code !== 'ER_DUP_FIELDNAME' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
      }
    }

    for (const [col, def] of [
      ['device_info', 'JSON'], ['screenshot_mime', 'VARCHAR(40)'], ['screenshot', 'MEDIUMBLOB'],
      ['resolution', 'TEXT'], ['resolved_at', 'TIMESTAMP'],
    ]) {
      try {
        await conn.query(`ALTER TABLE problem_reports ADD COLUMN ${col} ${def} NULL`);
      } catch (err) {
        if (err.code !== 'ER_DUP_FIELDNAME' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
      }
    }

    // Policy audience + ordering
    try {
      await conn.query(
        `ALTER TABLE policies ADD COLUMN audience ENUM('all','therapist','client') NOT NULL DEFAULT 'all' AFTER body_ar`
      );
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }
    try {
      await conn.query(`ALTER TABLE policies ADD COLUMN sort_order INT NOT NULL DEFAULT 0 AFTER audience`);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }

    // Privacy: stored export files and uploaded recording files
    for (const stmt of [
      `ALTER TABLE data_export_requests ADD COLUMN file_name VARCHAR(190) NULL`,
      `ALTER TABLE data_export_requests ADD COLUMN file_mime VARCHAR(80) NULL`,
      `ALTER TABLE data_export_requests ADD COLUMN file_data LONGBLOB NULL`,
      `ALTER TABLE device_tokens ADD COLUMN session_hash CHAR(64) NULL`,
      `ALTER TABLE device_tokens ADD COLUMN session_expires_at DATETIME NULL`,
      // FCM tokens can exceed 255 on some platforms / web push
      `ALTER TABLE device_tokens MODIFY COLUMN token VARCHAR(512) NOT NULL`,
      `ALTER TABLE media_recordings ADD COLUMN file_mime VARCHAR(80) NULL`,
      `ALTER TABLE media_recordings ADD COLUMN file_data LONGBLOB NULL`,
    ]) {
      try {
        await conn.query(stmt);
      } catch (err) {
        if (err.code !== 'ER_DUP_FIELDNAME' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
      }
    }

    // Opaque app secrets (e.g. FCM service account) — survives redeploys without panel env
    await conn.query(`
      CREATE TABLE IF NOT EXISTS app_secrets (
        secret_key VARCHAR(64) NOT NULL PRIMARY KEY,
        value_text MEDIUMTEXT NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Exercise catalogue (admin-editable; media uploaded via admin panel)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS exercises (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        type ENUM('audio','video') NOT NULL DEFAULT 'audio',
        category VARCHAR(80) NULL,
        icon VARCHAR(40) NULL,
        title VARCHAR(160) NOT NULL,
        subtitle VARCHAR(255) NULL,
        accent VARCHAR(20) NULL,
        card_background VARCHAR(20) NULL,
        duration_minutes INT NULL,
        difficulty VARCHAR(40) NULL,
        tags JSON NULL,
        benefit_label VARCHAR(80) NULL,
        description TEXT NULL,
        action_label VARCHAR(80) NULL,
        action_icon VARCHAR(40) NULL,
        audio_url VARCHAR(500) NULL,
        video_url VARCHAR(500) NULL,
        media_url VARCHAR(500) NULL,
        media_mime VARCHAR(80) NULL,
        thumbnail_url VARCHAR(500) NULL,
        instructions JSON NULL,
        sequence JSON NULL,
        sort_order INT NOT NULL DEFAULT 0,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_exercises_active_sort (is_active, sort_order, id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    try {
      const { seedExercisesTable } = require('../services/exerciseCatalogue');
      await seedExercisesTable();
    } catch (err) {
      console.warn('[ensureSchema] exercise catalogue seed skipped:', err.message);
    }

    // My Plan: per-user saved exercises (catalogue string ids) + schedule/completion
    await conn.query(`
      CREATE TABLE IF NOT EXISTS user_exercise_plan (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        user_id BIGINT UNSIGNED NOT NULL,
        exercise_id VARCHAR(64) NOT NULL,
        scheduled_for DATE NULL,
        completed_at DATETIME NULL,
        added_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_user_exercise_plan (user_id, exercise_id),
        INDEX idx_user_exercise_plan_day (user_id, scheduled_for),
        CONSTRAINT fk_user_exercise_plan_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Progress tab: append-only completion events + cached AI insight text
    await conn.query(`
      CREATE TABLE IF NOT EXISTS exercise_completions (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        user_id BIGINT UNSIGNED NOT NULL,
        exercise_id VARCHAR(64) NOT NULL,
        completed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_ec_user_time (user_id, completed_at),
        INDEX idx_ec_user_ex (user_id, exercise_id),
        CONSTRAINT fk_ec_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await conn.query(`
      CREATE TABLE IF NOT EXISTS progress_insights (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        user_id BIGINT UNSIGNED NOT NULL,
        period ENUM('weekly','monthly') NOT NULL,
        period_start DATE NOT NULL,
        summary TEXT NOT NULL,
        direction TEXT NOT NULL,
        stability TEXT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_pi (user_id, period, period_start),
        CONSTRAINT fk_pi_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    // One-time backfill from existing plan completed_at rows.
    try {
      await conn.query(`
        INSERT INTO exercise_completions (user_id, exercise_id, completed_at)
        SELECT p.user_id, p.exercise_id, p.completed_at
        FROM user_exercise_plan p
        LEFT JOIN exercise_completions c
          ON c.user_id = p.user_id
         AND c.exercise_id = p.exercise_id
         AND c.completed_at = p.completed_at
        WHERE p.completed_at IS NOT NULL
          AND c.id IS NULL
      `);
    } catch (err) {
      if (err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }

    // Journal prompts (rotate-once-answered pool managed from backend)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS journal_prompts (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        text_en VARCHAR(500) NOT NULL,
        text_ar VARCHAR(500) NULL,
        sort_order INT NOT NULL DEFAULT 0,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_journal_prompts_active_sort (is_active, sort_order, id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    try {
      await conn.query(
        `ALTER TABLE journal_entries ADD COLUMN prompt_id BIGINT UNSIGNED NULL AFTER user_id`
      );
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }
    try {
      await conn.query(
        `ALTER TABLE journal_entries ADD INDEX idx_journal_user_prompt (user_id, prompt_id)`
      );
    } catch (err) {
      if (err.code !== 'ER_DUP_KEYNAME' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }
    try {
      await conn.query(
        `ALTER TABLE journal_entries
         ADD CONSTRAINT fk_journal_prompt FOREIGN KEY (prompt_id) REFERENCES journal_prompts(id) ON DELETE SET NULL`
      );
    } catch (err) {
      // Already exists / table missing / engine quirks on shared hosts
      if (
        err.code !== 'ER_DUP_KEYNAME' &&
        err.code !== 'ER_FK_DUP_NAME' &&
        err.code !== 'ER_CANNOT_ADD_FOREIGN' &&
        err.code !== 'ER_NO_REFERENCED_ROW_2' &&
        err.code !== 'ER_NO_SUCH_TABLE' &&
        err.errno !== 1826
      ) {
        // MySQL 1050/1005 variants — ignore if constraint already present
        if (!String(err.message || '').match(/Duplicate|already exists|errno: 121/i)) throw err;
      }
    }

    // Journal ordered blocks + media_recordings upgrades for journal uploads.
    try {
      await conn.query(
        `ALTER TABLE journal_entries
         MODIFY COLUMN entry_type ENUM('text','audio','image','video','gratitude','mixed')
         NOT NULL DEFAULT 'text'`
      );
    } catch (err) {
      if (err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }
    try {
      await conn.query(`ALTER TABLE journal_entries MODIFY COLUMN entry_date DATETIME NOT NULL`);
    } catch (err) {
      if (err.code !== 'ER_NO_SUCH_TABLE' && err.code !== 'ER_BAD_FIELD_ERROR') throw err;
    }

    for (const [col, def] of [
      ['purpose', `ENUM('recording','journal') NOT NULL DEFAULT 'recording'`],
      ['file_path', 'VARCHAR(500) NULL'],
      ['thumbnail_path', 'VARCHAR(500) NULL'],
      ['thumbnail_url', 'VARCHAR(500) NULL'],
      ['journal_entry_id', 'BIGINT UNSIGNED NULL'],
    ]) {
      try {
        await conn.query(`ALTER TABLE media_recordings ADD COLUMN ${col} ${def}`);
      } catch (err) {
        if (err.code !== 'ER_DUP_FIELDNAME' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
      }
    }
    try {
      await conn.query(
        `ALTER TABLE media_recordings ADD INDEX idx_media_purpose_user (purpose, user_id, id)`
      );
    } catch (err) {
      if (err.code !== 'ER_DUP_KEYNAME' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }
    try {
      await conn.query(
        `ALTER TABLE media_recordings ADD INDEX idx_media_journal_entry (journal_entry_id)`
      );
    } catch (err) {
      if (err.code !== 'ER_DUP_KEYNAME' && err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }

    try {
      await conn.query(`
        CREATE TABLE IF NOT EXISTS journal_blocks (
          id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
          journal_entry_id BIGINT UNSIGNED NOT NULL,
          type ENUM('text','audio','image','video') NOT NULL,
          sort_order INT NOT NULL,
          text TEXT NULL,
          media_id BIGINT UNSIGNED NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_journal_blocks_entry (journal_entry_id, sort_order),
          CONSTRAINT fk_journal_blocks_entry FOREIGN KEY (journal_entry_id)
            REFERENCES journal_entries(id) ON DELETE CASCADE,
          CONSTRAINT fk_journal_blocks_media FOREIGN KEY (media_id)
            REFERENCES media_recordings(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    } catch (err) {
      if (
        err.code !== 'ER_NO_SUCH_TABLE' &&
        err.code !== 'ER_TABLE_EXISTS_ERROR' &&
        err.code !== 'ER_CANNOT_ADD_FOREIGN' &&
        !String(err.message || '').match(/already exists|errno: 121/i)
      ) {
        throw err;
      }
    }

    // Legacy journal_media (short-lived) — keep if present; blocks is the source of truth going forward.
    try {
      await conn.query(`
        CREATE TABLE IF NOT EXISTS journal_media (
          id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
          entry_id BIGINT UNSIGNED NULL,
          user_id BIGINT UNSIGNED NOT NULL,
          media_type ENUM('audio','image','video','file') NOT NULL,
          title VARCHAR(200) NULL,
          url VARCHAR(500) NULL,
          file_mime VARCHAR(80) NULL,
          file_data LONGBLOB NULL,
          sort_order INT NOT NULL DEFAULT 0,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_journal_media_entry (entry_id, sort_order),
          INDEX idx_journal_media_user (user_id, id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    } catch (err) {
      if (err.code !== 'ER_NO_SUCH_TABLE' && err.code !== 'ER_TABLE_EXISTS_ERROR') throw err;
    }

    // Convert legacy body/media_url rows into journal_blocks once.
    try {
      const [legacy] = await conn.query(`
        SELECT e.id, e.user_id, e.entry_type, e.body, e.media_url
        FROM journal_entries e
        LEFT JOIN journal_blocks b ON b.journal_entry_id = e.id
        WHERE b.id IS NULL
          AND (
            (e.body IS NOT NULL AND TRIM(e.body) <> '')
            OR (e.media_url IS NOT NULL AND TRIM(e.media_url) <> '')
          )
      `);
      for (const row of legacy) {
        let order = 1;
        if (row.body && String(row.body).trim()) {
          await conn.query(
            `INSERT INTO journal_blocks (journal_entry_id, type, sort_order, text)
             VALUES (?, 'text', ?, ?)`,
            [row.id, order, row.body]
          );
          order += 1;
        }
        if (row.media_url && String(row.media_url).trim()) {
          const mediaType =
            row.entry_type === 'audio' ? 'audio' : row.entry_type === 'video' ? 'video' : 'photo';
          const blockType =
            row.entry_type === 'audio' ? 'audio' : row.entry_type === 'video' ? 'video' : 'image';
          const [ins] = await conn.query(
            `INSERT INTO media_recordings
              (user_id, media_type, title, url, purpose, journal_entry_id)
             VALUES (?, ?, ?, ?, 'journal', ?)`,
            [row.user_id, mediaType, 'Migrated media', row.media_url, row.id]
          );
          await conn.query(
            `INSERT INTO journal_blocks (journal_entry_id, type, sort_order, media_id)
             VALUES (?, ?, ?, ?)`,
            [row.id, blockType, order, ins.insertId]
          );
        }
      }
    } catch (err) {
      if (err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }

    // Backfill client profiles / onboarding rows for existing users
    await conn.query(`
      INSERT IGNORE INTO client_profiles (user_id, preferred_language)
      SELECT id, locale FROM users WHERE role = 'client'
    `);
    await conn.query(`
      INSERT IGNORE INTO user_onboarding (user_id, role)
      SELECT id, role FROM users WHERE role IN ('client','therapist')
    `);

    // Ensure at least one platform admin exists for /admin on myva.ae
    try {
      const [admins] = await conn.query(
        `SELECT id FROM users WHERE role = 'admin' AND is_active = 1 LIMIT 1`
      );
      if (!admins.length) {
        const bcrypt = require('bcryptjs');
        const hash = await bcrypt.hash('Password123!', 10);
        await conn.query(
          `INSERT INTO users (email, phone, password_hash, full_name, role, locale, is_verified, is_active)
           VALUES (?, ?, ?, ?, 'admin', 'en', 1, 1)
           ON DUPLICATE KEY UPDATE
             role = 'admin',
             is_verified = 1,
             is_active = 1,
             password_hash = VALUES(password_hash),
             full_name = VALUES(full_name)`,
          ['admin@myva.ae', '+971500000001', hash, 'Nafs Admin']
        );
      }
    } catch (err) {
      if (err.code !== 'ER_NO_SUCH_TABLE') throw err;
    }
  } finally {
    conn.release();
  }
}

module.exports = { ensureSchema };
