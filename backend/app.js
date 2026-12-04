import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.js';
import houseRoutes from './routes/house.js';
import communityRoutes from './routes/community.js';
import notificationsRoutes from './routes/notifications.js';
import currencyRoutes from './routes/currency.js';
import uploadsRoutes from './routes/uploads.js';
import commentsRoutes from './routes/comments.js';
import reactionsRoutes from './routes/reactions.js';
import activityRoutes from './routes/activity.js';
import invitesRoutes from './routes/invites.js';
import membersRoutes from './routes/members.js';
import awayRoutes from './routes/away.js';
import expensesRoutes from './routes/expenses.js';
import settlementsRoutes from './routes/settlements.js';
import billsRoutes from './routes/bills.js';
import budgetsRoutes from './routes/budgets.js';
import ledgerReportRoutes from './routes/ledgerReport.js';
import tasksV2Routes from './routes/tasks.js';
import choresRoutes from './routes/chores.js';
import noticesRoutes from './routes/notices.js';
import pollsRoutes from './routes/polls.js';
import eventsRoutes from './routes/events.js';
import chatRoutes from './routes/chat.js';
import maintenanceRoutes from './routes/maintenance.js';
import communityFeaturesRoutes from './routes/communityFeatures.js';
import communitySocialRoutes from './routes/communitySocial.js';
import categoriesRoutes from './routes/categories.js';
import groceryListsRoutes from './routes/groceryLists.js';
import dashboardRoutes from './routes/dashboard.js';

const app = express();

app.use(cors());
app.use(express.json());

// Existing routes (left untouched)
app.use('/api/auth', authRoutes);
app.use('/api/house', houseRoutes);
app.use('/api/community', communityRoutes);

// Phase 0 shared routes
app.use('/api/notifications', notificationsRoutes);
app.use('/api/currency', currencyRoutes);
app.use('/api', uploadsRoutes);
app.use('/api/houses/:houseId/comments', commentsRoutes);
app.use('/api/houses/:houseId/reactions', reactionsRoutes);
app.use('/api/houses/:houseId/activity', activityRoutes);

// Phase 1 routes
app.use('/api', invitesRoutes);
app.use('/api/houses/:houseId/members', membersRoutes);
app.use('/api', awayRoutes);

// Phase 2 routes
app.use('/api/houses/:houseId/expenses', expensesRoutes);
app.use('/api/houses/:houseId/settlements', settlementsRoutes);
app.use('/api/houses/:houseId/bills', billsRoutes);
app.use('/api/houses/:houseId/budgets', budgetsRoutes);
app.use('/api/houses/:houseId/ledger', ledgerReportRoutes);

// Phase 3 routes
app.use('/api/houses/:houseId/tasks', tasksV2Routes);
app.use('/api/houses/:houseId/chores', choresRoutes);

// Phase 4 routes
app.use('/api/houses/:houseId/notices', noticesRoutes);
app.use('/api/houses/:houseId/polls', pollsRoutes);
app.use('/api/houses/:houseId/events', eventsRoutes);
app.use('/api/houses/:houseId/chat', chatRoutes);

// Phase 5 routes
app.use('/api/houses/:houseId/maintenance', maintenanceRoutes);
// TODO (security job): documents, assets, meters routes removed in Change 3.
// Collections preserved; run scripts/cleanup-removed-collections.js to drop them.

// Phase 6 routes (mounted under /api/community/:communityId/*; routes/colony.js stays unmounted)
app.use('/api/community/:communityId', communityFeaturesRoutes);
app.use('/api/community/:communityId', communitySocialRoutes);

// Phase 7 aggregated dashboard
app.use('/api/houses/:houseId/dashboard', dashboardRoutes);

// Categories (Change 2)
app.use('/api/houses/:houseId/categories', categoriesRoutes);

// Grocery lists (Change 4)
app.use('/api/houses/:houseId/grocery-lists', groceryListsRoutes);

// Central error handler for async routes
app.use((err, _req, res, _next) => {
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    message: err.message || 'Internal server error',
  });
});

export default app;
