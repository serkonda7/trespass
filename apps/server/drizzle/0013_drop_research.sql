DROP TABLE `candidates`;--> statement-breakpoint
DROP TABLE `http_cache`;--> statement-breakpoint
DROP TABLE `research_runs`;--> statement-breakpoint
DROP TABLE `research_watch`;--> statement-breakpoint
DROP TABLE `search_areas`;--> statement-breakpoint
ALTER TABLE `history` DROP COLUMN `candidate_id`;--> statement-breakpoint
ALTER TABLE `settings` DROP COLUMN `research_budget_cents`;--> statement-breakpoint
DELETE FROM `jobs` WHERE `kind` IN ('scan.overpass','scan.wikidata','research.enrich','research.watch');
