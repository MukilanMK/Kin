import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { CurrencyProvider } from './context/CurrencyContext';
import ProtectedRoute from './components/ProtectedRoute';
import Dashboard from './pages/Dashboard';
import Home from './pages/Home';
import Tasks from './pages/Tasks';
import Ledger from './pages/Ledger';
import Pantry from './pages/Pantry';
import Colony from './pages/Colony';
import HouseHub from './pages/HouseHub';
import Login from './pages/Login';
import Register from './pages/Register';
import Onboarding from './pages/Onboarding';
import Profile from './pages/Profile';
import JoinInvite from './pages/JoinInvite';

function App() {
  return (
    <AuthProvider>
      <CurrencyProvider>
        <Router>
          <Routes>
            <Route path="/login"       element={<Login />} />
            <Route path="/register"    element={<Register />} />
            <Route path="/join/:token" element={<JoinInvite />} />
            <Route path="/onboarding"  element={<ProtectedRoute><Onboarding /></ProtectedRoute>} />
            <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>}>
              <Route index           element={<Home />} />
              <Route path="tasks"    element={<Tasks />} />
              <Route path="ledger"   element={<Ledger />} />
              <Route path="pantry"   element={<Pantry />} />
              <Route path="house"    element={<HouseHub />} />
              <Route path="colony"   element={<Colony />} />
              <Route path="profile"  element={<Profile />} />
            </Route>
          </Routes>
        </Router>
      </CurrencyProvider>
    </AuthProvider>
  );
}

export default App;
