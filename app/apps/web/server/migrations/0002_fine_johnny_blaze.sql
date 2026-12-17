CREATE TABLE `media` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_id` text NOT NULL,
	`filename` text NOT NULL,
	`mime` text NOT NULL,
	`size` integer NOT NULL,
	`stored_as` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`entity_id`) REFERENCES `entities`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `media_entity_idx` ON `media` (`entity_id`);--> statement-breakpoint
ALTER TABLE `entities` ADD `cover_id` text;