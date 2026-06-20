import { eventSlug, supabase } from "./supabase.js";

function mapAttendee(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    ticket: row.ticket,
    checkedInAt: row.checked_in_at,
  };
}

export async function getEvent() {
  const { data, error } = await supabase
    .from("events")
    .select("id, slug, name")
    .eq("slug", eventSlug)
    .maybeSingle();

  if (error) throw error;
  if (data) return data;

  const { data: created, error: createError } = await supabase
    .from("events")
    .insert({ slug: eventSlug, name: "My Event" })
    .select("id, slug, name")
    .single();

  if (createError) throw createError;
  return created;
}

export async function fetchAttendees(eventId) {
  const { data, error } = await supabase
    .from("attendees")
    .select("id, name, email, ticket, checked_in_at")
    .eq("event_id", eventId)
    .order("name");

  if (error) throw error;
  return (data || []).map(mapAttendee);
}

export async function updateEventName(eventId, name) {
  const { error } = await supabase.from("events").update({ name }).eq("id", eventId);
  if (error) throw error;
}

export async function checkInAttendee(attendeeId) {
  const { error } = await supabase
    .from("attendees")
    .update({ checked_in_at: new Date().toISOString() })
    .eq("id", attendeeId)
    .is("checked_in_at", null);

  if (error) throw error;
}

export async function undoCheckInAttendee(attendeeId) {
  const { error } = await supabase
    .from("attendees")
    .update({ checked_in_at: null })
    .eq("id", attendeeId);

  if (error) throw error;
}

export async function addAttendee(eventId, { name, email, ticket }) {
  const { error } = await supabase.from("attendees").insert({
    event_id: eventId,
    name,
    email,
    ticket: ticket.toUpperCase(),
  });

  if (error) throw error;
}

export async function importAttendees(eventId, rows) {
  const payload = rows.map((row) => ({
    event_id: eventId,
    name: row.name,
    email: row.email,
    ticket: row.ticket.toUpperCase(),
  }));

  const { error } = await supabase.from("attendees").upsert(payload, {
    onConflict: "event_id,ticket",
    ignoreDuplicates: true,
  });

  if (error) throw error;
}

export async function resetCheckins(eventId) {
  const { error } = await supabase
    .from("attendees")
    .update({ checked_in_at: null })
    .eq("event_id", eventId);

  if (error) throw error;
}

export async function clearAllAttendees(eventId) {
  const { error } = await supabase.from("attendees").delete().eq("event_id", eventId);
  if (error) throw error;
}

export function subscribeToAttendees(eventId, onChange) {
  return supabase
    .channel(`attendees:${eventId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "attendees",
        filter: `event_id=eq.${eventId}`,
      },
      onChange
    )
    .subscribe();
}
