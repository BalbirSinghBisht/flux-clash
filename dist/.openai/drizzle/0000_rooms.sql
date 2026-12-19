CREATE TABLE `rooms` (
  `code` text PRIMARY KEY NOT NULL,
  `host_token` text NOT NULL,
  `guest_token` text,
  `board` text NOT NULL,
  `current` integer NOT NULL DEFAULT 0,
  `turn` integer NOT NULL DEFAULT 1,
  `moved` text NOT NULL,
  `status` text NOT NULL DEFAULT 'waiting',
  `winner` integer,
  `version` integer NOT NULL DEFAULT 0,
  `last_bursts` text NOT NULL DEFAULT '[]',
  `last_player` integer NOT NULL DEFAULT -1,
  `updated_at` integer NOT NULL
);
