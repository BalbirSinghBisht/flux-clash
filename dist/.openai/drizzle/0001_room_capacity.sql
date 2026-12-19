ALTER TABLE `rooms` ADD `player2_token` text;
--> statement-breakpoint
ALTER TABLE `rooms` ADD `player3_token` text;
--> statement-breakpoint
ALTER TABLE `rooms` ADD `max_players` integer NOT NULL DEFAULT 2;
