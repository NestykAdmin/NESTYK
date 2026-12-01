-- Index for viewing_requests.handled_by_user_id (plans/2026-11-30-self-owner-viewing-requests, review fix 6): its FK is
-- ON DELETE SET NULL, so deleting a user would otherwise scan the whole table. Its own file because
-- 20261130100000_self_owner_viewing_saved.sql is already applied on local databases.
-- Undo: DROP INDEX public.idx_viewing_requests_handled_by_user_id;
CREATE INDEX idx_viewing_requests_handled_by_user_id ON public.viewing_requests (handled_by_user_id);
