import React, { useState, useContext, useEffect, useCallback } from 'react';
import { LogOut, RefreshCw } from 'lucide-react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import CurrencySelector from '../components/CurrencySelector';
import AwayManager from '../components/AwayManager';
import {
  PageContainer, Card, SectionLabel, Button, Input,
  Avatar, Skeleton, FormMessage, useToast,
} from '../components/ui/index.js';

const Profile = () => {
  const { logout } = useContext(AuthContext);
  const { currency, changeCurrency } = useCurrency();
  const toast = useToast();
  const [profileData, setProfileData]       = useState(null);
  const [loading, setLoading]               = useState(true);
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [passwords, setPasswords]           = useState({ oldPassword: '', newPassword: '' });
  const [msg, setMsg]     = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchProfile = useCallback(() => {
    setLoading(true);
    api.get('/auth/profile')
      .then((res) => setProfileData(res.data))
      .catch((err) => console.error('Failed to fetch profile', err))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const handleLogout = (e) => {
    e.preventDefault();
    logout();
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setMsg(''); setError('');
    if (passwords.oldPassword === passwords.newPassword) {
      return setError('New password must be different from the old one.');
    }
    setSaving(true);
    try {
      const res = await api.put('/auth/reset-password', passwords);
      setMsg(res.data.message);
      setPasswords({ oldPassword: '', newPassword: '' });
      setShowPasswordForm(false);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to reset password.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <Skeleton className="w-14 h-14" rounded="full" />
            <div className="flex flex-col gap-2">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-48" />
            </div>
          </div>
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      </PageContainer>
    );
  }

  if (!profileData) {
    return (
      <PageContainer>
        <Card className="flex flex-col gap-4 items-start">
          <FormMessage kind="error" className="w-full">
            Failed to load profile. Please check your connection and try again.
          </FormMessage>
          <div className="flex gap-2">
            <Button variant="primary" size="sm" onClick={fetchProfile}>
              <RefreshCw className="w-4 h-4" aria-hidden="true" /> Retry
            </Button>
            <Button variant="danger" size="sm" onClick={handleLogout}>
              <LogOut className="w-4 h-4" aria-hidden="true" /> Log out
            </Button>
          </div>
        </Card>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <div className="flex flex-col gap-8">

        {/* ── Header ───────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Avatar name={profileData.name} size="xl" />
            <div>
              <h1 className="text-xl font-semibold text-[var(--text)] font-inter">{profileData.name}</h1>
              <p className="text-sm text-[var(--text-muted)] font-inter">@{profileData.username || profileData.email}</p>
            </div>
          </div>
          <Button variant="danger" size="sm" onClick={handleLogout}>
            <LogOut className="w-4 h-4" /> Log out
          </Button>
        </div>

        {/* ── Feedback ─────────────────────────────────────────────────── */}
        {msg   && <FormMessage kind="success">{msg}</FormMessage>}
        {error && <FormMessage kind="error">{error}</FormMessage>}

        {/* ── About you ────────────────────────────────────────────────── */}
        <section aria-labelledby="about-heading">
          <SectionLabel id="about-heading" className="mb-3">About You</SectionLabel>
          <Card>
            <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
              <ProfileField label="Full name"     value={profileData.name} />
              <ProfileField label="Email"         value={profileData.email} />
              <ProfileField label="Date of birth" value={profileData.dob ? new Date(profileData.dob).toLocaleDateString() : '—'} mono />
              <ProfileField label="Age"           value={profileData.age ?? '—'} />
              {profileData.gender && <ProfileField label="Gender" value={profileData.gender} />}
            </dl>
          </Card>
        </section>

        {/* ── Kin & Community ──────────────────────────────────────────── */}
        <section aria-labelledby="kin-heading">
          <SectionLabel id="kin-heading" className="mb-3">Kin & Community</SectionLabel>
          <Card>
            {profileData.houseId ? (
              <dl className="flex flex-col gap-4">
                <div className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
                  <ProfileField label="Home name" value={profileData.houseId.houseName} />
                  <ProfileField label="Home code" value={profileData.houseId.uniqueCode} mono />
                </div>

                {profileData.houseId.communityId ? (
                  <div className="grid sm:grid-cols-2 gap-x-6 gap-y-4 pt-4 border-t border-[var(--border)]">
                    <ProfileField label="Community"      value={profileData.houseId.communityId.communityName} />
                    <ProfileField label="Community code" value={profileData.houseId.communityId.uniqueCode} mono />
                  </div>
                ) : (
                  <p className="text-sm text-[var(--text-muted)] font-inter italic">Not part of a community.</p>
                )}
              </dl>
            ) : (
              <p className="text-sm text-[var(--text-muted)] font-inter italic">Not part of a Kin yet.</p>
            )}
          </Card>
        </section>

        {/* ── Preferences ──────────────────────────────────────────────── */}
        <section aria-labelledby="prefs-heading">
          <SectionLabel id="prefs-heading" className="mb-3">Display Currency</SectionLabel>
          <Card className="max-w-sm">
            <CurrencySelector
              label="Preferred currency"
              value={currency}
              onChange={async (code) => {
                await changeCurrency(code);
                toast.push(`Display currency set to ${code}`, 'success');
              }}
              id="profile-currency"
            />
            <p className="text-xs text-[var(--text-muted)] font-inter mt-2">
              Amounts across Kin convert live using cached exchange rates.
            </p>
          </Card>
        </section>

        {/* ── Away Mode ────────────────────────────────────────────────── */}
        <section aria-labelledby="away-heading">
          <SectionLabel id="away-heading" className="mb-3">Presence & Away Mode</SectionLabel>
          <AwayManager />
        </section>

        {/* ── Security ─────────────────────────────────────────────────── */}
        <section aria-labelledby="security-heading">
          <SectionLabel id="security-heading" className="mb-3">Security</SectionLabel>
          <Card className="max-w-sm">
            {!showPasswordForm ? (
              <Button variant="secondary" onClick={() => setShowPasswordForm(true)}>
                Change Password
              </Button>
            ) : (
              <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-4" noValidate>
                <Input label="Current password" type="password" autoComplete="current-password" value={passwords.oldPassword} onChange={(e) => setPasswords({ ...passwords, oldPassword: e.target.value })} required />
                <Input label="New password"     type="password" autoComplete="new-password"     value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} required />
                <div className="flex gap-3 justify-end">
                  <Button type="button" variant="ghost" size="sm" onClick={() => { setShowPasswordForm(false); setError(''); }}>Cancel</Button>
                  <Button type="submit" variant="primary" size="sm" loading={saving}>Save</Button>
                </div>
              </form>
            )}
          </Card>
        </section>

      </div>
    </PageContainer>
  );
};

/* ─── Helper ────────────────────────────────────────────────────────────────── */
const ProfileField = ({ label, value, mono = false }) => (
  <div>
    <dt className="text-xs font-semibold text-[var(--text-muted)] font-inter uppercase tracking-wide mb-0.5">{label}</dt>
    <dd className={`text-sm text-[var(--text)] ${mono ? 'font-space-mono' : 'font-inter'}`}>{value}</dd>
  </div>
);

export default Profile;
