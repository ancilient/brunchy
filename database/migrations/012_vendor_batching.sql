-- Vendor batch, kitchen & billing (V1). Backend Change Guide section 3.1.
-- Paid bills are grouped into batches the vendor accepts or declines together; students can leave a kitchen note per
-- item; offline handovers keep the device time; a closed day keeps a snapshot of its statement.

-- Stall batching settings (vendor app: Batch settings; admin panel: stall defaults).
ALTER TABLE stalls
  ADD COLUMN batch_size       INT NOT NULL DEFAULT 20,   -- 1..100 bills per batch
  ADD COLUMN batch_close_min  INT NOT NULL DEFAULT 3,    -- a part-filled batch closes after this many minutes
  ADD COLUMN next_batch_after DATETIME NULL;             -- "Delay next batch" until (UTC)

-- One batch = new bills of one stall that the vendor reviews and accepts or declines together.
CREATE TABLE batches (
  batch_id    INT AUTO_INCREMENT PRIMARY KEY,
  stall_id    INT NOT NULL,
  batch_date  DATE NOT NULL,                             -- IST business day
  label       VARCHAR(10) NOT NULL,                      -- A, B ... Z, AA ... per stall per day; "Earlier" for adopted bills
  status      ENUM('open','awaiting_acceptance','accepted','partially_accepted','declined','expired') NOT NULL DEFAULT 'open',
  bill_count  INT NOT NULL DEFAULT 0,
  closed_at   DATETIME NULL,
  decided_at  DATETIME NULL,
  decided_by  INT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_batches_stall FOREIGN KEY (stall_id) REFERENCES stalls (stall_id),
  UNIQUE KEY uq_batches_label (stall_id, batch_date, label),
  KEY idx_batches_stall_status (stall_id, status)
);

ALTER TABLE stall_orders
  ADD COLUMN batch_id INT NULL,
  ADD COLUMN collected_offline_at DATETIME NULL,         -- device time of an offline handover (reconciled later)
  ADD CONSTRAINT fk_stall_orders_batch FOREIGN KEY (batch_id) REFERENCES batches (batch_id),
  ADD KEY idx_stall_orders_batch (batch_id);

-- Kitchen note from the student ("less spicy"), at most 200 characters.
ALTER TABLE order_items ADD COLUMN note VARCHAR(200) NULL;

-- Day close: the statement as it was when the vendor closed the day. An admin can reopen (delete the row).
CREATE TABLE day_closings (
  stall_id    INT NOT NULL,
  close_date  DATE NOT NULL,                             -- IST
  closed_by   INT NOT NULL,
  closed_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  snapshot    JSON NOT NULL,
  PRIMARY KEY (stall_id, close_date),
  CONSTRAINT fk_day_closings_stall FOREIGN KEY (stall_id) REFERENCES stalls (stall_id)
);
