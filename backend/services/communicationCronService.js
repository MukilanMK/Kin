import HouseEvent from '../models/HouseEvent.js';
import Poll from '../models/Poll.js';
import House from '../models/House.js';
import { expandEventOccurrences } from '../utils/calendarRecurrence.js';
import { notify } from './notificationService.js';

/**
 * Emits deduped `event_soon` reminders for upcoming events within 24h
 * and `poll_created` deadline reminders for open polls ending within 24h.
 */
export async function runCommunicationCron(now = new Date()) {
  const horizon = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  let eventAlerts = 0;
  let pollAlerts = 0;

  // 1. Events starting in the next 24h
  const events = await HouseEvent.find({
    $or: [
      { recurrence: 'none', startAt: { $gte: now, $lte: horizon } },
      { recurrence: { $ne: 'none' }, startAt: { $lte: horizon } },
    ],
  }).lean();

  for (const ev of events) {
    const occurrences = expandEventOccurrences(ev, now, horizon, 10);
    if (occurrences.length === 0) continue;

    let targets = (ev.invitedMemberIds || []).map(String);
    if (targets.length === 0) {
      const house = await House.findById(ev.houseId).select('adminId members').lean();
      if (house) {
        targets = [house.adminId, ...(house.members || [])].map(String);
      }
    }
    if (targets.length === 0) continue;

    for (const occ of occurrences) {
      const dedupeKey = `event_soon:${ev._id}:${occ.occurrenceDate}`;
      const res = await notify(targets, {
        houseId: ev.houseId,
        type: 'event_soon',
        title: `Upcoming event: ${ev.title}`,
        body: ev.location ? `${occ.occurrenceDate} · ${ev.location}` : occ.occurrenceDate,
        link: { route: '/house', entityType: 'event', entityId: ev._id },
        dedupeKey,
      });
      eventAlerts += res.created || 0;
    }
  }

  // 2. Open polls ending within 24h
  const polls = await Poll.find({
    houseId: { $ne: null },
    closedAt: null,
    deadline: { $gt: now, $lte: horizon },
  }).lean();

  for (const poll of polls) {
    const house = await House.findById(poll.houseId).select('adminId members').lean();
    if (!house) continue;
    const votedSet = new Set();
    for (const opt of poll.options || []) {
      for (const uid of opt.votes || []) votedSet.add(String(uid));
    }
    const nonVoters = [house.adminId, ...(house.members || [])]
      .map(String)
      .filter((id) => !votedSet.has(id));

    if (nonVoters.length === 0) continue;

    const res = await notify(nonVoters, {
      houseId: poll.houseId,
      type: 'poll_created',
      title: `Poll closing soon: ${poll.question}`,
      body: `Closes ${new Date(poll.deadline).toLocaleString()}`,
      link: { route: '/house', entityType: 'poll', entityId: poll._id },
      dedupeKey: `poll_deadline:${poll._id}`,
    });
    pollAlerts += res.created || 0;
  }

  return { eventAlerts, pollAlerts };
}
