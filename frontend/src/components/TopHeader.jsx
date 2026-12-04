import React, { useContext, useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Sun, Moon } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { Avatar, IconButton } from './ui/index.js';
import NotificationBell from './NotificationBell';

/**
 * TopHeader — visible on mobile only (md+ uses sidebar).
 * Shows the Kin logo, a dark-mode toggle, and an avatar linking to Profile.
 */
const TopHeader = () => {
  const { user } = useContext(AuthContext);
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
    <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 h-14 bg-[var(--surface)] border-b border-[var(--border)]">
      {/* Logo */}
      <NavLink to="/" aria-label="Kin — go to Glance" className="no-underline">
        <span className="font-caveat text-2xl font-bold text-[var(--accent)] leading-none">kin</span>
      </NavLink>

      <div className="flex items-center gap-1">
        {/* Notifications */}
        {user && <NotificationBell placement="header" />}

        {/* Theme toggle */}
        <IconButton
          label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          onClick={() => setDark((d) => !d)}
          size="sm"
        >
          {dark
            ? <Sun  className="w-4 h-4" aria-hidden="true" />
            : <Moon className="w-4 h-4" aria-hidden="true" />}
        </IconButton>

        {/* Profile avatar */}
        {user && (
          <NavLink to="/profile" aria-label="Go to profile">
            <Avatar name={user.name} size="sm" />
          </NavLink>
        )}
      </div>
    </header>
  );
};

export default TopHeader;
