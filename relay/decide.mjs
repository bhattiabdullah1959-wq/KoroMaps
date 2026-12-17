/**
 * When does a stop request settle?
 *
 * Everyone in the group drive except the person who asked votes. The request is
 * accepted when at least as many people accepted as declined; it is declined
 * when more people declined than accepted. It settles as soon as every other
 * member has voted, or earlier when the votes still missing cannot change the
 * result.
 *
 * @param {{ requesterId: string, memberIds: string[], votes: { accept: string[], decline: string[] } }} input
 * @returns {{ status: 'open' | 'accepted' | 'declined', accept: number, decline: number, waiting: number }}
 */
export function evaluateRequest({ requesterId, memberIds, votes }) {
  const voters = memberIds.filter((id) => id !== requesterId);
  // Only people still in the drive count: a vote kept in the list after its member left is ignored.
  const voterIds = new Set(voters);
  const acceptIds = new Set(votes.accept.filter((id) => voterIds.has(id)));
  const declineIds = new Set(votes.decline.filter((id) => voterIds.has(id)));
  const accept = acceptIds.size;
  const decline = declineIds.size;
  const waiting = voters.filter((id) => !acceptIds.has(id) && !declineIds.has(id)).length;
  const base = { accept, decline, waiting };

  // Nobody has voted yet: a request never passes on its own.
  if (accept + decline === 0) return { status: 'open', ...base };
  if (waiting === 0) return { status: decline > accept ? 'declined' : 'accepted', ...base };
  // Even if every member still to vote declines, declines would not be more than accepts.
  if (accept >= decline + waiting) return { status: 'accepted', ...base };
  // Even if every member still to vote accepts, declines would still be more.
  if (decline > accept + waiting) return { status: 'declined', ...base };
  return { status: 'open', ...base };
}
