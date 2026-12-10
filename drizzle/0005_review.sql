ALTER TYPE "public"."mistake_source" ADD VALUE 'review';--> statement-breakpoint
CREATE TABLE "review_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"node_id" uuid NOT NULL,
	"outcome_id" uuid NOT NULL,
	"question" text NOT NULL,
	"answer" text,
	"passed" boolean,
	"feedback" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"graded_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "mistakes" ADD COLUMN "review_item_id" uuid;--> statement-breakpoint
ALTER TABLE "nodes" ADD COLUMN "review_interval_days" integer;--> statement-breakpoint
ALTER TABLE "nodes" ADD COLUMN "review_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "review_items" ADD CONSTRAINT "review_items_node_id_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_items" ADD CONSTRAINT "review_items_outcome_id_outcomes_id_fk" FOREIGN KEY ("outcome_id") REFERENCES "public"."outcomes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "review_items_node_idx" ON "review_items" USING btree ("node_id","created_at");--> statement-breakpoint
ALTER TABLE "mistakes" ADD CONSTRAINT "mistakes_review_item_id_review_items_id_fk" FOREIGN KEY ("review_item_id") REFERENCES "public"."review_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "nodes_review_due_idx" ON "nodes" USING btree ("status","review_due_at");--> statement-breakpoint
-- Node yang sudah dikuasai sebelum fitur review: jadwalkan 14 hari setelah terakhir menjadi dikuasai.
UPDATE "nodes" SET "review_interval_days" = 14, "review_due_at" = COALESCE((SELECT max(c."created_at") FROM "node_status_changes" c WHERE c."node_id" = "nodes"."id" AND c."to_status" = 'dikuasai'), now()) + interval '14 days' WHERE "status" = 'dikuasai';
