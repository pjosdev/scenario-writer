CREATE TABLE `upload_links` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`entity_id` text NOT NULL,
	`user_id` text NOT NULL,
	`set_portrait` integer DEFAULT false NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`entity_id`) REFERENCES `entities`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
