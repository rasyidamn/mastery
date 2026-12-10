CREATE TYPE "public"."bloom_level" AS ENUM('mengingat', 'memahami', 'menerapkan', 'menganalisis', 'mengevaluasi', 'mencipta');--> statement-breakpoint
CREATE TYPE "public"."node_status" AS ENUM('belum_mulai', 'sedang_dipelajari', 'dikuasai', 'perlu_diulang');--> statement-breakpoint
CREATE TYPE "public"."outcome_status" AS ENUM('belum', 'lulus');--> statement-breakpoint
CREATE TYPE "public"."roadmap_mode" AS ENUM('berurutan', 'bebas');--> statement-breakpoint
CREATE TYPE "public"."roadmap_state" AS ENUM('draf', 'aktif', 'arsip');--> statement-breakpoint
CREATE TYPE "public"."status_source" AS ENUM('otomatis', 'manual');--> statement-breakpoint
CREATE TABLE "node_prerequisites" (
	"node_id" uuid NOT NULL,
	"prerequisite_id" uuid NOT NULL,
	CONSTRAINT "node_prerequisites_node_id_prerequisite_id_pk" PRIMARY KEY("node_id","prerequisite_id"),
	CONSTRAINT "node_prereq_not_self" CHECK ("node_prerequisites"."node_id" <> "node_prerequisites"."prerequisite_id")
);
--> statement-breakpoint
CREATE TABLE "node_status_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"node_id" uuid NOT NULL,
	"from_status" "node_status" NOT NULL,
	"to_status" "node_status" NOT NULL,
	"source" "status_source" NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "node_status_changes_manual_reason" CHECK ("node_status_changes"."source" <> 'manual' OR coalesce(length(trim("node_status_changes"."reason")), 0) > 0)
);
--> statement-breakpoint
CREATE TABLE "nodes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"roadmap_id" uuid NOT NULL,
	"phase_id" uuid NOT NULL,
	"key" text NOT NULL,
	"title" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"practice" text DEFAULT '' NOT NULL,
	"estimate_minutes" integer,
	"position" integer NOT NULL,
	"status" "node_status" DEFAULT 'belum_mulai' NOT NULL,
	"status_source" "status_source" DEFAULT 'otomatis' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outcomes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"node_id" uuid NOT NULL,
	"statement" text NOT NULL,
	"bloom" "bloom_level" NOT NULL,
	"pass_criteria" text NOT NULL,
	"position" integer NOT NULL,
	"status" "outcome_status" DEFAULT 'belum' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "phases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"roadmap_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roadmaps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"goal" text NOT NULL,
	"final_outcomes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mode" "roadmap_mode" DEFAULT 'berurutan' NOT NULL,
	"state" "roadmap_state" DEFAULT 'aktif' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "node_prerequisites" ADD CONSTRAINT "node_prerequisites_node_id_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "node_prerequisites" ADD CONSTRAINT "node_prerequisites_prerequisite_id_nodes_id_fk" FOREIGN KEY ("prerequisite_id") REFERENCES "public"."nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "node_status_changes" ADD CONSTRAINT "node_status_changes_node_id_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nodes" ADD CONSTRAINT "nodes_roadmap_id_roadmaps_id_fk" FOREIGN KEY ("roadmap_id") REFERENCES "public"."roadmaps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nodes" ADD CONSTRAINT "nodes_phase_id_phases_id_fk" FOREIGN KEY ("phase_id") REFERENCES "public"."phases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outcomes" ADD CONSTRAINT "outcomes_node_id_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phases" ADD CONSTRAINT "phases_roadmap_id_roadmaps_id_fk" FOREIGN KEY ("roadmap_id") REFERENCES "public"."roadmaps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "node_prereq_prereq_idx" ON "node_prerequisites" USING btree ("prerequisite_id");--> statement-breakpoint
CREATE INDEX "node_status_changes_node_idx" ON "node_status_changes" USING btree ("node_id","created_at");--> statement-breakpoint
CREATE INDEX "nodes_phase_idx" ON "nodes" USING btree ("phase_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "nodes_roadmap_key_idx" ON "nodes" USING btree ("roadmap_id","key");--> statement-breakpoint
CREATE INDEX "outcomes_node_idx" ON "outcomes" USING btree ("node_id","position");--> statement-breakpoint
CREATE INDEX "phases_roadmap_idx" ON "phases" USING btree ("roadmap_id","position");