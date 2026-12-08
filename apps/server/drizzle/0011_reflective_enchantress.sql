CREATE INDEX `visits_created_idx` ON `visits` (`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `visits_visited_on_idx` ON `visits` (`visited_on`);