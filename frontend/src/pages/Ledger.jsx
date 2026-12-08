import React, { useState, useEffect, useContext, useCallback } from 'react';
import { Plus, Edit2, Trash2, Paperclip, MessageSquare, CalendarOff } from 'lucide-react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import { toMinor } from '../utils/money';
import {
  PageContainer, Card, SectionLabel, Button, Badge,
  EmptyState, Skeleton, IconButton, Modal, useToast,
} from '../components/ui/index.js';
import ExpenseFormModal from '../components/ledger/ExpenseFormModal';
import SettleUpSection from '../components/ledger/SettleUpSection';
import RecurringBillsSection from '../components/ledger/RecurringBillsSection';
import BudgetsAndReportsSection from '../components/ledger/BudgetsAndReportsSection';
import ReceiptViewerModal from '../components/ledger/ReceiptViewerModal';
import CommentThread from '../components/CommentThread';
import ReactionBar from '../components/ReactionBar';

const currentMonthStr = () => {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

const Ledger = () => {
  const { user } = useContext(AuthContext);
  const { formatMinor } = useCurrency();
  const toast = useToast();

  const [tab, setTab] = useState('expenses'); // 'expenses' | 'bills' | 'reports'
  const [loading, setLoading] = useState(true);
  const [membersData, setMembersData] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [balancesData, setBalancesData] = useState(null);
  const [bills, setBills] = useState([]);
  const [budgetsData, setBudgetsData] = useState(null);
  const [summaryData, setSummaryData] = useState(null);
  const [reportMonth, setReportMonth] = useState(currentMonthStr);
  const [isAway, setIsAway] = useState(false);

  // Modals
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [viewingReceipt, setViewingReceipt] = useState(null);
  const [detailExpense, setDetailExpense] = useState(null);

  const houseId = user?.houseId;

  const loadAll = useCallback(async () => {
    if (!houseId) return;
    try {
      const [memRes, expRes, balRes, billRes, budRes, sumRes, awayRes] = await Promise.all([
        api.get(`/houses/${houseId}/members`),
        api.get(`/houses/${houseId}/expenses`, { params: { limit: 20 } }),
        api.get(`/houses/${houseId}/settlements/balances`),
        api.get(`/houses/${houseId}/bills`),
        api.get(`/houses/${houseId}/budgets`, { params: { month: reportMonth } }),
        api.get(`/houses/${houseId}/ledger/summary`, { params: { month: reportMonth } }),
        api.get('/away'),
      ]);
      setMembersData(memRes.data);
      setExpenses(expRes.data.items || []);
      setNextCursor(expRes.data.nextCursor || null);
      setHasMore(Boolean(expRes.data.hasMore));
      setBalancesData(balRes.data);
      setBills(billRes.data.bills || []);
      setBudgetsData(budRes.data);
      setSummaryData(sumRes.data);
      setIsAway(Boolean(awayRes.data?.isAway));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [houseId, reportMonth]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadMoreExpenses = async () => {
    if (!houseId || !nextCursor) return;
    try {
      const res = await api.get(`/houses/${houseId}/expenses`, {
        params: { limit: 20, cursor: nextCursor },
      });
      setExpenses((prev) => [...prev, ...(res.data.items || [])]);
      setNextCursor(res.data.nextCursor || null);
      setHasMore(Boolean(res.data.hasMore));
    } catch {
      toast.push('Could not load more expenses', 'error');
    }
  };

  const handleDeleteExpense = async (expenseId) => {
    try {
      await api.delete(`/houses/${houseId}/expenses/${expenseId}`);
      toast.push('Expense deleted', 'info');
      await loadAll();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not delete expense', 'error');
    }
  };

  if (loading || !membersData) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-10 w-56" />
          <div className="grid grid-cols-2 gap-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
          <Skeleton className="h-64 w-full" />
        </div>
      </PageContainer>
    );
  }

  const baseCurrency = membersData.baseCurrency || 'INR';
  const myRole = membersData.myRole || 'member';
  const isGuest = myRole === 'guest';
  const defaultSplitType = membersData.defaultSplitType || 'equal';
  const myNetMinor = balancesData?.netBalances?.[String(user?._id)] || 0;
  const categories = budgetsData?.expenseCategories || ['rent', 'groceries', 'utilities', 'maintenance', 'internet', 'other'];

  // Away users can view but not make any money changes
  const canWrite = !isGuest && !isAway;

  const canModifyExpense = (exp) => {
    if (myRole === 'admin' && !isAway) return true;
    const ownerId = String(exp.createdBy?._id || exp.createdBy || exp.paidBy?._id || exp.paidBy || '');
    return ownerId === String(user?._id) && canWrite;
  };

  return (
    <PageContainer>
      <div className="flex flex-col gap-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-[var(--text)] font-inter">Ledger</h1>
            <p className="text-xs text-[var(--text-muted)] font-inter">
              House base currency: <span className="font-space-mono font-bold">{baseCurrency}</span>
            </p>
          </div>

          {canWrite && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => { setEditingExpense(null); setShowExpenseModal(true); }}
            >
              <Plus className="w-4 h-4" aria-hidden="true" /> Add Expense
            </Button>
          )}
        </div>

        {/* Away banner */}
        {isAway && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-[10px] border border-[var(--warning)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)]">
            <CalendarOff className="w-4 h-4 text-[var(--warning)] shrink-0" aria-hidden="true" />
            <p className="text-sm font-inter text-[var(--text)]">
              You're currently <strong>away</strong> — viewing only. Go to{' '}
              <a href="/profile" className="underline font-semibold text-[var(--accent)]">Profile → Presence</a>{' '}
              to mark yourself as home.
            </p>
          </div>
        )}

        {/* Top balance summary cards */}
        <div className="grid grid-cols-2 gap-4">
          <Card>
            <p className="text-xs text-[var(--text-muted)] font-inter mb-1">
              {myNetMinor >= 0 ? 'You are owed' : 'You owe'}
            </p>
            <p
              className={[
                'text-xl sm:text-2xl font-bold font-space-mono',
                myNetMinor > 0
                  ? 'text-[var(--success)]'
                  : myNetMinor < 0
                    ? 'text-[var(--danger)]'
                    : 'text-[var(--text)]',
              ].join(' ')}
            >
              {formatMinor(Math.abs(myNetMinor), baseCurrency)}
            </p>
          </Card>

          <Card>
            <p className="text-xs text-[var(--text-muted)] font-inter mb-1">This month total</p>
            <p className="text-xl sm:text-2xl font-bold text-[var(--text)] font-space-mono">
              {formatMinor(summaryData?.totalMinor || 0, baseCurrency)}
            </p>
          </Card>
        </div>

        {/* Sub-navigation tabs */}
        <div className="flex gap-1 border-b border-[var(--border)] overflow-x-auto">
          {[
            { id: 'expenses', label: 'Expenses & Balances' },
            { id: 'bills', label: `Bills (${bills.length})` },
            { id: 'reports', label: 'Budgets & Reports' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={[
                'px-3.5 py-2.5 text-sm font-semibold font-inter whitespace-nowrap transition-base border-b-2',
                tab === t.id
                  ? 'border-[var(--accent)] text-[var(--accent)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]',
              ].join(' ')}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'expenses' && (
          <div className="flex flex-col gap-8">
            <SettleUpSection
              houseId={houseId}
              balancesData={balancesData}
              currentUserId={user?._id}
              canRecord={canWrite}
              onSettled={loadAll}
            />

            <section aria-labelledby="history-heading">
              <SectionLabel id="history-heading" className="mb-3">Expense History</SectionLabel>
              <Card noPadding>
                {expenses.length === 0 ? (
                  <EmptyState title="No expenses yet" description="Add your first shared expense to split costs." />
                ) : (
                  <>
                    <ul className="divide-y divide-[var(--border)]">
                      {expenses.map((exp) => {
                        const baseMin = exp.baseAmountMinor ?? toMinor(exp.amount || 0, baseCurrency);
                        const origMin = exp.amountMinor ?? baseMin;
                        const origCur = exp.currency || baseCurrency;
                        // Compute payment status client-side from payments array
                        const paidMinor = Array.isArray(exp.payments) && exp.payments.length > 0
                          ? exp.payments.reduce((s, p) => s + (p.amountMinor || 0), 0)
                          : baseMin; // legacy: treat as fully paid
                        const isPartial = paidMinor < baseMin && paidMinor > 0;
                        const remainingMinor = Math.max(0, baseMin - paidMinor);
                        return (
                          <li
                            key={exp._id}
                            className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-[var(--surface-subtle)] transition-base"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-semibold font-inter text-[var(--text)]">
                                  {exp.title}
                                </span>
                                <Badge variant="neutral">{exp.category || 'other'}</Badge>
                                {exp.splitType !== 'none' && (
                                  <Badge variant="accent">{exp.splitType || 'equal'}</Badge>
                                )}
                                {exp.splitType === 'none' && (
                                  <Badge variant="neutral">No split</Badge>
                                )}
                                {isPartial && (
                                  <Badge variant="warning">
                                    Partial · {formatMinor(remainingMinor, baseCurrency)} remaining
                                  </Badge>
                                )}
                              </div>
                              <p className="text-xs text-[var(--text-muted)] font-space-mono mt-1">
                                {new Date(exp.date || exp.createdAt).toLocaleDateString()} · Paid by{' '}
                                <span className="font-inter font-medium text-[var(--text)]">
                                  {exp.paidBy?.name || 'Member'}
                                </span>
                              </p>

                              {exp.receipts?.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 mt-2">
                                  {exp.receipts.map((r) => (
                                    <button
                                      key={r._id}
                                      type="button"
                                      onClick={() => setViewingReceipt(r)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-inter bg-[var(--surface-subtle)] border border-[var(--border)] text-[var(--accent)] hover:underline"
                                    >
                                      <Paperclip className="w-3 h-3" aria-hidden="true" />
                                      {r.originalName}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="flex flex-col items-end gap-1.5 shrink-0">
                              <span className="text-sm font-bold text-[var(--text)] font-space-mono">
                                {formatMinor(baseMin, baseCurrency)}
                              </span>
                              {origCur !== baseCurrency && (
                                <span className="text-[11px] text-[var(--text-muted)] font-space-mono">
                                  ({formatMinor(origMin, origCur)})
                                </span>
                              )}
                              <div className="flex items-center gap-1">
                                <IconButton
                                  label="Expense details and comments"
                                  size="sm"
                                  onClick={() => setDetailExpense(exp)}
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </IconButton>
                                {canModifyExpense(exp) && (
                                  <>
                                    <IconButton
                                      label="Edit expense"
                                      size="sm"
                                      onClick={() => { setEditingExpense(exp); setShowExpenseModal(true); }}
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </IconButton>
                                    <IconButton
                                      label="Delete expense"
                                      variant="danger"
                                      size="sm"
                                      onClick={() => handleDeleteExpense(exp._id)}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </IconButton>
                                  </>
                                )}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    {hasMore && (
                      <div className="p-3 border-t border-[var(--border)] flex justify-center">
                        <Button variant="secondary" size="sm" onClick={loadMoreExpenses}>
                          Load more
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </Card>
            </section>
          </div>
        )}

        {tab === 'bills' && (
          <RecurringBillsSection
            houseId={houseId}
            baseCurrency={baseCurrency}
            bills={bills}
            categories={categories}
            canManage={canWrite}
            onChanged={loadAll}
          />
        )}

        {tab === 'reports' && (
          <BudgetsAndReportsSection
            houseId={houseId}
            month={reportMonth}
            onMonthChange={setReportMonth}
            budgetsData={budgetsData}
            summaryData={summaryData}
            canManage={canWrite}
            onChanged={loadAll}
          />
        )}
      </div>

      {showExpenseModal && (
        <ExpenseFormModal
          houseId={houseId}
          baseCurrency={baseCurrency}
          members={membersData.members || []}
          categories={categories}
          currentUserId={user?._id}
          defaultSplitType={defaultSplitType}
          initialExpense={editingExpense}
          onSaved={loadAll}
          onClose={() => { setShowExpenseModal(false); setEditingExpense(null); }}
        />
      )}

      {viewingReceipt && (
        <ReceiptViewerModal receipt={viewingReceipt} onClose={() => setViewingReceipt(null)} />
      )}

      {detailExpense && (
        <Modal
          title={detailExpense.title}
          onClose={() => setDetailExpense(null)}
          size="md"
        >
          <div className="flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <span className="text-lg font-bold font-space-mono text-[var(--text)]">
                {formatMinor(detailExpense.baseAmountMinor ?? toMinor(detailExpense.amount || 0, baseCurrency), baseCurrency)}
              </span>
              <Badge variant="neutral">{detailExpense.splitType || 'equal'}</Badge>
            </div>

            {detailExpense.splits?.length > 0 && (
              <div className="p-3 rounded-[8px] bg-[var(--surface-subtle)] flex flex-col gap-1.5">
                <p className="text-xs font-semibold text-[var(--text-muted)] uppercase font-inter">Splits</p>
                {detailExpense.splits.map((s) => (
                  <div key={String(s.userId?._id || s.userId)} className="flex justify-between text-xs">
                    <span className="font-inter text-[var(--text)]">{s.userId?.name || 'Member'}</span>
                    <span className="font-space-mono text-[var(--text)]">{formatMinor(s.amountMinor, baseCurrency)}</span>
                  </div>
                ))}
              </div>
            )}

            {detailExpense.editHistory?.length > 0 && (
              <div className="text-xs text-[var(--text-muted)] font-inter">
                Edited {detailExpense.editHistory.length} time{detailExpense.editHistory.length === 1 ? '' : 's'}
              </div>
            )}

            <ReactionBar houseId={houseId} entityType="expense" entityId={detailExpense._id} />
            <CommentThread houseId={houseId} entityType="expense" entityId={detailExpense._id} />
          </div>
        </Modal>
      )}
    </PageContainer>
  );
};

export default Ledger;
