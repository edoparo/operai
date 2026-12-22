-- 2026-12-22 (owner): a deal is consulting, training or licence. Only consulting needs a technical estimate before an
-- offer; training and licence deals skip the estimate entirely. Every existing deal is `consulting`.
CREATE TYPE "DealCategory" AS ENUM ('consulting', 'training', 'licence');
ALTER TABLE "deal" ADD COLUMN "category" "DealCategory" NOT NULL DEFAULT 'consulting';
CREATE INDEX "deal_category_idx" ON "deal" ("category");
