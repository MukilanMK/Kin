import React, { useState, useEffect, useContext, useCallback, useRef } from 'react';
import {
  Calendar, MessageSquare, ShoppingCart, Clock, Wrench,
} from 'lucide-react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';
import { PageContainer, Skeleton } from '../components/ui/index.js';
import NoticeBoardSection    from '../components/house/NoticeBoardSection';
import SharedCalendarSection from '../components/house/SharedCalendarSection';
import PollsSection          from '../components/house/PollsSection';
import HouseChatSection      from '../components/house/HouseChatSection';
import ActivityFeedSection   from '../components/house/ActivityFeedSection';
import MaintenanceSection    from '../components/house/MaintenanceSection';
import GroceryListSection    from '../components/house/GroceryListSection';

// ── Tab definitions ────────────────────────────────────────────────────────────
// hash: the URL fragment id. shortLabel: shown at ≤639px. fullLabel: shown at ≥640px.
const TABS = [
  {
    id: 'plan',
    hash: 'plan',
    shortLabel: 'Plan',
    fullLabel: 'Calendar & Notices',
    Icon: Calendar,
  },
  {
    id: 'talk',
    hash: 'talk',
    shortLabel: 'Talk',
    fullLabel: 'Chat & Polls',
    Icon: MessageSquare,
  },
  {
    id: 'grocery',
    hash: 'grocery',
    shortLabel: 'Grocery',
    fullLabel: 'Grocery',
    Icon: ShoppingCart,
  },
  {
    id: 'activity',
    hash: 'activity',
    shortLabel: 'Activity',
    fullLabel: 'Activity',
    Icon: Clock,
  },
  {
    id: 'repairs',
    hash: 'repairs',
    shortLabel: 'Repairs',
    fullLabel: 'Maintenance',
    Icon: Wrench,
  },
];

const VALID_HASHES = new Set(TABS.map((t) => t.hash));

function hashToId(hash) {
  const h = hash.replace('#', '');
  return VALID_HASHES.has(h) ? h : 'plan';   // unknown hash → default Plan
}

// ── Segmented control (Calendar|Notices, Chat|Polls) ──────────────────────────
const SegmentControl = ({ segments, active, onChange }) => (
  <div
    role="tablist"
    aria-label="Section"
    className="inline-flex rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5 gap-0.5"
  >
    {segments.map((s) => (
      <button
        key={s.id}
        role="tab"
        type="button"
        aria-selected={active === s.id}
        onClick={() => onChange(s.id)}
        className={[
          'px-3 py-1.5 rounded-[6px] text-sm font-semibold font-inter transition-base',
          active === s.id
            ? 'bg-[var(--surface)] text-[var(--accent)] shadow-[var(--shadow-sm)]'
            : 'text-[var(--text-muted)] hover:text-[var(--text)]',
        ].join(' ')}
      >
        {s.label}
      </button>
    ))}
  </div>
);

// ── Main component ────────────────────────────────────────────────────────────
const HouseHub = () => {
  const { user } = useContext(AuthContext);
  const [membersData, setMembersData] = useState(null);
  const [loading, setLoading]         = useState(true);

  // Derive initial tab from current URL hash synchronously so the first render
  // already shows the correct panel (avoids a flash on direct-link navigation).
  const [tab, setTab] = useState(() => hashToId(window.location.hash));

  // Keep tab in sync with browser Back/Forward and external hash changes.
  useEffect(() => {
    const onHashChange = () => setTab(hashToId(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const changeTab = useCallback((id) => {
    setTab(id);
    // Replace rather than push so each tab click doesn't add a history entry.
    window.history.replaceState(null, '', `#${id}`);
    // Fire the event so the useEffect above stays in sync.
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }, []);

  // ── Arrow-key navigation ────────────────────────────────────────────────
  const tabBarRef = useRef(null);

  const handleKeyDown = useCallback((e, currentIndex) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = e.key === 'ArrowRight'
      ? (currentIndex + 1) % TABS.length
      : (currentIndex - 1 + TABS.length) % TABS.length;
    changeTab(TABS[next].id);
    // Move focus to the newly activated tab button.
    const buttons = tabBarRef.current?.querySelectorAll('[role="tab"]');
    buttons?.[next]?.focus();
  }, [changeTab]);

  // ── Sub-segment state ───────────────────────────────────────────────────
  const [planSeg, setPlanSeg] = useState('calendar'); // 'calendar' | 'notices'
  const [talkSeg, setTalkSeg] = useState('chat');     // 'chat'     | 'polls'

  // ── Load members ────────────────────────────────────────────────────────
  const houseId = user?.houseId;

  const loadMembers = useCallback(async () => {
    if (!houseId) return;
    try {
      const res = await api.get(`/houses/${houseId}/members`);
      setMembersData(res.data);
    } catch {
      // non-fatal
    } finally {
      setLoading(false);
    }
  }, [houseId]);

  useEffect(() => { loadMembers(); }, [loadMembers]);

  if (loading || !membersData) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      </PageContainer>
    );
  }

  const myRole  = membersData.myRole  || 'member';
  const members = membersData.members || [];

  return (
    <PageContainer>
      <div className="flex flex-col gap-6">

        <h1 className="text-2xl font-semibold text-[var(--text)] font-inter">Home Hub</h1>

        {/* ── Fixed equal-width tab bar ───────────────────────────────── */}
        {/*
          grid-cols-5 makes all five tabs share width equally.
          No overflow-x — intentionally never scrolls sideways.
          border-b sits under the grid; each button draws its own
          bottom border so the active 2px underline overlaps it cleanly.
        */}
        <div
          ref={tabBarRef}
          role="tablist"
          aria-label="House Hub sections"
          className="grid grid-cols-5 border-b border-[var(--border)] sticky top-0 z-10 bg-[var(--bg)]"
        >
          {TABS.map(({ id, shortLabel, fullLabel, Icon }, idx) => {
            const isActive = tab === id;
            return (
              <button
                key={id}
                id={`hub-tab-${id}`}
                role="tab"
                type="button"
                aria-selected={isActive}
                aria-controls={`hub-panel-${id}`}
                tabIndex={isActive ? 0 : -1}
                onKeyDown={(e) => handleKeyDown(e, idx)}
                onClick={() => changeTab(id)}
                className={[
                  // Layout — min 44px height, vertically centred
                  'relative flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2',
                  'min-h-[44px] py-2 px-1 w-full',
                  // Typography
                  'font-inter font-semibold transition-base',
                  // Focus ring
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-inset',
                  // Colour
                  isActive
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]',
                ].join(' ')}
              >
                {/* 2px accent underline for active tab, sits on top of the border-b */}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--accent)] rounded-full"
                  />
                )}

                {/* Icon */}
                <Icon
                  aria-hidden="true"
                  className={[
                    'shrink-0',
                    // Slightly smaller on mobile to leave room for label
                    'w-4 h-4 sm:w-4 sm:h-4',
                  ].join(' ')}
                />

                {/* Short label on mobile, full name on sm+ */}
                <span className="sm:hidden text-[11px] leading-tight truncate max-w-full">
                  {shortLabel}
                </span>
                <span className="hidden sm:inline text-sm leading-tight truncate">
                  {fullLabel}
                </span>

                {/* Badge slot — wire a count here when needed */}
                {/* Example: {unreadCount > 0 && <span className="...">{unreadCount}</span>} */}
              </button>
            );
          })}
        </div>

        {/* ── Tab panels — only the active panel is rendered ──────────── */}
        {/*
          Using a single switch-style render (not multiple &&) so there is
          no ambiguity about which panel is showing, which was the root cause
          of Chat & Polls previously bleeding through Activity content.
        */}
        <div>
          {tab === 'plan' && (
            <div
              id="hub-panel-plan"
              role="tabpanel"
              aria-labelledby="hub-tab-plan"
              className="flex flex-col gap-5"
            >
              <SegmentControl
                segments={[
                  { id: 'calendar', label: 'Calendar' },
                  { id: 'notices',  label: 'Notices'  },
                ]}
                active={planSeg}
                onChange={setPlanSeg}
              />

              {planSeg === 'calendar' && (
                <>
                  {/* Pinned notices shown above the calendar */}
                  <NoticeBoardSection
                    houseId={houseId}
                    myRole={myRole}
                    currentUserId={user?._id}
                    pinnedOnly
                  />
                  <SharedCalendarSection
                    houseId={houseId}
                    members={members}
                    myRole={myRole}
                    currentUserId={user?._id}
                  />
                </>
              )}

              {planSeg === 'notices' && (
                <NoticeBoardSection
                  houseId={houseId}
                  myRole={myRole}
                  currentUserId={user?._id}
                />
              )}
            </div>
          )}

          {tab === 'talk' && (
            <div
              id="hub-panel-talk"
              role="tabpanel"
              aria-labelledby="hub-tab-talk"
              className="flex flex-col gap-5"
            >
              <SegmentControl
                segments={[
                  { id: 'chat',  label: 'Chat'  },
                  { id: 'polls', label: 'Polls' },
                ]}
                active={talkSeg}
                onChange={setTalkSeg}
              />

              {talkSeg === 'chat' && (
                <HouseChatSection
                  houseId={houseId}
                  members={members}
                  myRole={myRole}
                  currentUserId={user?._id}
                />
              )}

              {talkSeg === 'polls' && (
                <PollsSection
                  houseId={houseId}
                  myRole={myRole}
                  currentUserId={user?._id}
                />
              )}
            </div>
          )}

          {tab === 'grocery' && (
            <div
              id="hub-panel-grocery"
              role="tabpanel"
              aria-labelledby="hub-tab-grocery"
            >
              <GroceryListSection
                houseId={houseId}
                myRole={myRole}
                currentUserId={user?._id}
              />
            </div>
          )}

          {tab === 'activity' && (
            <div
              id="hub-panel-activity"
              role="tabpanel"
              aria-labelledby="hub-tab-activity"
            >
              <ActivityFeedSection houseId={houseId} />
            </div>
          )}

          {tab === 'repairs' && (
            <div
              id="hub-panel-repairs"
              role="tabpanel"
              aria-labelledby="hub-tab-repairs"
            >
              <MaintenanceSection
                houseId={houseId}
                baseCurrency={membersData.baseCurrency || 'INR'}
                myRole={myRole}
              />
            </div>
          )}
        </div>

      </div>
    </PageContainer>
  );
};

export default HouseHub;
