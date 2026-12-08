import React, { useState, useEffect, useContext, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Users, CheckCircle2, Home, ShieldAlert } from 'lucide-react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';
import {
  Button, Card, FormMessage, Skeleton, Badge, useToast,
} from '../components/ui/index.js';

const PENDING_INVITE_KEY = 'kin_pending_invite_token';

function getInviteErrorMessage(err) {
  const statusCode = err.response?.status;
  const inviteStatus = err.response?.data?.status;

  if (inviteStatus === 'expired') {
    return 'This invite link has expired. Ask a house admin to generate a new link.';
  }
  if (inviteStatus === 'revoked') {
    return 'This invite link has been revoked by a house admin.';
  }
  if (inviteStatus === 'exhausted') {
    return 'This invite link has reached its maximum number of uses.';
  }
  if (statusCode === 404) {
    return 'This invite link is invalid or no longer exists.';
  }
  return err.response?.data?.message || 'This invite link is invalid or expired.';
}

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
        if (active) setError(getInviteErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [token]);

  const alreadyInHouse = Boolean(user?.houseId);
  const alreadyInThisHouse = alreadyInHouse && preview?.houseId && String(user.houseId) === String(preview.houseId);

  useEffect(() => {
    if (alreadyInHouse) {
      localStorage.removeItem(PENDING_INVITE_KEY);
    }
  }, [alreadyInHouse]);

  const handleJoin = useCallback(async () => {
    if (alreadyInHouse) return;
    setError('');
    setPendingMsg('');
    setJoining(true);
    try {
      const res = await api.post(`/invites/${token}/accept`);
      localStorage.removeItem(PENDING_INVITE_KEY);

      if (res.data.status === 'pending') {
        setPendingMsg(res.data.message || 'Join request sent to the house admin for approval.');
        toast.push('Join request sent for approval', 'info');
        return;
      }

      const updatedUser = { ...user, houseId: res.data.houseId, role: 'Member' };
      localStorage.setItem('user', JSON.stringify(updatedUser));
      setUser(updatedUser);
      toast.push(`Welcome to ${res.data.houseName}!`, 'success');
      navigate('/', { replace: true });
    } catch (err) {
      localStorage.removeItem(PENDING_INVITE_KEY);
      setError(getInviteErrorMessage(err));
    } finally {
      setJoining(false);
    }
  }, [token, user, alreadyInHouse, setUser, navigate, toast]);

  // Auto-join if returning right after login/register for this invite
  useEffect(() => {
    const saved = localStorage.getItem(PENDING_INVITE_KEY);
    if (user && !alreadyInHouse && preview?.valid && saved === token && !joining && !pendingMsg && !error) {
      handleJoin();
    }
  }, [user, alreadyInHouse, preview, token, joining, pendingMsg, error, handleJoin]);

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
              <Link to={user ? '/' : '/login'} className="w-full no-underline">
                <Button variant="primary" size="md" className="w-full">
                  {user ? 'Go to App' : 'Go to Log in'}
                </Button>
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

              {preview?.requireInviteApproval && !alreadyInHouse && !pendingMsg && (
                <FormMessage kind="info">
                  This house requires admin approval. Your request will be reviewed before you can enter.
                </FormMessage>
              )}

              {error && <FormMessage kind="error">{error}</FormMessage>}
              {pendingMsg && (
                <div className="flex flex-col gap-3">
                  <FormMessage kind="success">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      {pendingMsg}
                    </span>
                  </FormMessage>
                  <Button variant="secondary" size="md" onClick={() => navigate('/onboarding')} className="w-full">
                    Go to Onboarding
                  </Button>
                </div>
              )}

              {user ? (
                alreadyInHouse ? (
                  <div className="flex flex-col gap-3">
                    <FormMessage kind="info">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                        {alreadyInThisHouse
                          ? `You are already a member of ${preview?.houseName}.`
                          : 'You already belong to another house in Kin.'}
                      </span>
                    </FormMessage>
                    <Button variant="primary" size="md" onClick={() => navigate('/')} className="w-full">
                      <Home className="w-4 h-4" aria-hidden="true" />
                      Go to App
                    </Button>
                  </div>
                ) : (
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
                )
              ) : (
                <div className="flex flex-col gap-2.5 pt-1">
                  <p className="text-xs text-[var(--text-muted)] font-inter">
                    Log in or create an account to join this home automatically.
                  </p>
                  <Button variant="primary" size="md" onClick={() => startAuthFlow('/login')} className="w-full">
                    Log in &amp; Join
                  </Button>
                  <Button variant="secondary" size="md" onClick={() => startAuthFlow('/register')} className="w-full">
                    Create Account &amp; Join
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
