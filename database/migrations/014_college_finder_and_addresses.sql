-- Student app screen 06: find the student's college (login email domain, nearest by GPS, or search), then show only
-- that college's canteens. Mom's Kitchen delivers, so students can save delivery addresses; canteens stay pickup only.

ALTER TABLE colleges
  ADD COLUMN city         VARCHAR(80)  NOT NULL DEFAULT '' AFTER college_name,
  ADD COLUMN email_domain VARCHAR(100) NULL AFTER city,          -- e.g. sathyabama.ac.in; picks the college at sign-in
  ADD COLUMN latitude     DECIMAL(9,6) NULL AFTER email_domain,
  ADD COLUMN longitude    DECIMAL(9,6) NULL AFTER latitude,
  ADD COLUMN is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  ADD UNIQUE KEY uq_colleges_email_domain (email_domain);

ALTER TABLE users
  ADD COLUMN college_id INT NULL AFTER canteen_id,                -- students: the college they eat at
  ADD CONSTRAINT fk_users_college FOREIGN KEY (college_id) REFERENCES colleges (college_id);

CREATE TABLE user_addresses (
  address_id  INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  label       ENUM('home','hostel','work','other') NOT NULL DEFAULT 'home',
  house       VARCHAR(120) NOT NULL,                              -- flat, room or hostel block
  street      VARCHAR(200) NOT NULL,                              -- from the map pin, editable
  landmark    VARCHAR(120) NULL,
  city        VARCHAR(80)  NOT NULL,
  pincode     CHAR(6)      NOT NULL,
  latitude    DECIMAL(9,6) NOT NULL,
  longitude   DECIMAL(9,6) NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_user_addresses_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
  KEY idx_user_addresses_user (user_id)
);
