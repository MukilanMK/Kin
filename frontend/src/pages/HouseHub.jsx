import React, { useState, useEffect, useContext, useCallback } from 'react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';
import { PageContainer, Skeleton } from '../components/ui/index.js';
import NoticeBoardSection from '../components/house/NoticeBoardSection';
import SharedCalendarSection from '../components/house/SharedCalendarSection';
import PollsSection from '../components/house/PollsSection';
import HouseChatSection from '../components/house/HouseChatSection';
import ActivityFeedSection from '../components/house/ActivityFeedSection';
import DocumentVaultSection from '../components/house/DocumentVaultSection';
import MaintenanceSection from '../components/house/MaintenanceSection';
import AssetsInventorySection from '../components/house/AssetsInventorySection';
import UtilityMetersSection from '../components/house/UtilityMetersSection';

const TABS = [
  { id: 'notices', label: 'Notices' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'polls', label: 'Polls' },
  { id: 'chat', label: 'Chat' },
  { id: 'documents', label: 'Documents' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'meters', label: 'Meters' },
  { id: 'activity', label: 'Activity' },
];

const HouseHub = () => {
  const { user } = useContext(AuthContext);
  const [tab, setTab] = useState('notices');
  const [membersData, setMembersData] = useState(null);
  const [loading, setLoading] = useState(true);

  const houseId = user?.houseId;

  const loadMembers = useCallback(async () => {
    if (!houseId) return;
    try {
      const res = await api.get(`/houses/${houseId}/members`);
      setMembersData(res.data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [houseId]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  if (loading || !membersData) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-48 w-full" />
        </div>
      </PageContainer>
    );
  }

  const myRole = membersData.myRole || 'member';
  const members = membersData.members || [];

  return (
    <PageContainer>
      <div className="flex flex-col gap-6">
        <h1 className="text-2xl font-semibold text-[var(--text)] font-inter">House Hub</h1>

        <div className="flex gap-1 border-b border-[var(--border)] overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={[
                'px-3.5 py-2.5 text-sm font-semibold font-inter whitespace-nowrap transition-base border-b-2',
                tab === t.id
                  ? 'border-[var(--accent)] text-[var(--accent)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]',
              ].join(' ')}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'notices' && (
          <NoticeBoardSection houseId={houseId} myRole={myRole} currentUserId={user?._id} />
        )}
        {tab === 'calendar' && (
          <SharedCalendarSection
            houseId={houseId}
            members={members}
            myRole={myRole}
            currentUserId={user?._id}
          />
        )}
        {tab === 'polls' && (
          <PollsSection houseId={houseId} myRole={myRole} currentUserId={user?._id} />
        )}
        {tab === 'chat' && (
          <HouseChatSection
            houseId={houseId}
            members={members}
            myRole={myRole}
            currentUserId={user?._id}
          />
        )}
        {tab === 'documents' && (
          <DocumentVaultSection houseId={houseId} myRole={myRole} currentUserId={user?._id} />
        )}
        {tab === 'maintenance' && (
          <MaintenanceSection
            houseId={houseId}
            baseCurrency={membersData.baseCurrency || 'INR'}
            myRole={myRole}
          />
        )}
        {tab === 'inventory' && (
          <AssetsInventorySection
            houseId={houseId}
            baseCurrency={membersData.baseCurrency || 'INR'}
            myRole={myRole}
          />
        )}
        {tab === 'meters' && (
          <UtilityMetersSection
            houseId={houseId}
            baseCurrency={membersData.baseCurrency || 'INR'}
            myRole={myRole}
          />
        )}
        {tab === 'activity' && (
          <ActivityFeedSection houseId={houseId} />
        )}
      </div>
    </PageContainer>
  );
};

export default HouseHub;
