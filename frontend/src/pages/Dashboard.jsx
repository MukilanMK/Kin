import React from 'react';
import { Outlet } from 'react-router-dom';
import AppSidebar from '../components/AppSidebar';
import BottomTabBar from '../components/BottomTabBar';
import TopHeader from '../components/TopHeader';

const Dashboard = () => (
  <div className="flex min-h-screen bg-[var(--bg)]">
    {/* Desktop sidebar */}
    <AppSidebar />

    {/* Main content area */}
    <div className="flex flex-col flex-1 min-w-0">
      {/* Mobile header */}
      <TopHeader />

      <main className="flex-1 overflow-y-auto">
        <Outlet />
      </main>
    </div>

    {/* Mobile bottom tab bar */}
    <BottomTabBar />
  </div>
);

export default Dashboard;
