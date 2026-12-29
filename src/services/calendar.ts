import { AppError, unwrap, unwrapOne } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { CalendarEventRow, Database, EventParticipantRow } from '@/types/database';

type EventInsert = Database['public']['Tables']['calendar_events']['Insert'];
type EventUpdate = Database['public']['Tables']['calendar_events']['Update'];

export interface EventWithParticipants extends CalendarEventRow {
  participantIds: string[];
}

/**
 * Loads events that may produce occurrences after `fromISO`: one-off events
 * ending after it, plus every recurring event (expanded client-side).
 */
export async function listEvents(familyId: string, fromISO: string): Promise<EventWithParticipants[]> {
  const [single, recurring] = await Promise.all([
    supabase.from('calendar_events').select('*').eq('family_id', familyId).eq('recurrence', 'NONE').gte('ends_at', fromISO).order('starts_at').limit(500),
    supabase.from('calendar_events').select('*').eq('family_id', familyId).neq('recurrence', 'NONE').limit(200),
  ]);
  const events = [...unwrap(single), ...unwrap(recurring)];
  if (events.length === 0) return [];
  const participants: EventParticipantRow[] = unwrap(
    await supabase
      .from('event_participants')
      .select('*')
      .in(
        'event_id',
        events.map((e) => e.id),
      ),
  );
  return events.map((e) => ({ ...e, participantIds: participants.filter((p) => p.event_id === e.id).map((p) => p.user_id) }));
}

export async function getEvent(familyId: string, id: string): Promise<EventWithParticipants> {
  const event = unwrap(await supabase.from('calendar_events').select('*').eq('family_id', familyId).eq('id', id).maybeSingle());
  if (!event) throw new AppError('NOT_FOUND');
  const participants = unwrap(await supabase.from('event_participants').select('*').eq('event_id', id));
  return { ...event, participantIds: participants.map((p) => p.user_id) };
}

async function syncParticipants(eventId: string, familyId: string, userIds: string[]) {
  unwrap(await supabase.from('event_participants').delete().eq('event_id', eventId));
  if (userIds.length > 0) {
    unwrap(
      await supabase.from('event_participants').insert(userIds.map((user_id) => ({ event_id: eventId, family_id: familyId, user_id }))),
    );
  }
}

export async function createEvent(input: EventInsert, participantIds: string[]): Promise<string> {
  const row = unwrapOne(await supabase.from('calendar_events').insert(input).select('*').single());
  await syncParticipants(row.id, row.family_id, participantIds);
  return row.id;
}

export async function updateEvent(id: string, familyId: string, patch: EventUpdate, participantIds: string[]): Promise<void> {
  const rows = unwrap(await supabase.from('calendar_events').update(patch).eq('id', id).select('id'));
  if (rows.length === 0) throw new AppError('FORBIDDEN');
  await syncParticipants(id, familyId, participantIds);
}

export async function deleteEvent(id: string): Promise<void> {
  const rows = unwrap(await supabase.from('calendar_events').delete().eq('id', id).select('id'));
  if (rows.length === 0) throw new AppError('FORBIDDEN');
}
