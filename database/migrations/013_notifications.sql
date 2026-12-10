-- Push notification tokens, inbox, dedupe, and student promo preferences (Notifications build spec).

ALTER TABLE users
  ADD COLUMN promo_notifications_enabled TINYINT(1) NOT NULL DEFAULT 1 AFTER ordering_paused_until,
  ADD COLUMN promo_paused_until DATETIME NULL AFTER promo_notifications_enabled;

CREATE TABLE device_tokens (
  token_id       INT AUTO_INCREMENT PRIMARY KEY,
  user_id        INT NOT NULL,
  app            ENUM('student','vendor') NOT NULL,
  stall_id       INT NULL,
  platform       ENUM('android','ios','web') NOT NULL DEFAULT 'android',
  fcm_token      VARCHAR(512) NOT NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_device_tokens_token (fcm_token(255)),
  KEY idx_device_tokens_user (user_id, app),
  CONSTRAINT fk_device_tokens_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
  CONSTRAINT fk_device_tokens_stall FOREIGN KEY (stall_id) REFERENCES stalls (stall_id)
);

CREATE TABLE notification_inbox (
  inbox_id       BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id        INT NOT NULL,
  event_key      VARCHAR(64) NOT NULL,
  title          VARCHAR(120) NOT NULL,
  body           VARCHAR(280) NOT NULL,
  dedupe_key     VARCHAR(191) NOT NULL,
  deep_link      VARCHAR(64) NOT NULL,
  payload_json   JSON NULL,
  read_at        DATETIME NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_notification_dedupe (dedupe_key),
  KEY idx_inbox_user_unread (user_id, read_at, created_at),
  CONSTRAINT fk_notification_inbox_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
);

CREATE TABLE notification_last_variant (
  user_id        INT NOT NULL,
  event_key      VARCHAR(64) NOT NULL,
  variant_index  INT NOT NULL,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, event_key),
  CONSTRAINT fk_notification_last_variant_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
);

CREATE TABLE notification_counters (
  user_id        INT NOT NULL,
  counter_date   DATE NOT NULL,
  promo_day      INT NOT NULL DEFAULT 0,
  promo_week     INT NOT NULL DEFAULT 0,
  total_day      INT NOT NULL DEFAULT 0,
  promo_ignore_streak INT NOT NULL DEFAULT 0,
  feedback_week  INT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, counter_date),
  CONSTRAINT fk_notification_counters_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
);