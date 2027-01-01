ALTER TABLE "quizzes" ADD COLUMN "letters" text DEFAULT 'latin' NOT NULL;--> statement-breakpoint
ALTER TABLE "quizzes" ADD COLUMN "pick" integer DEFAULT 0 NOT NULL;