CREATE TABLE `entity_types` (
	`project_id` text NOT NULL,
	`key` text NOT NULL,
	`label` text NOT NULL,
	`plural` text NOT NULL,
	`icon` text NOT NULL,
	`color` text NOT NULL,
	`fields` text DEFAULT '[]' NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`project_id`, `key`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
-- Hand-added backfill: every existing project gets the three types that used to be built in.
INSERT INTO `entity_types` (`project_id`, `key`, `label`, `plural`, `icon`, `color`, `fields`, `sort`, `created_at`)
SELECT `id`, 'character', 'Character', 'Characters', 'user', 'violet', '[{"key":"age","kind":"text","value":""},{"key":"occupation","kind":"text","value":""},{"key":"location","kind":"entity","value":"","refType":"place"}]', 0, CAST(unixepoch('subsec') * 1000 AS INTEGER) FROM `projects`;--> statement-breakpoint
INSERT INTO `entity_types` (`project_id`, `key`, `label`, `plural`, `icon`, `color`, `fields`, `sort`, `created_at`)
SELECT `id`, 'event', 'Event', 'Events', 'calendar', 'orange', '[{"key":"date","kind":"text","value":""},{"key":"location","kind":"entity","value":"","refType":"place"}]', 1, CAST(unixepoch('subsec') * 1000 AS INTEGER) FROM `projects`;--> statement-breakpoint
INSERT INTO `entity_types` (`project_id`, `key`, `label`, `plural`, `icon`, `color`, `fields`, `sort`, `created_at`)
SELECT `id`, 'place', 'Place', 'Places', 'map-pin', 'green', '[{"key":"foundingDate","kind":"text","value":""},{"key":"region","kind":"text","value":""}]', 2, CAST(unixepoch('subsec') * 1000 AS INTEGER) FROM `projects`;
