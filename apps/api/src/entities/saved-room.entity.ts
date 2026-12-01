import { Check, Column, Entity, Index, JoinColumn, ManyToOne, Unique } from 'typeorm';
import { SerialCreatedEntity } from './base.entity';
import { RentRoomEntity } from './rent-room.entity';
import { SelfOwnerRoomEntity } from './self-owner-room.entity';
import { UserEntity } from './user.entity';

/** A room an account saved with the heart (AUTH-3, migration *_saved_rooms.sql). Any role may save (D5). */
@Unique('saved_rooms_user_room_key', ['user_id', 'rent_room_id'])
// Round B (Jom 30 Nov 2026): an agent room or a self owner room, exactly one (migration *_self_owner_viewing_saved.sql).
@Unique('saved_rooms_user_self_owner_room_key', ['user_id', 'self_owner_room_id'])
@Check('chk_saved_rooms_one_room', 'num_nonnulls(rent_room_id, self_owner_room_id) = 1')
@Index('idx_saved_rooms_user_created', ['user_id', 'created_at'])
@Entity({ name: 'saved_rooms' })
export class SavedRoomEntity extends SerialCreatedEntity {
  @Column({ type: 'int' })
  user_id: number;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'saved_rooms_user_id_fkey' })
  user: UserEntity;

  @Index('idx_saved_rooms_rent_room_id')
  @Column({ type: 'int', nullable: true })
  rent_room_id: number | null;

  @ManyToOne(() => RentRoomEntity, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'rent_room_id', foreignKeyConstraintName: 'saved_rooms_rent_room_id_fkey' })
  rent_room: RentRoomEntity | null;

  @Index('idx_saved_rooms_self_owner_room_id')
  @Column({ type: 'int', nullable: true })
  self_owner_room_id: number | null;

  @ManyToOne(() => SelfOwnerRoomEntity, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'self_owner_room_id', foreignKeyConstraintName: 'saved_rooms_self_owner_room_id_fkey' })
  self_owner_room: SelfOwnerRoomEntity | null;
}
