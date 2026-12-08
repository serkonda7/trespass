-- Location status `researched` is now `confirmed`. SQLite cannot alter a CHECK
-- in place, so rebuild `locations` (unlike 0008/0009, the new value must pass
-- it). Safe only because openDatabase runs migrations with foreign_keys OFF:
-- inside the migrator's transaction `PRAGMA foreign_keys` is a no-op, and with
-- it ON the DROP would cascade into visits, photos, comments, trips etc.
-- The new CHECKs exclude `planned` and `precise`, so 0008/0009's triggers on
-- `locations` (dropped with the table) are not needed any more.
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_locations` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`name_sort` text NOT NULL,
	`description` text,
	`category_id` text NOT NULL,
	`status` text DEFAULT 'idea' NOT NULL,
	`status_changed_at` integer,
	`lat` real NOT NULL,
	`lon` real NOT NULL,
	`geom_area` text,
	`parking` text,
	`access_notes` text,
	`danger_notes` text,
	`country` text,
	`admin_area` text,
	`tz` text NOT NULL,
	`built_year` integer,
	`abandoned_year` integer,
	`cover_photo_id` text,
	`visibility` text DEFAULT 'private' NOT NULL,
	`friends_level` text DEFAULT 'view' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "locations_status" CHECK(status IN ('idea','confirmed','sealed','redeveloped','demolished')),
	CONSTRAINT "locations_visibility" CHECK(visibility IN ('private','friends')),
	CONSTRAINT "locations_friends_level" CHECK(friends_level IN ('view','contribute'))
);
--> statement-breakpoint
INSERT INTO `__new_locations`("id", "owner_id", "name", "name_sort", "description", "category_id", "status", "status_changed_at", "lat", "lon", "geom_area", "parking", "access_notes", "danger_notes", "country", "admin_area", "tz", "built_year", "abandoned_year", "cover_photo_id", "visibility", "friends_level", "version", "created_at", "updated_at") SELECT "id", "owner_id", "name", "name_sort", "description", "category_id", CASE "status" WHEN 'researched' THEN 'confirmed' ELSE "status" END, "status_changed_at", "lat", "lon", "geom_area", "parking", "access_notes", "danger_notes", "country", "admin_area", "tz", "built_year", "abandoned_year", "cover_photo_id", "visibility", "friends_level", "version", "created_at", "updated_at" FROM `locations`;--> statement-breakpoint
DROP TABLE `locations`;--> statement-breakpoint
ALTER TABLE `__new_locations` RENAME TO `locations`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `locations_lat_lon_idx` ON `locations` (`lat`,`lon`);--> statement-breakpoint
CREATE INDEX `locations_owner_idx` ON `locations` (`owner_id`);--> statement-breakpoint
CREATE INDEX `locations_category_idx` ON `locations` (`category_id`);