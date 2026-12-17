CREATE TABLE upload_budget (id TEXT PRIMARY KEY, used INTEGER NOT NULL);
--> statement-breakpoint
INSERT INTO upload_budget VALUES ('total', 0);
--> statement-breakpoint
CREATE TRIGGER count_uploads AFTER UPDATE OF used ON upload_budget
WHEN NEW.id <> 'total'
BEGIN
  UPDATE upload_budget SET used = used + NEW.used - OLD.used WHERE id = 'total';
END;
