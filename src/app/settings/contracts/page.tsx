
'use client';
import { AppLayout } from '@/components/layout/app-layout';
import { ContractsClient } from '@/components/settings/contracts-client';
import { useCollection, useFirestore, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, query, where, doc } from 'firebase/firestore';
import type { Contract, ContractBoleto, ExpenseTransaction, UserProfile } from '@/lib/types';


export default function ContractsPage() {
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();

  const userDocRef = useMemoFirebase(() => {
    if (!user) return null;
    return doc(firestore, 'users', user.uid);
  }, [firestore, user]);

  const { data: userProfile, isLoading: profileLoading } = useDoc<UserProfile>(userDocRef);

  const contractsQuery = useMemoFirebase(() => {
    if (!firestore || !user || !userProfile) return null;
    const canViewAll =
      userProfile.role === 'admin' ||
      userProfile.permissions?.transactions?.view ||
      userProfile.permissions?.contracts?.view;
    return canViewAll
      ? query(collection(firestore, 'contracts'))
      : query(collection(firestore, 'contracts'), where('userId', '==', user.uid));
  }, [firestore, user, userProfile]);

  const boletosQuery = useMemoFirebase(() => {
    if (!firestore || !user || !userProfile) return null;
    const canViewAll =
      userProfile.role === 'admin' ||
      userProfile.permissions?.transactions?.view ||
      userProfile.permissions?.contracts?.view;
    return canViewAll
      ? query(collection(firestore, 'contractBoletos'))
      : query(collection(firestore, 'contractBoletos'), where('userId', '==', user.uid));
  }, [firestore, user, userProfile]);

  const expensesQuery = useMemoFirebase(() => {
    if (!firestore || !user || !userProfile) return null;
    const canViewAll =
      userProfile.role === 'admin' ||
      userProfile.permissions?.transactions?.view;
    return canViewAll
      ? query(collection(firestore, 'expenses'))
      : query(collection(firestore, 'expenses'), where('userId', '==', user.uid));
  }, [firestore, user, userProfile]);

  const { data: contracts, isLoading: contractsLoading } = useCollection<Contract>(contractsQuery);
  const { data: boletos, isLoading: boletosLoading } = useCollection<ContractBoleto>(boletosQuery);
  const { data: expenses, isLoading: expensesLoading } = useCollection<ExpenseTransaction>(expensesQuery);

  const isLoading = isUserLoading || contractsLoading || boletosLoading || expensesLoading || profileLoading;

  return (
    <AppLayout>
      <ContractsClient 
        contracts={contracts ?? []}
        boletos={boletos ?? []}
        expenses={expenses ?? []}
        isLoading={isLoading}
      />
    </AppLayout>
  );
}

    
