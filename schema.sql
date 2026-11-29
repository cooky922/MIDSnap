-- MIDSnap Normalized Database ERD (3NF)
-- Saved photostrips (`midsnapped_strips`) reference reusable `frames` and `photos`
-- via `strip_slots`. Any frame or photo with 0 active references can be cleared
-- from Settings -> Cache & Storage.

CREATE TABLE IF NOT EXISTS frames (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  sha256      CHAR(64)        NOT NULL,
  name        VARCHAR(255)    NOT NULL,
  tag         VARCHAR(64)     NOT NULL DEFAULT '',
  svg         LONGBLOB        NOT NULL,
  slot_count  TINYINT UNSIGNED NOT NULL DEFAULT 3,
  created_at  DATETIME(3)     NOT NULL,
  updated_at  DATETIME(3)     NOT NULL,
  UNIQUE KEY uq_frames_sha256 (sha256),
  KEY ix_frames_tag (tag)
);

CREATE TABLE IF NOT EXISTS photos (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  sha256      CHAR(64)        NOT NULL,
  name        VARCHAR(255)    NOT NULL,
  mime        VARCHAR(32)     NOT NULL,
  data        LONGBLOB        NOT NULL,
  bytes       INT UNSIGNED    NOT NULL,
  created_at  DATETIME(3)     NOT NULL,
  UNIQUE KEY uq_photos_sha256 (sha256)
);

CREATE TABLE IF NOT EXISTS midsnapped_strips (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  uid                 CHAR(16)        NOT NULL,
  code                VARCHAR(12)     NOT NULL,
  title               VARCHAR(255)    NOT NULL,
  frame_id            BIGINT UNSIGNED NOT NULL,
  filter_preset       VARCHAR(32)     NOT NULL DEFAULT 'none',
  caption             VARCHAR(120)    NOT NULL DEFAULT '',
  thumb               MEDIUMBLOB      NOT NULL,
  download_count      INT UNSIGNED    NOT NULL DEFAULT 0,
  print_count         INT UNSIGNED    NOT NULL DEFAULT 0,
  last_downloaded_at  DATETIME(3)     NULL,
  last_printed_at     DATETIME(3)     NULL,
  created_at          DATETIME(3)     NOT NULL,
  updated_at          DATETIME(3)     NOT NULL,
  UNIQUE KEY uq_strips_uid (uid),
  UNIQUE KEY uq_strips_code (code),
  KEY ix_strips_frame (frame_id),
  CONSTRAINT fk_strips_frame FOREIGN KEY (frame_id) REFERENCES frames (id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS strip_slots (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  strip_id    BIGINT UNSIGNED NOT NULL,
  row_idx     TINYINT UNSIGNED NOT NULL,
  photo_id    BIGINT UNSIGNED NULL,
  zoom        DECIMAL(4,2)    NOT NULL DEFAULT 1.00,
  offset_x    DECIMAL(6,4)    NOT NULL DEFAULT 0.0000,
  offset_y    DECIMAL(6,4)    NOT NULL DEFAULT 0.0000,
  UNIQUE KEY uq_strip_slot (strip_id, row_idx),
  KEY ix_slot_photo (photo_id),
  CONSTRAINT fk_slots_strip FOREIGN KEY (strip_id) REFERENCES midsnapped_strips (id) ON DELETE CASCADE,
  CONSTRAINT fk_slots_photo FOREIGN KEY (photo_id) REFERENCES photos (id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS share_links (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  strip_id    BIGINT UNSIGNED NOT NULL,
  public_id   VARCHAR(255)    NULL,
  url         VARCHAR(512)    NOT NULL,
  bytes       INT UNSIGNED    NOT NULL,
  created_at  DATETIME(3)     NOT NULL,
  expires_at  DATETIME(3)     NOT NULL,
  UNIQUE KEY uq_share_strip (strip_id),
  KEY ix_share_expires (expires_at),
  CONSTRAINT fk_share_strip FOREIGN KEY (strip_id) REFERENCES midsnapped_strips (id) ON DELETE CASCADE
);

-- Simplified Photo Log: records ONLY finished (MIDSnapped) photostrips
CREATE TABLE IF NOT EXISTS photo_log (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  strip_uid       CHAR(16)        NOT NULL,
  strip_code      VARCHAR(12)     NOT NULL,
  strip_title     VARCHAR(255)    NOT NULL,
  shot_at         DATETIME(3)     NOT NULL,
  frame_name      VARCHAR(255)    NOT NULL,
  frame_tag       VARCHAR(64)     NOT NULL DEFAULT '',
  photo_count     TINYINT UNSIGNED NOT NULL,
  thumb           MEDIUMBLOB      NOT NULL,
  downloads       INT UNSIGNED    NOT NULL DEFAULT 0,
  prints          INT UNSIGNED    NOT NULL DEFAULT 0,
  download_times  JSON            NOT NULL,
  print_times     JSON            NOT NULL,
  print_details   JSON            NULL,
  KEY ix_log_uid (strip_uid),
  KEY ix_log_shot (shot_at)
);
