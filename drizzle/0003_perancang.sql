CREATE TYPE "public"."chat_kind" AS ENUM('tutor', 'perancang');--> statement-breakpoint
CREATE TABLE "roadmap_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"outline" jsonb,
	"file" jsonb,
	"roadmap_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roadmap_drafts_session_id_unique" UNIQUE("session_id")
);
--> statement-breakpoint
ALTER TABLE "chat_sessions" ALTER COLUMN "node_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_sessions" ADD COLUMN "kind" "chat_kind" DEFAULT 'tutor' NOT NULL;--> statement-breakpoint
ALTER TABLE "roadmap_drafts" ADD CONSTRAINT "roadmap_drafts_session_id_chat_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."chat_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roadmap_drafts" ADD CONSTRAINT "roadmap_drafts_roadmap_id_roadmaps_id_fk" FOREIGN KEY ("roadmap_id") REFERENCES "public"."roadmaps"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_sessions" ADD CONSTRAINT "chat_sessions_kind_node_check" CHECK (("chat_sessions"."kind" = 'tutor') = ("chat_sessions"."node_id" IS NOT NULL));