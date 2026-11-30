-- Self owner viewing requests and saved rooms (plans/2026-11-30-self-owner-viewing-requests, round B, Jom 30 Nov 2026).
-- A viewing request and a saved room may now point at a self owner room (self_owner_rooms) instead of an agent room
-- (rent_rooms), exactly one of the two. rent_room_id becomes nullable; self_owner_room_id is new on both tables and goes
-- with its room (ON DELETE CASCADE, like rent_room_id). A request also records the admin who took it
-- (handled_by_user_id; SET NULL when that account goes). Existing rows all have rent_room_id, so the CHECKs hold for them,
-- and the code before this change keeps working (it always writes rent_room_id).
-- Undo (only once no request or saved room uses a self owner room: delete those rows first), in one transaction:
--   BEGIN;
--   ALTER TABLE public.saved_rooms DROP CONSTRAINT saved_rooms_user_self_owner_room_key;
--   ALTER TABLE public.saved_rooms DROP CONSTRAINT chk_saved_rooms_one_room;
--   ALTER TABLE public.saved_rooms DROP COLUMN self_owner_room_id;          -- drops its FK and index too
--   ALTER TABLE public.saved_rooms ALTER COLUMN rent_room_id SET NOT NULL;
--   ALTER TABLE public.viewing_requests DROP COLUMN handled_by_user_id;      -- drops its FK too
--   DROP INDEX public.uq_viewing_requests_open_per_self_owner_room;
--   ALTER TABLE public.viewing_requests DROP CONSTRAINT chk_viewing_requests_one_room;
--   ALTER TABLE public.viewing_requests DROP COLUMN self_owner_room_id;     -- drops its FK and index too
--   ALTER TABLE public.viewing_requests ALTER COLUMN rent_room_id SET NOT NULL;
--   COMMIT;

ALTER TABLE public.viewing_requests ALTER COLUMN rent_room_id DROP NOT NULL;
ALTER TABLE public.viewing_requests ADD COLUMN self_owner_room_id integer;
ALTER TABLE public.viewing_requests
  ADD CONSTRAINT viewing_requests_self_owner_room_id_fkey FOREIGN KEY (self_owner_room_id) REFERENCES public.self_owner_rooms (id) ON DELETE CASCADE;
ALTER TABLE public.viewing_requests
  ADD CONSTRAINT chk_viewing_requests_one_room CHECK (num_nonnulls(rent_room_id, self_owner_room_id) = 1);
CREATE INDEX idx_viewing_requests_self_owner_room_id ON public.viewing_requests (self_owner_room_id);
-- One open request per account per self owner room (the same rule as uq_viewing_requests_open_per_room).
CREATE UNIQUE INDEX uq_viewing_requests_open_per_self_owner_room ON public.viewing_requests (requester_user_id, self_owner_room_id)
  WHERE status IN ('new', 'awaiting_agent', 'agent_handling', 'admin_handling', 'scheduled');
ALTER TABLE public.viewing_requests ADD COLUMN handled_by_user_id integer;
ALTER TABLE public.viewing_requests
  ADD CONSTRAINT viewing_requests_handled_by_user_id_fkey FOREIGN KEY (handled_by_user_id) REFERENCES public.users (id) ON DELETE SET NULL;

ALTER TABLE public.saved_rooms ALTER COLUMN rent_room_id DROP NOT NULL;
ALTER TABLE public.saved_rooms ADD COLUMN self_owner_room_id integer;
ALTER TABLE public.saved_rooms
  ADD CONSTRAINT saved_rooms_self_owner_room_id_fkey FOREIGN KEY (self_owner_room_id) REFERENCES public.self_owner_rooms (id) ON DELETE CASCADE;
ALTER TABLE public.saved_rooms
  ADD CONSTRAINT chk_saved_rooms_one_room CHECK (num_nonnulls(rent_room_id, self_owner_room_id) = 1);
CREATE INDEX idx_saved_rooms_self_owner_room_id ON public.saved_rooms (self_owner_room_id);
ALTER TABLE public.saved_rooms
  ADD CONSTRAINT saved_rooms_user_self_owner_room_key UNIQUE (user_id, self_owner_room_id);
