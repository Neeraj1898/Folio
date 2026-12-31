CREATE TABLE `courses` (
	`id` text PRIMARY KEY NOT NULL,
	`secret` text NOT NULL,
	`created` integer NOT NULL,
	`title` text NOT NULL,
	`author` text NOT NULL,
	`lessons` text NOT NULL
);
