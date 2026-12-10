'use client';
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
} from '@/lib/types';
import { StatsCards } from './stats-cards';
import { OverviewChart } from './overview-chart';
import { RecentTransactions } from './recent-transactions';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert';
import {
  Activity as ActivityIcon,
  AlertCircle,
  CalendarIcon,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { Skeleton } from '../ui/skeleton';
import { useState, useMemo } from 'react';
import { DrilldownExpenseChart } from './drilldown-expense-chart';
import { isWithinInterval } from 'date-fns';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Calendar } from '@/components/ui/calendar';
import type { DateRange } from 'react-day-picker';
import { ContractsOverview } from './contracts-overview';
import { GeneralStatement } from './general-statement';
import { CashflowCommitmentsTab } from './cashflow-commitments-tab';
import { ClinicalServicesTab } from './clinical-services-tab';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { parseFirestoreDate } from '@/lib/recurring-utils';
import { useToast } from '@/hooks/use-toast';
import {
  exportDashboardToExcel,
  exportDashboardToPDF,
  type DashboardExportScope,
} from '@/lib/dashboard-export';

interface DashboardClientProps {
  transactions: Transaction[];
  budgets: Budget[];
  contracts: Contract[];
  expenses: ExpenseTransaction[];
  boletos?: ContractBoleto[];
  payouts?: ProfessionalPayout[];
  appointments?: Appointment[];
  patients?: Patient[];
  stockItems?: StockItem[];
  activities?: Activity[];
  isLoading: boolean;
}

const TAB_LABELS: Record<'financial' | 'cashflow' | 'clinical', string> = {
  financial: 'Resumo Financeiro',
  cashflow: 'Caixa & Compromissos',
  clinical: 'Clínico, Serviços & Operacional',
};

export function DashboardClient({
  transactions,
  budgets,
  contracts,
  expenses,
  boletos = [],
  payouts = [],
  appointments = [],
  patients = [],
  stockItems = [],
  activities = [],
  isLoading,
}: DashboardClientProps) {
  const [filterDate, setFilterDate] = useState<DateRange | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<'financial' | 'cashflow' | 'clinical'>('financial');
  const [exportingKind, setExportingKind] = useState<'pdf' | 'excel' | null>(null);
  const { toast } = useToast();

  const filteredTransactions = useMemo(() => {
    if (!filterDate?.from) {
      return transactions;
    }

    // Set 'to' to be the end of the selected day if it's not set
    const toDate =
      filterDate.to ||
      new Date(
        filterDate.from.getFullYear(),
        filterDate.from.getMonth(),
        filterDate.from.getDate(),
        23,
        59,
        59
      );

    return transactions.filter((t) => {
      const transactionDate = parseFirestoreDate(t.date);
      return isWithinInterval(transactionDate, { start: filterDate.from!, end: toDate });
    });
  }, [transactions, filterDate]);

  const filteredExpenses = useMemo(() => {
    return filteredTransactions.filter((t) => t.type === 'expense') as ExpenseTransaction[];
  }, [filteredTransactions]);

  const handleExport = async (kind: 'pdf' | 'excel', scope: DashboardExportScope) => {
    setExportingKind(kind);
    try {
      const payload = {
        filteredTransactions,
        allExpenses: expenses,
        contracts,
        boletos,
        payouts,
        appointments,
        patients,
        stockItems,
        activities,
        filterDate,
      };

      if (kind === 'pdf') {
        await exportDashboardToPDF(payload, scope);
      } else {
        await exportDashboardToExcel(payload, scope);
      }

      toast({
        title: kind === 'pdf' ? 'PDF gerado com sucesso!' : 'Excel (.xlsx) gerado com sucesso!',
        description:
          scope === 'all'
            ? 'Relatório Gerencial Completo exportado com a logo da Ethera.'
            : `Relatório "${TAB_LABELS[scope]}" exportado para o período selecionado.`,
      });
    } catch (err) {
      console.error('Erro ao exportar relatório:', err);
      toast({
        variant: 'destructive',
        title: 'Erro na exportação',
        description: 'Não foi possível gerar o arquivo. Tente novamente.',
      });
    } finally {
      setExportingKind(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col gap-8">
        <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <div>
            <Skeleton className="h-9 w-48" />
            <Skeleton className="h-5 w-96 mt-2" />
          </div>
          <Skeleton className="h-10 w-40" />
        </header>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <Skeleton className="lg:col-span-1 h-[422px]" />
          <Skeleton className="h-[422px]" />
        </div>
        <div className="grid grid-cols-1 gap-8">
          <Skeleton className="h-[450px]" />
          <Skeleton className="h-[450px]" />
        </div>
      </div>
    );
  }

  const overspentBudgets = budgets.filter((b) => b.spent > b.amount);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-4">
            <h1 className="font-headline text-3xl font-bold tracking-tight">Painel Gerencial</h1>
          </div>
          <p className="text-muted-foreground">
            Bem-vindo de volta! Acompanhe as finanças, compromissos, serviços e operação da clínica.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
          {/* Seletor de Período */}
          <div className="flex items-center gap-1 flex-1 sm:flex-initial">
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  id="date"
                  variant={'outline'}
                  className={cn(
                    'w-full justify-start text-left font-normal sm:w-auto',
                    !filterDate && 'text-muted-foreground'
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {filterDate?.from ? (
                    filterDate.to ? (
                      <>
                        {format(filterDate.from, 'dd/MM/yyyy', { locale: ptBR })} -{' '}
                        {format(filterDate.to, 'dd/MM/yyyy', { locale: ptBR })}
                      </>
                    ) : (
                      format(filterDate.from, 'dd/MM/yyyy', { locale: ptBR })
                    )
                  ) : (
                    <span>Todo o Período</span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar
                  initialFocus
                  mode="range"
                  defaultMonth={filterDate?.from}
                  selected={filterDate}
                  onSelect={setFilterDate}
                  numberOfMonths={2}
                  locale={ptBR}
                />
              </PopoverContent>
            </Popover>
            {filterDate?.from && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setFilterDate(undefined)}
                title="Limpar filtro de período"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>

          {/* Exportar PDF */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                disabled={exportingKind !== null}
                className="gap-1.5 border-rose-200 hover:bg-rose-50 text-rose-700 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                {exportingKind === 'pdf' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileText className="h-4 w-4" />
                )}
                Exportar PDF
                <ChevronDown className="h-3.5 w-3.5 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="text-xs text-muted-foreground">
                PDF Executivo com Logo Ethera
              </DropdownMenuLabel>
              <DropdownMenuItem onClick={() => void handleExport('pdf', activeTab)}>
                <FileText className="mr-2 h-4 w-4 text-rose-600" />
                Aba atual ({TAB_LABELS[activeTab]})
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => void handleExport('pdf', 'financial')}>
                <Wallet className="mr-2 h-4 w-4 text-primary" />
                Resumo Financeiro
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void handleExport('pdf', 'cashflow')}>
                <TrendingUp className="mr-2 h-4 w-4 text-teal-600" />
                Caixa &amp; Compromissos
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void handleExport('pdf', 'clinical')}>
                <ActivityIcon className="mr-2 h-4 w-4 text-indigo-600" />
                Clínico, Serviços &amp; Operacional
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => void handleExport('pdf', 'all')}
                className="font-semibold text-primary"
              >
                <Layers className="mr-2 h-4 w-4" />
                Relatório Completo (Todas as Abas)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Exportar Excel (.xlsx) */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                disabled={exportingKind !== null}
                className="gap-1.5 border-emerald-200 hover:bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
              >
                {exportingKind === 'excel' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="h-4 w-4" />
                )}
                Exportar Excel
                <ChevronDown className="h-3.5 w-3.5 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="text-xs text-muted-foreground">
                Planilha .xlsx Estilizada com Logo
              </DropdownMenuLabel>
              <DropdownMenuItem onClick={() => void handleExport('excel', activeTab)}>
                <FileSpreadsheet className="mr-2 h-4 w-4 text-emerald-600" />
                Aba atual ({TAB_LABELS[activeTab]})
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => void handleExport('excel', 'financial')}>
                <Wallet className="mr-2 h-4 w-4 text-primary" />
                Resumo Financeiro
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void handleExport('excel', 'cashflow')}>
                <TrendingUp className="mr-2 h-4 w-4 text-teal-600" />
                Caixa &amp; Compromissos
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void handleExport('excel', 'clinical')}>
                <ActivityIcon className="mr-2 h-4 w-4 text-indigo-600" />
                Clínico, Serviços &amp; Operacional
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => void handleExport('excel', 'all')}
                className="font-semibold text-emerald-700 dark:text-emerald-400"
              >
                <Layers className="mr-2 h-4 w-4" />
                Relatório Completo (Todas as Abas)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {overspentBudgets.length > 0 && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Alerta de Orçamento!</AlertTitle>
          <AlertDescription>
            Você excedeu seu orçamento para: {overspentBudgets.map((b) => b.name).join(', ')}.
          </AlertDescription>
        </Alert>
      )}

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'financial' | 'cashflow' | 'clinical')}
        className="space-y-6"
      >
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="financial" className="gap-1.5">
            <Wallet className="h-4 w-4" />
            Financeiro
          </TabsTrigger>
          <TabsTrigger value="cashflow" className="gap-1.5">
            <TrendingUp className="h-4 w-4" />
            Caixa &amp; Compromissos
          </TabsTrigger>
          <TabsTrigger value="clinical" className="gap-1.5">
            <ActivityIcon className="h-4 w-4" />
            Clínico, Serviços &amp; Operacional
          </TabsTrigger>
        </TabsList>

        {/* ABA 1: FINANCEIRO (100% intacta conforme aprovado) */}
        <TabsContent value="financial" className="space-y-8 mt-0">
          <StatsCards transactions={filteredTransactions} />
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            <OverviewChart transactions={filteredTransactions} />
            <RecentTransactions transactions={filteredTransactions} />
          </div>
          <div className="grid grid-cols-1 gap-8">
            <DrilldownExpenseChart expenses={filteredExpenses} />
            <GeneralStatement transactions={filteredTransactions} />
            <ContractsOverview contracts={contracts} expenses={expenses} />
          </div>
        </TabsContent>

        {/* ABA 2: CAIXA & COMPROMISSOS */}
        <TabsContent value="cashflow" className="mt-0">
          <CashflowCommitmentsTab
            filteredTransactions={filteredTransactions}
            contracts={contracts}
            allExpenses={expenses}
            boletos={boletos}
            payouts={payouts}
            stockItems={stockItems}
            activities={activities}
          />
        </TabsContent>

        {/* ABA 3: CLÍNICO, SERVIÇOS & OPERACIONAL */}
        <TabsContent value="clinical" className="mt-0">
          <ClinicalServicesTab
            appointments={appointments}
            payouts={payouts}
            patients={patients}
            stockItems={stockItems}
            filterDate={filterDate}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
