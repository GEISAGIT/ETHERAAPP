
'use client';

import { useUser, useDoc, useMemoFirebase, useAuth, useFirestore } from '@/firebase';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import type { UserProfile } from '@/lib/types';
import { defaultPermissions } from '@/lib/data';

export default function Home() {
  const { user, isUserLoading } = useUser();
  const router = useRouter();
  const firestore = useFirestore();
  const auth = useAuth();

  const userDocRef = useMemoFirebase(() => {
    if (!user || !firestore) return null;
    return doc(firestore, 'users', user.uid);
  }, [firestore, user]);

  const { data: userProfile, isLoading: isProfileLoading } = useDoc<UserProfile>(userDocRef);

  const emailLower = user?.email?.toLowerCase();
  const isMaster = emailLower === 'grupodallax@gmail.com' || 
                   emailLower === 'vasin71888@him6.com' || 
                   emailLower === 'angeloricardo_9@hotmail.com';

  useEffect(() => {
    // Enquanto o status de auth ou o perfil estiverem sendo obtidos, aguarda
    if (isUserLoading || (user && isProfileLoading)) {
      return;
    }

    // Se auth finalizou e não há usuário logado, vai direto para login
    if (!user) {
      router.replace('/login');
      return;
    }
    
    // Auto-criação/reparo de perfil master se não existir no banco
    if (user && isMaster && !isProfileLoading && !userProfile && firestore) {
      const userRef = doc(firestore, 'users', user.uid);
      setDoc(userRef, {
        uid: user.uid,
        displayName: user.displayName || 'Administrador Master',
        email: user.email!,
        role: 'admin',
        status: 'active',
        createdAt: serverTimestamp(),
        permissions: defaultPermissions.admin,
      }, { merge: true }).then(() => {
        router.replace('/home');
      }).catch((err) => {
        console.error('Erro ao auto-criar perfil master:', err);
        router.replace('/home');
      });
      return;
    }

    // Se usuário e perfil carregaram com sucesso
    if (user && userProfile) {
      if (userProfile.mustChangePassword) {
        router.replace('/change-password');
        return;
      }

      if (userProfile.status === 'active' || isMaster) {
        router.replace('/home');
        return;
      } else {
        router.replace('/login');
        return;
      }
    }

    // Se o usuário está logado mas não possui perfil ativo cadastrado
    if (user && !isProfileLoading && !userProfile) {
      router.replace('/login');
      return;
    }

  }, [user, userProfile, isUserLoading, isProfileLoading, router, isMaster, firestore]);

  return (
    <div className="flex h-screen w-full flex-col items-center justify-center gap-3 bg-background text-foreground">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
      <p className="text-sm text-muted-foreground animate-pulse">Carregando Ethera...</p>
    </div>
  );
}
