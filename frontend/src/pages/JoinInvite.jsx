import React, { useState, useEffect, useContext, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Users, CheckCircle2 } from 'lucide-react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';
import {
  Button, Card, FormMessage, Skeleton, Badge, useToast,
} from '../components/ui/index.js';

const PENDING_INVITE_KEY = 'kin_pending_invite_token';

const JoinInvite = () => {
  const { token } = useParams();
  const { user, setUser } = useContext(AuthContext);
  const navigate = useNavigate();
  const toast = useToast();

  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [pendingMsg, setPendingMsg] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.get(`/invites/${token}`)
      .then((res) => {
        if (active) setPreview(res.data);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'This invite link is invalid or expired.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [token]);

  const handleJoin = useCallback(async () => {
    setError('');
    setPendingMsg('');
    setJoining(true);
    try {
      const res = await api.post(`/invites/${token}/accept`);
      localStorage.removeItem(PENDING_INVITE_KEY);

      if (res.data.status === 'pending') {
        setPendingMsg(res.data.message || 'Join request sent to house admin.');
        toast.push('Join request sent for approval', 'info');
        return;
      }

      const updatedUser = { ...user, houseId: res.data.houseId, role: 'Member' };
      localStorage.setItem('user', JSON.stringify(updatedUser));
      setUser(updatedUser);
      toast.push(`Welcome to ${res.data.houseName}!`, 'success');
      navigate('/');
    } catch (err) {
      localStorage.removeItem(PENDING_INVITE_KEY);
      setError(err.response?.data?.message || 'Could not accept this invite.');
    } finally {
      setJoining(false);
    }
  }, [token, user, setUser, navigate, toast]);

  // Auto-join if returning right after login/register for this invite
  useEffect(() => {
    const saved = localStorage.getItem(PENDING_INVITE_KEY);
    if (user && preview?.valid && saved === token && !joining && !pendingMsg && !error) {
      handleJoin();
    }
  }, [user, preview, token, joining, pendingMsg, error, handleJoin]);

  const startAuthFlow = (path) => {
    localStorage.setItem(PENDING_INVITE_KEY, token);
    navigate(`${path}?redirect=${encodeURIComponent(`/join/${token}`)}`);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <span className="font-caveat text-5xl font-bold text-[var(--accent)]">kin</span>
          <p className="text-sm text-[var(--text-muted)] font-inter mt-1">House invitation</p>
        </div>

        <Card>
          {loading ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-11 w-full mt-2" />
            </div>
          ) : error && !preview ? (
            <div className="flex flex-col gap-4">
              <FormMessage kind="error">{error}</FormMessage>
              <Link to={user ? '/' : '/login'} className="text-sm text-center text-[var(--accent)] font-semibold">
                {user ? 'Go to Home' : 'Go to Login'}
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h1 className="text-xl font-semibold text-[var(--text)] font-inter">
                    {preview?.houseName}
                  </h1>
                  {preview?.requireInviteApproval && (
                    <Badge variant="warning">Approval required</Badge>
                  )}
                </div>
                <p className="flex items-center gap-1.5 text-sm text-[var(--text-muted)] font-inter mt-1">
                  <Users className="w-4 h-4" aria-hidden="true" />
                  {preview?.memberCount ?? 0} member{preview?.memberCount === 1 ? '' : 's'}
                </p>
              </div>

              {error && <FormMessage kind="error">{error}</FormMessage>}
              {pendingMsg && (
                <FormMessage kind="success">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    {pendingMsg}
                  </span>
                </FormMessage>
              )}

              {user ? (
                !pendingMsg && (
                  <Button
                    variant="primary"
                    size="md"
                    loading={joining}
                    onClick={handleJoin}
                    className="w-full"
                  >
                    {preview?.requireInviteApproval ? 'Request to Join' : 'Join House'}
                  </Button>
                )
              ) : (
                <div className="flex flex-col gap-2.5 pt-1">
                  <p className="text-xs text-[var(--text-muted)] font-inter">
                    Log in or create an account to join this home automatically.
                  </p>
                  <Button variant="primary" size="md" onClick={() => startAuthFlow('/login')} className="w-full">
                    Log in & Join
                  </Button>
                  <Button variant="secondary" size="md" onClick={() => startAuthFlow('/register')} className="w-full">
                    Create Account & Join
                  </Button>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};

export default JoinInvite;
