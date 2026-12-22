-- 2026-12-22 (owner): two more deal categories. A fixed-price deal is estimated like consulting; an SLA deal is not.
ALTER TYPE "DealCategory" ADD VALUE 'fixed_price';
ALTER TYPE "DealCategory" ADD VALUE 'sla';
