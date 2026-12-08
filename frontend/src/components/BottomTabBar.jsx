import React from 'react';
import { NavLink } from 'react-router-dom';
import { Eye, IndianRupee, CheckSquare, Home, Globe } from 'lucide-react';

const TABS = [
  { label: 'Glance', path: '/',       icon: Eye,          end: true  },
  { label: 'Money',  path: '/ledger', icon: IndianRupee              },
  { label: 'Tasks',  path: '/tasks',  icon: CheckSquare              },
  { label: 'House',  path: '/house',  icon: Home                     },
  { label: 'Colony', path: '/colony', icon: Globe                    },
];

/**
 * BottomTabBar — fixed bottom nav for mobile (hidden on md+).
 */
const BottomTabBar = () => (
  <nav
    aria-label="Main navigation"
    className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--surface)] border-t border-[var(--border)] flex"
    style={{ height: '64px' }}
  >
    {TABS.map(({ label, path, icon: Icon, end }) => (
      <NavLink
        key={path}
        to={path}
        end={end}
        className={({ isActive }) =>
          [
            'flex-1 flex flex-col items-center justify-center gap-0.5',
            'text-[10px] font-semibold font-inter transition-base no-underline touch-target',
            isActive
              ? 'text-[var(--accent)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text)]',
          ].join(' ')
        }
        aria-label={label}
      >
        {({ isActive }) => (
          <>
            <Icon
              className={`w-5 h-5 ${isActive ? 'text-[var(--accent)]' : ''}`}
              aria-hidden="true"
            />
            <span>{label}</span>
          </>
        )}
      </NavLink>
    ))}
  </nav>
);

export default BottomTabBar;
