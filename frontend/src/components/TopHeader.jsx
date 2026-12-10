import React, { useContext, useEffect, useState, useRef } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Sun, Moon, User as UserIcon, LogOut } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { Avatar, IconButton } from './ui/index.js';
import NotificationBell from './NotificationBell';

/**
 * TopHeader — visible on mobile only (md+ uses sidebar).
 * Shows the Kin logo, notifications, dark-mode toggle, and an avatar menu (Profile + Log out).
 */
const TopHeader = () => {
  const { user, logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const [dark, setDark] = useState(() => {
    const stored = localStorage.getItem('theme');
    if (stored) return stored === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    localStorage.setItem('theme', dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  return (
    <header className="md:hidden sticky top-0 z-[45] flex items-center justify-between px-4 h-14 bg-[var(--surface)] border-b border-[var(--border)]">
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

        {/* Avatar menu */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Account menu"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="rounded-full p-0.5 focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            {user?.name ? (
              <Avatar name={user.name} size="sm" />
            ) : (
              <span className="w-8 h-8 rounded-full bg-[var(--surface-subtle)] border border-[var(--border)] flex items-center justify-center">
                <UserIcon className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
              </span>
            )}
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-44 rounded-[10px] bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-lg)] py-1 z-50"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  navigate('/profile');
                }}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-sm font-inter text-[var(--text)] hover:bg-[var(--surface-subtle)] text-left"
              >
                <UserIcon className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
                <span>Profile</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  logout();
                }}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-sm font-inter text-[var(--danger)] hover:bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] text-left"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Log out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default TopHeader;
