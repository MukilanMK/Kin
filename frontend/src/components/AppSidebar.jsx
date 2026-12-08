import React, { useContext, useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Eye, IndianRupee, CheckSquare, Home, Globe, Sun, Moon, LogOut, User as UserIcon } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import { Avatar, IconButton } from './ui/index.js';
import NotificationBell from './NotificationBell';
import CurrencySelector from './CurrencySelector';

const NAV_ITEMS = [
  { label: 'Glance', path: '/',       icon: Eye,          end: true },
  { label: 'Money',  path: '/ledger', icon: IndianRupee             },
  { label: 'Tasks',  path: '/tasks',  icon: CheckSquare             },
  { label: 'House',  path: '/house',  icon: Home                    },
  { label: 'Colony', path: '/colony', icon: Globe                   },
];

/**
 * AppSidebar — slim left rail, visible on md+ screens.
 */
const AppSidebar = () => {
  const { user, logout } = useContext(AuthContext);
  const { currency, changeCurrency } = useCurrency();
  const navigate = useNavigate();
  const [dark, setDark] = useState(() => {
    const stored = localStorage.getItem('theme');
    if (stored) return stored === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    localStorage.setItem('theme', dark ? 'dark' : 'light');
  }, [dark]);

  return (
    <aside
      className="hidden md:flex flex-col w-56 shrink-0 h-screen sticky top-0 bg-[var(--surface)] border-r border-[var(--border)] px-3 py-5 gap-1 overflow-visible z-30"
      aria-label="Main navigation"
    >
      {/* Logo */}
      <NavLink
        to="/"
        className="flex items-center gap-2 px-3 py-2 mb-4 no-underline"
        aria-label="Kin — go to Glance"
      >
        <span className="font-caveat text-3xl font-bold text-[var(--accent)] leading-none">
          kin
        </span>
      </NavLink>

      {/* Nav links */}
      <nav className="flex flex-col gap-0.5 flex-1 overflow-y-auto">
        {NAV_ITEMS.map(({ label, path, icon: Icon, end }) => (
          <NavLink
            key={path}
            to={path}
            end={end}
            className={({ isActive }) =>
              [
                'flex items-center gap-3 px-3 py-2.5 rounded-[8px] text-sm font-medium font-inter',
                'transition-base no-underline',
                isActive
                  ? 'nav-item-active'
                  : 'text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]',
              ].join(' ')
            }
          >
            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </nav>

      {/* User chip + notifications + currency + theme toggle + logout */}
      <div className="mt-4 flex flex-col gap-2">
        <div className="px-2">
          <CurrencySelector value={currency} onChange={changeCurrency} compact id="sidebar-currency" />
        </div>
        <div className="flex items-center gap-1 px-2">
          {user && <NotificationBell placement="sidebar" />}
          <IconButton
            label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={() => setDark((d) => !d)}
            size="sm"
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </IconButton>
        </div>
        <button
          type="button"
          onClick={() => navigate('/profile')}
          className="flex items-center gap-2 px-3 py-2 rounded-[8px] hover:bg-[var(--surface-subtle)] transition-base w-full text-left"
          aria-label="Go to profile"
        >
          {user?.name ? (
            <Avatar name={user.name} size="sm" />
          ) : (
            <UserIcon className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          )}
          <span className="text-xs font-medium text-[var(--text)] font-inter truncate">
            {user?.name || 'Profile'}
          </span>
        </button>
        <button
          type="button"
          onClick={logout}
          className="flex items-center gap-2 px-3 py-2 rounded-[8px] text-xs font-medium font-inter text-[var(--danger)] hover:bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] transition-base w-full text-left"
          aria-label="Log out"
        >
          <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Log out</span>
        </button>
      </div>
    </aside>
  );
};

export default AppSidebar;
