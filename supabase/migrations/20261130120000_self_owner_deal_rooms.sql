-- Admin deals on self owner rooms, C1 (plans/2026-11-30-self-owner-admin-deals-c1, Jom 30 Nov 2026): a lead, a deal offer,
-- a lead viewing and a deal cancellation may point at a self owner room (self_owner_rooms) instead of an agent room
-- (rent_rooms). Each new FK copies the delete rule of the rent_room_id it stands beside. A lead may still have no room
-- (<= 1); the other three have exactly one. Existing rows all have rent_room_id (or a lead with none), so the CHECKs hold,
-- and the code before this change keeps working (it never writes self_owner_room_id).
-- Undo (only once no row uses a self owner room: delete or move those rows first), in one transaction:
--   BEGIN;
--   ALTER TABLE public.deal_cancellations DROP CONSTRAINT chk_deal_cancellations_one_room;
--   ALTER TABLE public.deal_cancellations DROP COLUMN self_owner_room_id;   -- drops its FK and index too
--   ALTER TABLE public.deal_cancellations ALTER COLUMN rent_room_id SET NOT NULL;
--   ALTER TABLE public.lead_viewings DROP CONSTRAINT chk_lead_viewings_one_room;
--   ALTER TABLE public.lead_viewings DROP COLUMN self_owner_room_id;
--   ALTER TABLE public.lead_viewings ALTER COLUMN rent_room_id SET NOT NULL;
--   DROP INDEX public.uq_deal_offers_one_open_self_owner;
--   ALTER TABLE public.deal_offers DROP CONSTRAINT chk_deal_offers_one_room;
--   ALTER TABLE public.deal_offers DROP COLUMN self_owner_room_id;
--   ALTER TABLE public.deal_offers ALTER COLUMN rent_room_id SET NOT NULL;
--   DROP INDEX public.uq_leads_one_booked_per_self_owner_room;
--   ALTER TABLE public.leads DROP CONSTRAINT chk_leads_one_room;
--   ALTER TABLE public.leads DROP COLUMN self_owner_room_id;
--   COMMIT;

ALTER TABLE public.leads ADD COLUMN self_owner_room_id integer;
ALTER TABLE public.leads
  ADD CONSTRAINT leads_self_owner_room_id_fkey FOREIGN KEY (self_owner_room_id) REFERENCES public.self_owner_rooms (id) ON DELETE SET NULL;
ALTER TABLE public.leads ADD CONSTRAINT chk_leads_one_room CHECK (num_nonnulls(rent_room_id, self_owner_room_id) <= 1);
CREATE INDEX idx_leads_self_owner_room_id ON public.leads (self_owner_room_id);
-- Same rule as the live uq_leads_one_booked_per_room (20261014120000_contract_closure.sql): a released booking does not hold the room.
CREATE UNIQUE INDEX uq_leads_one_booked_per_self_owner_room ON public.leads (self_owner_room_id) WHERE (status)::text = 'booked'::text AND booking_released_at IS NULL;

ALTER TABLE public.deal_offers ALTER COLUMN rent_room_id DROP NOT NULL;
ALTER TABLE public.deal_offers ADD COLUMN self_owner_room_id integer;
ALTER TABLE public.deal_offers
  ADD CONSTRAINT deal_offers_self_owner_room_id_fkey FOREIGN KEY (self_owner_room_id) REFERENCES public.self_owner_rooms (id) ON DELETE RESTRICT;
ALTER TABLE public.deal_offers ADD CONSTRAINT chk_deal_offers_one_room CHECK (num_nonnulls(rent_room_id, self_owner_room_id) = 1);
CREATE INDEX idx_deal_offers_self_owner_room_id ON public.deal_offers (self_owner_room_id);
-- One open offer per lead per self owner room (the same rule as uq_deal_offers_one_open).
CREATE UNIQUE INDEX uq_deal_offers_one_open_self_owner ON public.deal_offers (lead_id, self_owner_room_id)
  WHERE (status)::text = ANY ((ARRAY['draft'::character varying, 'awaiting_landlord'::character varying, 'confirmed'::character varying])::text[]);

ALTER TABLE public.lead_viewings ALTER COLUMN rent_room_id DROP NOT NULL;
ALTER TABLE public.lead_viewings ADD COLUMN self_owner_room_id integer;
ALTER TABLE public.lead_viewings
  ADD CONSTRAINT lead_viewings_self_owner_room_id_fkey FOREIGN KEY (self_owner_room_id) REFERENCES public.self_owner_rooms (id) ON DELETE CASCADE;
ALTER TABLE public.lead_viewings ADD CONSTRAINT chk_lead_viewings_one_room CHECK (num_nonnulls(rent_room_id, self_owner_room_id) = 1);
CREATE INDEX idx_lead_viewings_self_owner_room_id ON public.lead_viewings (self_owner_room_id);

ALTER TABLE public.deal_cancellations ALTER COLUMN rent_room_id DROP NOT NULL;
ALTER TABLE public.deal_cancellations ADD COLUMN self_owner_room_id integer;
ALTER TABLE public.deal_cancellations
  ADD CONSTRAINT deal_cancellations_self_owner_room_id_fkey FOREIGN KEY (self_owner_room_id) REFERENCES public.self_owner_rooms (id) ON DELETE RESTRICT;
ALTER TABLE public.deal_cancellations ADD CONSTRAINT chk_deal_cancellations_one_room CHECK (num_nonnulls(rent_room_id, self_owner_room_id) = 1);
CREATE INDEX idx_deal_cancellations_self_owner_room_id ON public.deal_cancellations (self_owner_room_id);
