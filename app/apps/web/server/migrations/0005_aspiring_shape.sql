CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `entities` ADD `project_id` text REFERENCES projects(id) ON DELETE cascade;--> statement-breakpoint
CREATE INDEX `entities_project_idx` ON `entities` (`project_id`);--> statement-breakpoint
-- Hand-added backfill: anything created before projects existed moves into "My first project".
INSERT INTO `projects` (`id`, `name`, `created_at`, `updated_at`)
SELECT '00000000-0000-4000-8000-000000000001', 'My first project', CAST(unixepoch('subsec') * 1000 AS INTEGER), CAST(unixepoch('subsec') * 1000 AS INTEGER)
WHERE EXISTS (SELECT 1 FROM `entities` WHERE `project_id` IS NULL);--> statement-breakpoint
UPDATE `entities` SET `project_id` = '00000000-0000-4000-8000-000000000001' WHERE `project_id` IS NULL;
