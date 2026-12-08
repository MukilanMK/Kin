import React, { useContext } from 'react';
import { Link } from 'react-router-dom';
import { Home, LogIn } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { Card, Button } from '../components/ui/index.js';

const NotFound = () => {
  const { user } = useContext(AuthContext);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <span className="font-caveat text-5xl font-bold text-[var(--accent)]">kin</span>
        </div>

        <Card className="text-center flex flex-col items-center gap-4">
          <p className="font-space-mono text-4xl font-bold text-[var(--accent)]">404</p>
          <div>
            <h1 className="text-xl font-semibold text-[var(--text)] font-inter">
              Page not found
            </h1>
            <p className="text-sm text-[var(--text-muted)] font-inter mt-1">
              That link doesn&apos;t match any page in Kin.
            </p>
          </div>
          <Link to={user ? '/' : '/login'} className="w-full no-underline">
            <Button variant="primary" size="md" className="w-full">
              {user ? (
                <>
                  <Home className="w-4 h-4" aria-hidden="true" />
                  Back to Kin
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  Go to Log in
                </>
              )}
            </Button>
          </Link>
        </Card>
      </div>
    </div>
  );
};

export default NotFound;
