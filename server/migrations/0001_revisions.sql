CREATE TABLE `revisions` (
	`version` integer PRIMARY KEY NOT NULL,
	`action` text NOT NULL,
	`created` text NOT NULL,
	`description` text NOT NULL,
	`document` text NOT NULL
);
