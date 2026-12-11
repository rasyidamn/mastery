CREATE TABLE "notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"node_id" uuid NOT NULL,
	"outcome_id" uuid,
	"session_id" uuid,
	"message_id" uuid,
	"excerpt" text DEFAULT '' NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_node_id_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_outcome_id_outcomes_id_fk" FOREIGN KEY ("outcome_id") REFERENCES "public"."outcomes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_session_id_chat_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."chat_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notes_node_idx" ON "notes" USING btree ("node_id","created_at");--> statement-breakpoint
-- Salin catatan format lama (satu bagian per capaian) menjadi catatan biasa. note_sections dihapus di rilis berikutnya.
INSERT INTO "notes" ("node_id", "outcome_id", "title", "content", "created_at", "updated_at")
SELECT s."node_id",
	s."outcome_id",
	CASE WHEN o."id" IS NULL THEN 'Umum' ELSE 'Capaian ' || (o."position" + 1) END,
	trim(both E'\n' from concat_ws(E'\n\n', nullif(trim(s."content"), ''), nullif(trim(s."ai_additions"), ''))),
	s."created_at",
	s."updated_at"
FROM "note_sections" s
LEFT JOIN "outcomes" o ON o."id" = s."outcome_id"
WHERE length(trim(s."content")) > 0 OR length(trim(coalesce(s."ai_additions", ''))) > 0;
