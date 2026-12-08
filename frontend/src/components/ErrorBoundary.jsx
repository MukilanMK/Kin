import React from 'react';
import { RefreshCw, LogOut, AlertTriangle } from 'lucide-react';
import { clearSessionStorage } from '../api';
import { Card, Button } from './ui/index.js';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('Global ErrorBoundary caught:', error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleLogout = () => {
    clearSessionStorage();
    window.location.replace('/login');
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] px-4 py-12">
          <div className="w-full max-w-sm">
            <div className="text-center mb-6">
              <span className="font-caveat text-5xl font-bold text-[var(--accent)]">kin</span>
            </div>
            <Card className="text-center flex flex-col items-center gap-4">
              <div className="w-12 h-12 rounded-full bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] flex items-center justify-center">
                <AlertTriangle className="w-6 h-6 text-[var(--danger)]" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-lg font-semibold text-[var(--text)] font-inter">
                  Something went wrong
                </h1>
                <p className="text-sm text-[var(--text-muted)] font-inter mt-1">
                  An unexpected error occurred. Try reloading, or log out to reset your session.
                </p>
              </div>
              <div className="flex gap-2 w-full">
                <Button variant="primary" size="md" onClick={this.handleReload} className="flex-1">
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  Reload
                </Button>
                <Button variant="secondary" size="md" onClick={this.handleLogout} className="flex-1">
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  Log out
                </Button>
              </div>
            </Card>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
