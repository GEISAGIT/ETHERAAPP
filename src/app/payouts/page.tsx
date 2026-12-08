'use client';

import { AppLayout } from '@/components/layout/app-layout';
import { PayoutsClient } from '@/components/payouts/payouts-client';
import { useCollection, useDoc, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, doc, orderBy, query } from 'firebase/firestore';
import type {
  Appointment,
  Professional,
  ProfessionalPayout,
  ProfessionalPayoutConfig,
  UserProfile,
} from '@/lib/types';

export default function PayoutsPage() {
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();

  const userDocRef = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return doc(firestore, 'users', user.uid);
  }, [firestore, user]);

  const { data: userProfile, isLoading: profileLoading } = useDoc<UserProfile>(userDocRef);

  const canQueryAll =
    userProfile?.role === 'admin' ||
    userProfile?.permissions?.payouts?.view ||
    userProfile?.permissions?.transactions?.view ||
    ['grupodallax@gmail.com', 'vasin71888@him6.com', 'angeloricardo_9@hotmail.com'].includes(
      (user?.email || '').toLowerCase()
    );

  const professionalsQuery = useMemoFirebase(() => {
    if (!firestore || !user || !canQueryAll) return null;
    return query(collection(firestore, 'professionals'), orderBy('fullName', 'asc'));
  }, [firestore, user, canQueryAll]);

  const configsQuery = useMemoFirebase(() => {
    if (!firestore || !user || !canQueryAll) return null;
    return query(collection(firestore, 'professionalPayoutConfigs'));
  }, [firestore, user, canQueryAll]);

  const payoutsQuery = useMemoFirebase(() => {
    if (!firestore || !user || !canQueryAll) return null;
    return query(collection(firestore, 'professionalPayouts'));
  }, [firestore, user, canQueryAll]);

  const appointmentsQuery = useMemoFirebase(() => {
    if (!firestore || !user || !canQueryAll) return null;
    return query(collection(firestore, 'appointments'));
  }, [firestore, user, canQueryAll]);

  const usersQuery = useMemoFirebase(() => {
    if (!firestore || !user || !canQueryAll) return null;
    return query(collection(firestore, 'users'));
  }, [firestore, user, canQueryAll]);

  const { data: professionals, isLoading: profsLoading } = useCollection<Professional>(professionalsQuery);
  const { data: configs, isLoading: configsLoading } = useCollection<ProfessionalPayoutConfig>(configsQuery);
  const { data: payouts, isLoading: payoutsLoading } = useCollection<ProfessionalPayout>(payoutsQuery);
  const { data: appointments, isLoading: appsLoading } = useCollection<Appointment>(appointmentsQuery);
  const { data: users, isLoading: usersLoading } = useCollection<UserProfile>(usersQuery);

  const isLoading =
    isUserLoading ||
    profileLoading ||
    profsLoading ||
    configsLoading ||
    payoutsLoading ||
    appsLoading ||
    usersLoading;

  return (
    <AppLayout>
      <PayoutsClient
        professionals={professionals ?? []}
        configs={configs ?? []}
        payouts={payouts ?? []}
        appointments={appointments ?? []}
        users={users ?? []}
        userProfile={userProfile}
        isLoading={isLoading}
      />
    </AppLayout>
  );
}
