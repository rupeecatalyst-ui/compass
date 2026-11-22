ALTER TABLE "enterprise_investment_suitability_assessments"
  ADD COLUMN "answers" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "source_journey_version" INTEGER,
  ADD COLUMN "source_journey_hash" TEXT;
