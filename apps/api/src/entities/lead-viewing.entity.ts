import { Column, Entity, Index, JoinColumn, ManyToOne, Check } from "typeorm";
import { SerialTimestampEntity } from './base.entity';
import { LeadEntity } from './lead.entity';
import { RentRoomEntity } from './rent-room.entity';
import { SelfOwnerRoomEntity } from './self-owner-room.entity';
import { UserEntity } from './user.entity';

export type LeadViewingStatus = 'scheduled' | 'done' | 'cancelled';

/** A room viewing booked for a lead; the agent calendar reads these by `scheduled_at`. */
@Check("chk_lead_viewings_status", "((status)::text = ANY ((ARRAY['scheduled'::character varying, 'done'::character varying, 'cancelled'::character varying])::text[]))")
// C1 (Jom 30 Nov 2026): an agent room or a self owner room, exactly one (migration *_self_owner_deal_rooms.sql).
@Check("chk_lead_viewings_one_room", "num_nonnulls(rent_room_id, self_owner_room_id) = 1")
@Entity({ name: 'lead_viewings' })
@Index('idx_lead_viewings_agent_scheduled', ['created_by_user_id', 'scheduled_at'])
@Index('idx_lead_viewings_lead_scheduled', ['lead_id', 'scheduled_at'])
export class LeadViewingEntity extends SerialTimestampEntity {
  @Column({ type: 'int' })
  lead_id: number;

  @ManyToOne(() => LeadEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: "lead_id", foreignKeyConstraintName: "lead_viewings_lead_id_fkey" })
  lead: LeadEntity;

  @Column({ type: 'int', nullable: true })
  rent_room_id: number | null;

  @ManyToOne(() => RentRoomEntity, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: "rent_room_id", foreignKeyConstraintName: "lead_viewings_rent_room_id_fkey" })
  rent_room: RentRoomEntity | null;

  @Index('idx_lead_viewings_self_owner_room_id')
  @Column({ type: 'int', nullable: true })
  self_owner_room_id: number | null;

  @ManyToOne(() => SelfOwnerRoomEntity, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: "self_owner_room_id", foreignKeyConstraintName: "lead_viewings_self_owner_room_id_fkey" })
  self_owner_room: SelfOwnerRoomEntity | null;

  @Column({ type: 'int' })
  created_by_user_id: number;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: "created_by_user_id", foreignKeyConstraintName: "lead_viewings_created_by_user_id_fkey" })
  created_by: UserEntity;

  @Column({ type: 'timestamptz' })
  scheduled_at: Date;

  @Column({ type: 'varchar', length: 20, default: 'scheduled' })
  status: LeadViewingStatus;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note: string | null;
}
