'use client';
import { AppLayout } from '@/components/layout/app-layout';
import { DashboardClient } from '@/components/dashboard/dashboard-client';
import { useFirestore, useUser, useMemoFirebase, useCollection, useDoc } from '@/firebase';
import type {
  Activity,
  Appointment,
  Budget,
  Contract,
  ContractBoleto,
  ExpenseTransaction,
  Patient,
  ProfessionalPayout,
  StockItem,
  Transaction,
  UserProfile,
} from '@/lib/types';
import { collection, query, where, doc } from 'firebase/firestore';
import { useMemo } from 'react';
import { parseFirestoreDate } from '@/lib/recurring-utils';

const MASTER_EMAILS = [
  'grupodallax@gmail.com',
  'vasin71888@him6.com',
  'angeloricardo_9@hotmail.com',
];

export default function DashboardPage() {
  const firestore = useFirestore();
  const { user } = useUser();

  const userDocRef = useMemoFirebase(() => {
    if (!user) return null;
    return doc(firestore, 'users', user.uid);
  }, [firestore, user]);

  const { data: userProfile, isLoading: profileLoading } = useDoc<UserProfile>(userDocRef);

  const isMasterOrAdmin = useMemo(() => {
    const emailLower = (user?.email || '').toLowerCase();
    return userProfile?.role === 'admin' || MASTER_EMAILS.includes(emailLower);
  }, [user, userProfile]);

  const budgetsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'budgets'), where('userId', '==', user.uid));
  }, [firestore, user]);

  const incomesQuery = useMemoFirebase(() => {
    if (!firestore || !user || !userProfile) return null;
    const canViewAll = isMasterOrAdmin || userProfile.permissions?.transactions?.view;
    return canViewAll
      ? query(collection(firestore, 'incomes'))
      : query(collection(firestore, 'incomes'), where('userId', '==', user.uid));
  }, [firestore, user, userProfile, isMasterOrAdmin]);

  const expensesQuery = useMemoFirebase(() => {
    if (!firestore || !user || !userProfile) return null;
    const canViewAll = isMasterOrAdmin || userProfile.permissions?.transactions?.view;
    return canViewAll
      ? query(collection(firestore, 'expenses'))
      : query(collection(firestore, 'expenses'), where('userId', '==', user.uid));
  }, [firestore, user, userProfile, isMasterOrAdmin]);

  const contractsQuery = useMemoFirebase(() => {
    if (!firestore || !user || !userProfile) return null;
    const canViewAll =
      isMasterOrAdmin ||
      userProfile.permissions?.transactions?.view ||
      userProfile.permissions?.contracts?.view;
    return canViewAll
      ? query(collection(firestore, 'contracts'))
      : query(collection(firestore, 'contracts'), where('userId', '==', user.uid));
  }, [firestore, user, userProfile, isMasterOrAdmin]);

  const boletosQuery = useMemoFirebase(() => {
    if (!firestore || !user || !userProfile) return null;
    const canViewAll =
      isMasterOrAdmin ||
      userProfile.permissions?.transactions?.view ||
      userProfile.permissions?.contracts?.view;
    return canViewAll
      ? query(collection(firestore, 'contractBoletos'))
      : query(collection(firestore, 'contractBoletos'), where('userId', '==', user.uid));
  }, [firestore, user, userProfile, isMasterOrAdmin]);

  const payoutsQuery = useMemoFirebase(() => {
    if (!firestore || !user || !userProfile) return null;
    const canViewAll =
      isMasterOrAdmin ||
      userProfile.permissions?.payouts?.view ||
      userProfile.permissions?.transactions?.view;
    return canViewAll ? query(collection(firestore, 'professionalPayouts')) : null;
  }, [firestore, user, userProfile, isMasterOrAdmin]);

  const appointmentsQuery = useMemoFirebase(() => {
    if (!firestore || !user || !userProfile) return null;
    const canView = isMasterOrAdmin || userProfile.permissions?.calendar?.view;
    return canView ? query(collection(firestore, 'appointments')) : null;
  }, [firestore, user, userProfile, isMasterOrAdmin]);

  const patientsQuery = useMemoFirebase(() => {
    if (!firestore || !user || !userProfile) return null;
    const canView = isMasterOrAdmin || userProfile.permissions?.patients?.view;
    return canView ? query(collection(firestore, 'patients')) : null;
  }, [firestore, user, userProfile, isMasterOrAdmin]);

  const stockQuery = useMemoFirebase(() => {
    if (!firestore || !user || !userProfile) return null;
    const canView = isMasterOrAdmin || userProfile.permissions?.suppliesStock?.view;
    return canView ? query(collection(firestore, 'stock')) : null;
  }, [firestore, user, userProfile, isMasterOrAdmin]);

  const activitiesQuery = useMemoFirebase(() => {
    if (!firestore || !user || !userProfile) return null;
    const canView = isMasterOrAdmin || userProfile.permissions?.activities?.view;
    return canView ? query(collection(firestore, 'activities')) : null;
  }, [firestore, user, userProfile, isMasterOrAdmin]);

  const { data: incomes, isLoading: incomesLoading } = useCollection<Omit<Transaction, 'type'>>(incomesQuery);
  const { data: expenses, isLoading: expensesLoading } = useCollection<ExpenseTransaction>(expensesQuery);
  const { data: budgets, isLoading: budgetsLoading } = useCollection<Budget>(budgetsQuery);
  const { data: contracts, isLoading: contractsLoading } = useCollection<Contract>(contractsQuery);
  const { data: boletos } = useCollection<ContractBoleto>(boletosQuery);
  const { data: payouts } = useCollection<ProfessionalPayout>(payoutsQuery);
  const { data: appointments } = useCollection<Appointment>(appointmentsQuery);
  const { data: patients } = useCollection<Patient>(patientsQuery);
  const { data: stockItems } = useCollection<StockItem>(stockQuery);
  const { data: activities } = useCollection<Activity>(activitiesQuery);

  const transactions = useMemo(() => {
    const allIncomes = incomes?.map((item) => ({ ...item, type: 'income' as const })) ?? [];
    const allExpenses = expenses?.map((item) => ({ ...item, type: 'expense' as const })) ?? [];

    const combined = [...allIncomes, ...allExpenses];

    return combined.sort((a, b) => {
      const dateA = parseFirestoreDate(a.date).getTime();
      const dateB = parseFirestoreDate(b.date).getTime();
      return dateB - dateA;
    });
  }, [incomes, expenses]);

  const isLoading =
    incomesLoading || expensesLoading || budgetsLoading || profileLoading || contractsLoading;

  return (
    <AppLayout>
      <DashboardClient
        transactions={transactions}
        budgets={budgets ?? []}
        contracts={contracts ?? []}
        expenses={expenses ?? []}
        boletos={boletos ?? []}
        payouts={payouts ?? []}
        appointments={appointments ?? []}
        patients={patients ?? []}
        stockItems={stockItems ?? []}
        activities={activities ?? []}
        isLoading={isLoading}
      />
    </AppLayout>
  );
}
