import React, { useContext, useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Home, CheckSquare, IndianRupee, ShoppingBasket, Globe, Sun, Moon } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { Avatar, IconButton } from './ui/index.js';

const NAV_ITEMS = [
  { label: 'Home',    path: '/',       icon: Home,          end: true },
  { label: 'Tasks',   path: '/tasks',  icon: CheckSquare },
  { label: 'Ledger',  path: '/ledger', icon: IndianRupee },
  { label: 'Pantry',  path: '/pantry', icon: ShoppingBasket },
  { label: 'Colony',  path: '/colony', icon: Globe },
];

/**
 * AppSidebar — slim left rail, visible on md+ screens.
 */
const AppSidebar = () => {
  const { user } = useContext(AuthContext);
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
      className="hidden md:flex flex-col w-56 shrink-0 h-screen sticky top-0 bg-[var(--surface)] border-r border-[var(--border)] px-3 py-5 gap-1 overflow-y-auto"
      aria-label="Main navigation"
    >
      {/* Logo */}
      <NavLink
        to="/"
        className="flex items-center gap-2 px-3 py-2 mb-4 no-underline"
        aria-label="Kin home"
      >
        <span className="font-caveat text-3xl font-bold text-[var(--accent)] leading-none">
          kin
        </span>
      </NavLink>

      {/* Nav links */}
      <nav className="flex flex-col gap-0.5 flex-1">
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

      {/* User chip + theme toggle */}
      {user && (
        <div className="mt-4 flex flex-col gap-1">
          <IconButton
            label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={() => setDark((d) => !d)}
            size="sm"
            className="self-start ml-2"
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </IconButton>
          <button
            onClick={() => navigate('/profile')}
            className="flex items-center gap-2 px-3 py-2 rounded-[8px] hover:bg-[var(--surface-subtle)] transition-base w-full text-left"
            aria-label="Go to profile"
          >
            <Avatar name={user.name} size="sm" />
            <span className="text-xs font-medium text-[var(--text)] font-inter truncate">{user.name}</span>
          </button>
        </div>
      )}
    </aside>
  );
};

export default AppSidebar;
