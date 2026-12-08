'use client';

import { usePathname } from 'next/navigation';
import {
  SidebarContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarHeader,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
} from '@/components/ui/sidebar';
import { 
  ArrowRightLeft, 
  BarChart3, 
  LayoutDashboard, 
  PiggyBank, 
  Settings, 
  User, 
  Upload, 
  Users, 
  Banknote,
  Briefcase,
  Clock,
  Wallet,
  ChevronRight,
  Home,
  UserCheck,
  FileText,
  Tags,
  Package,
  Boxes,
  MapPin,
  ClipboardList,
  CheckCircle,
  Tag,
  UserRoundPlus,
  CalendarDays,
  Stethoscope,
  Award,
  HandCoins,
  ReceiptText
} from 'lucide-react';
import Link from 'next/link';
import { useUser, useFirestore } from '@/firebase';
import { useDoc, useMemoFirebase } from '@/firebase';
import { doc } from 'firebase/firestore';
import type { MenuItemKey, UserProfile, Permissions } from '@/lib/types';
import { useMemo } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

const homeItem = { key: 'home' as MenuItemKey, href: '/home', label: 'Início', icon: Home };
const dashboardItem = { key: 'dashboard' as MenuItemKey, href: '/dashboard', label: 'Painel Gerencial', icon: LayoutDashboard };

const financialMenuItems = [
  { key: 'transactions' as MenuItemKey, href: '/transactions', label: 'Transações', icon: ArrowRightLeft },
  { key: 'payouts' as MenuItemKey, href: '/payouts', label: 'Repasses e Comissões', icon: HandCoins },
  { key: 'contracts' as MenuItemKey, href: '/settings/contracts', label: 'Contratos', icon: FileText },
  { key: 'expenses' as MenuItemKey, href: '/settings/expenses', label: 'Classificação de Despesas', icon: Tags },
  { key: 'budgets' as MenuItemKey, href: '/budgets', label: 'Orçamentos', icon: PiggyBank },
  { key: 'reports' as MenuItemKey, href: '/reports', label: 'Relatórios', icon: BarChart3 },
  { key: 'apiBank' as MenuItemKey, href: '/api-bank', label: 'API BANK (BETA)', icon: Banknote },
];

const hrMenuItems = [
  { key: 'timeTracking' as MenuItemKey, href: '/hr/attendance', label: 'Controle de Ponto', icon: Clock },
  { key: 'employees' as MenuItemKey, href: '/hr/employees', label: 'Cadastro de Funcionários', icon: Users },
  { key: 'hrTimesheet' as MenuItemKey, href: '/hr/timesheet', label: 'Controle de Funcionários', icon: UserCheck },
];

const suppliesMenuItems = [
  { key: 'suppliesStock' as MenuItemKey, href: '/supplies/stock', label: 'Lista de Itens', icon: Boxes },
  { key: 'stockCategories' as MenuItemKey, href: '/supplies/categories', label: 'Cadastro de Categorias', icon: Tag },
  { key: 'addresses' as MenuItemKey, href: '/settings/addresses', label: 'Locais de Armazenamento', icon: MapPin },
];

const operationMenuItems = [
  { key: 'consultations' as MenuItemKey, href: '/operations/consultation', label: 'Atendimento', icon: Stethoscope },
  { key: 'calendar' as MenuItemKey, href: '/operations/calendar', label: 'Agenda', icon: CalendarDays },
  { key: 'activities' as MenuItemKey, href: '/activities', label: 'Gestão de Atividades', icon: ClipboardList },
  { key: 'patients' as MenuItemKey, href: '/operations/patients', label: 'Cadastro de Pacientes', icon: UserRoundPlus },
  { key: 'professionals' as MenuItemKey, href: '/operations/professionals', label: 'Cadastro de Profissionais', icon: Stethoscope },
  { key: 'specialties' as MenuItemKey, href: '/operations/specialties', label: 'Cadastro de Especialidades', icon: Award },
];

const managementMenuItems = [
  { key: 'upload' as MenuItemKey, href: '/upload', label: 'Upload', icon: Upload },
  { key: 'userManagement' as MenuItemKey, href: '/user-management', label: 'Gerenciar Usuários', icon: Users },
];

const userMenuItems = [
  { key: 'profile' as MenuItemKey, href: '/my-payouts', label: 'Meus Repasses', icon: ReceiptText },
  { key: 'profile' as MenuItemKey, href: '/profile', label: 'Perfil', icon: User },
  { key: 'settings' as MenuItemKey, href: '/settings', label: 'Configurações', icon: Settings },
];

export function AppSidebar() {
  const pathname = usePathname();
  const logoUrl = 'https://firebasestorage.googleapis.com/v0/b/studio-1445297951-c95ca.firebasestorage.app/o/uploads%2FjZm8ue98mEO7A0GSDTmExq8HYD82%2Fsimbolo_semfundo_verdeclaro.png?alt=media&token=c68144ba-c10e-4921-8fe7-eb791d34eebe';
  const { user } = useUser();
  const firestore = useFirestore();

  const userDocRef = useMemoFirebase(() => {
    if (!user || !firestore) return null;
    return doc(firestore, 'users', user.uid);
  }, [firestore, user]);

  const { data: userProfile } = useDoc<UserProfile>(userDocRef);
  
  const filterMenuItems = (items: any[]) => {
    const emailLower = user?.email?.toLowerCase();
    const isAdminMaster = emailLower === 'grupodallax@gmail.com' || emailLower === 'vasin71888@him6.com' || emailLower === 'angeloricardo_9@hotmail.com';
    if (isAdminMaster) return items;
    if (!userProfile) return items.filter(item => item.key === 'profile' || item.key === 'home');
    return items.filter(item => {
        if (userProfile.role === 'admin') return true;
        const pagePermissions = userProfile.permissions?.[item.key as keyof Permissions];
        if (pagePermissions && typeof pagePermissions === 'object' && 'view' in pagePermissions) {
          return pagePermissions.view === true;
        }
        return false;
    });
  };

  const homeVisible = useMemo(() => filterMenuItems([homeItem]).length > 0, [userProfile, user]);
  const dashboardVisible = useMemo(() => filterMenuItems([dashboardItem]).length > 0, [userProfile, user]);
  const financialItems = useMemo(() => filterMenuItems(financialMenuItems), [userProfile, user]);
  const hrItems = useMemo(() => filterMenuItems(hrMenuItems), [userProfile, user]);
  const suppliesItems = useMemo(() => filterMenuItems(suppliesMenuItems), [userProfile, user]);
  const operationItems = useMemo(() => filterMenuItems(operationMenuItems), [userProfile, user]);
  const managementItems = useMemo(() => filterMenuItems(managementMenuItems), [userProfile, user]);
  const userItems = useMemo(() => filterMenuItems(userMenuItems), [userProfile, user]);

  const isActive = (href: string) => {
    if (href === '/settings') return pathname.startsWith('/settings') && !pathname.includes('addresses');
    if (href === '/user-management') return pathname.startsWith('/user-management');
    return pathname === href;
  };

  return (
    <>
      <SidebarHeader>
        <div className="flex items-center justify-center gap-2 py-2">
          <img src={logoUrl} alt="Ethera Logo" className="w-8 h-8" />
          <span className="font-headline text-xl font-semibold text-primary">Ethera</span>
        </div>
      </SidebarHeader>
      <SidebarContent className="p-2 space-y-2">
        <SidebarGroup>
          <SidebarMenu>
            {homeVisible && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={isActive(homeItem.href)} className={isActive(homeItem.href) ? 'text-primary font-bold' : 'text-primary'}>
                  <Link href={homeItem.href}><homeItem.icon /><span>{homeItem.label}</span></Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}
            {dashboardVisible && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={isActive(dashboardItem.href)} className={isActive(dashboardItem.href) ? 'text-primary font-bold' : 'text-primary'}>
                  <Link href={dashboardItem.href}><dashboardItem.icon /><span>{dashboardItem.label}</span></Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}
          </SidebarMenu>
        </SidebarGroup>

        {operationItems.length > 0 && (
          <Collapsible asChild defaultOpen={true} className="group/collapsible">
            <SidebarGroup>
              <SidebarGroupLabel asChild>
                <CollapsibleTrigger className="flex w-full items-center gap-2 px-2 text-primary font-bold uppercase tracking-wider text-[11px] cursor-pointer hover:bg-sidebar-accent/50 rounded-sm transition-colors py-2">
                  <CheckCircle className="h-3.5 w-3.5 text-primary" />
                  <span>Operacional</span>
                  <ChevronRight className="ml-auto h-3.5 w-3.5 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                </CollapsibleTrigger>
              </SidebarGroupLabel>
              <CollapsibleContent>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {operationItems.map(({ href, label, icon: Icon }) => (
                      <SidebarMenuItem key={href}>
                        <SidebarMenuButton asChild isActive={isActive(href)} className={isActive(href) ? 'text-primary font-bold' : 'text-primary'}>
                          <Link href={href}><Icon /><span>{label}</span></Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </CollapsibleContent>
            </SidebarGroup>
          </Collapsible>
        )}

        {financialItems.length > 0 && (
          <Collapsible asChild defaultOpen={true} className="group/collapsible">
            <SidebarGroup>
              <SidebarGroupLabel asChild>
                <CollapsibleTrigger className="flex w-full items-center gap-2 px-2 text-primary font-bold uppercase tracking-wider text-[11px] cursor-pointer hover:bg-sidebar-accent/50 rounded-sm transition-colors py-2">
                  <Wallet className="h-3.5 w-3.5 text-primary" />
                  <span>Financeiro</span>
                  <ChevronRight className="ml-auto h-3.5 w-3.5 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                </CollapsibleTrigger>
              </SidebarGroupLabel>
              <CollapsibleContent>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {financialItems.map(({ href, label, icon: Icon }) => (
                      <SidebarMenuItem key={href}>
                        <SidebarMenuButton asChild isActive={isActive(href)} className={isActive(href) ? 'text-primary font-bold' : 'text-primary'}>
                          <Link href={href}><Icon /><span>{label}</span></Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </CollapsibleContent>
            </SidebarGroup>
          </Collapsible>
        )}

        {hrItems.length > 0 && (
          <Collapsible asChild defaultOpen={true} className="group/collapsible">
            <SidebarGroup>
              <SidebarGroupLabel asChild>
                <CollapsibleTrigger className="flex w-full items-center gap-2 px-2 text-primary font-bold uppercase tracking-wider text-[11px] cursor-pointer hover:bg-sidebar-accent/50 rounded-sm transition-colors py-2">
                  <Briefcase className="h-3.5 w-3.5 text-primary" />
                  <span>Recursos Humanos</span>
                  <ChevronRight className="ml-auto h-3.5 w-3.5 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                </CollapsibleTrigger>
              </SidebarGroupLabel>
              <CollapsibleContent>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {hrItems.map(({ href, label, icon: Icon }) => (
                      <SidebarMenuItem key={href}>
                        <SidebarMenuButton asChild isActive={isActive(href)} className={isActive(href) ? 'text-primary font-bold' : 'text-primary'}>
                          <Link href={href}><Icon /><span>{label}</span></Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </CollapsibleContent>
            </SidebarGroup>
          </Collapsible>
        )}

        {suppliesMenuItems.length > 0 && (
          <Collapsible asChild defaultOpen={true} className="group/collapsible">
            <SidebarGroup>
              <SidebarGroupLabel asChild>
                <CollapsibleTrigger className="flex w-full items-center gap-2 px-2 text-primary font-bold uppercase tracking-wider text-[11px] cursor-pointer hover:bg-sidebar-accent/50 rounded-sm transition-colors py-2">
                  <Package className="h-3.5 w-3.5 text-primary" />
                  <span>Suprimentos</span>
                  <ChevronRight className="ml-auto h-3.5 w-3.5 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                </CollapsibleTrigger>
              </SidebarGroupLabel>
              <CollapsibleContent>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {suppliesItems.map(({ href, label, icon: Icon }) => (
                      <SidebarMenuItem key={href}>
                        <SidebarMenuButton asChild isActive={isActive(href)} className={isActive(href) ? 'text-primary font-bold' : 'text-primary'}>
                          <Link href={href}><Icon /><span>{label}</span></Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </CollapsibleContent>
            </SidebarGroup>
          </Collapsible>
        )}

        {managementItems.length > 0 && (
          <Collapsible asChild defaultOpen={false} className="group/collapsible">
            <SidebarGroup>
              <SidebarGroupLabel asChild>
                <CollapsibleTrigger className="flex w-full items-center gap-2 px-2 text-primary font-bold uppercase tracking-wider text-[11px] cursor-pointer hover:bg-sidebar-accent/50 rounded-sm transition-colors py-2">
                  <Settings className="h-3.5 w-3.5 text-primary" />
                  <span>Administração</span>
                  <ChevronRight className="ml-auto h-3.5 w-3.5 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                </CollapsibleTrigger>
              </SidebarGroupLabel>
              <CollapsibleContent>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {managementItems.map(({ href, label, icon: Icon }) => (
                      <SidebarMenuItem key={href}>
                        <SidebarMenuButton asChild isActive={isActive(href)} className={isActive(href) ? 'text-primary font-bold' : 'text-primary'}>
                          <Link href={href}><Icon /><span>{label}</span></Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </CollapsibleContent>
            </SidebarGroup>
          </Collapsible>
        )}

        <Collapsible asChild defaultOpen={true} className="group/collapsible">
          <SidebarGroup>
            <SidebarGroupLabel asChild>
              <CollapsibleTrigger className="flex w-full items-center gap-2 px-2 text-primary font-bold uppercase tracking-wider text-[11px] cursor-pointer hover:bg-sidebar-accent/50 rounded-sm transition-colors py-2">
                <User className="h-3.5 w-3.5 text-primary" />
                <span>Usuário</span>
                <ChevronRight className="ml-auto h-3.5 w-3.5 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
              </CollapsibleTrigger>
            </SidebarGroupLabel>
            <CollapsibleContent>
              <SidebarGroupContent>
                <SidebarMenu>
                  {userItems.map(({ href, label, icon: Icon }) => (
                    <SidebarMenuItem key={href}>
                      <SidebarMenuButton asChild isActive={isActive(href)} className={isActive(href) ? 'text-primary font-bold' : 'text-primary'}>
                        <Link href={href}><Icon /><span>{label}</span></Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </CollapsibleContent>
          </SidebarGroup>
        </Collapsible>
      </SidebarContent>
    </>
  );
}
