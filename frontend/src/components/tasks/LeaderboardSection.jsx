import React, { useState } from 'react';
import { Flame, Trophy } from 'lucide-react';
import { Card, SectionLabel, Avatar, Badge, EmptyState } from '../ui/index.js';

const LeaderboardSection = ({ leaderboard }) => {
  const [period, setPeriod] = useState('weekly'); // 'weekly' | 'monthly'
  const rows = (period === 'weekly' ? leaderboard?.weekly : leaderboard?.monthly) || [];

  return (
    <section aria-labelledby="leaderboard-heading" className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <SectionLabel id="leaderboard-heading">House Leaderboard</SectionLabel>
        <div className="inline-flex rounded-[8px] bg-[var(--surface-subtle)] p-0.5 border border-[var(--border)]">
          {[
            { id: 'weekly', label: 'This Week' },
            { id: 'monthly', label: 'This Month' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPeriod(opt.id)}
              className={[
                'px-3 py-1.5 rounded-[6px] text-xs font-semibold font-inter transition-base',
                period === opt.id
                  ? 'bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow-sm)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]',
              ].join(' ')}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <Card noPadding>
        {rows.length === 0 ? (
          <EmptyState
            icon={<Trophy className="w-7 h-7" />}
            title="No completed tasks yet"
            description="Complete tasks on time to earn points and build streaks!"
          />
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {rows.map((r, idx) => {
              const pts = period === 'weekly' ? r.weekPoints : r.monthPoints;
              const completed = period === 'weekly' ? r.weekCompleted : r.monthCompleted;
              return (
                <li key={r.userId} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-5 text-center font-space-mono text-sm font-bold text-[var(--text-muted)]">
                      #{idx + 1}
                    </span>
                    <Avatar name={r.name} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text)] font-inter truncate">{r.name}</p>
                      <p className="text-xs text-[var(--text-muted)] font-inter">
                        {completed} completed
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {r.streak > 0 && (
                      <Badge variant="warning">
                        <Flame className="w-3 h-3 mr-1" aria-hidden="true" />
                        {r.streak} streak
                      </Badge>
                    )}
                    <span className="text-sm font-bold font-space-mono text-[var(--accent)]">
                      {pts} pts
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </section>
  );
};

export default LeaderboardSection;
