import React, { useContext } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';

const PENDING_INVITE_KEY = 'kin_pending_invite_token';

const ProtectedRoute = ({ children }) => {
  const { user } = useContext(AuthContext);
  const location = useLocation();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Do not send a user with a pending invite to /onboarding before the join finishes
  const pendingInvite = localStorage.getItem(PENDING_INVITE_KEY);
  if (!user.houseId && pendingInvite) {
    const targetPath = `/join/${encodeURIComponent(pendingInvite)}`;
    if (location.pathname !== targetPath) {
      return <Navigate to={targetPath} replace />;
    }
  }

  // If user has no houseId and they aren't already on the onboarding page
  if (!user.houseId && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />;
  }

  return children;
};

export default ProtectedRoute;
