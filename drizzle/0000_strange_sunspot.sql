CREATE TABLE `checkins` (
	`profile_id` text NOT NULL,
	`plan_date` text NOT NULL,
	`completed_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`profile_id`, `plan_date`),
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `daily_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`plan_date` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `daily_plans_profile_date_unique` ON `daily_plans` (`profile_id`,`plan_date`);--> statement-breakpoint
CREATE TABLE `plan_words` (
	`plan_id` text NOT NULL,
	`word_id` text NOT NULL,
	`position` integer NOT NULL,
	`spelling_best` integer DEFAULT 0 NOT NULL,
	`spelling_passed` integer DEFAULT false NOT NULL,
	`reading_best` integer DEFAULT 0 NOT NULL,
	`reading_passed` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`plan_id`, `word_id`),
	FOREIGN KEY (`plan_id`) REFERENCES `daily_plans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `practice_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`word_id` text NOT NULL,
	`mode` text NOT NULL,
	`score` integer NOT NULL,
	`recognized_text` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`plan_id`) REFERENCES `daily_plans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`code_hash` text NOT NULL,
	`nickname` text DEFAULT '小小学习家' NOT NULL,
	`accent` text DEFAULT 'en-US' NOT NULL,
	`code_version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `profiles_code_hash_unique` ON `profiles` (`code_hash`);