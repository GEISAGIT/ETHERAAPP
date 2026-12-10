'use client';

import { useMemo } from 'react';
import type {
  Activity,
  Contract,
  ContractBoleto,
  ExpenseTransaction,
  ProfessionalPayout,
  StockItem,
  Transaction,
} from '@/lib/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  HandCoins,
  Package,
  Percent,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { addDays, differenceInDays, format, startOfDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  formatCurrencyBRL,
  generateContractCycleDates,
  getRecurringKey,
  isRecurringCyclePaid,
  parseFirestoreDate,
} from '@/lib/recurring-utils';

interface CashflowCommitmentsTabProps {
  filteredTransactions: Transaction[];
  contracts: Contract[];
  allExpenses: ExpenseTransaction[];
  boletos: ContractBoleto[];
  payouts: ProfessionalPayout[];
  stockItems: StockItem[];
  activities: Activity[];
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  pix: 'PIX',
  credit_card: 'Cartão de Crédito',
  debit_card: 'Cartão de Débito',
  cash: 'Dinheiro',
  insurance: 'Convênio',
  transfer: 'Transferência',
};

const PIE_COLORS = ['#673AB7', '#009688', '#F59E0B', '#EC4899', '#3B82F6', '#64748B'];

export function CashflowCommitmentsTab({
  filteredTransactions,
  contracts,
  allExpenses,
  boletos,
  payouts,
  stockItems,
  activities,
}: CashflowCommitmentsTabProps) {
  const today = useMemo(() => startOfDay(new Date()), []);

  // 1. Saúde Financeira Real (Período filtrado)
  const financialHealth = useMemo(() => {
    let totalIncome = 0;
    let totalExpense = 0;
    let fixedExpense = 0;
    let variableExpense = 0;
    let unclassifiedExpense = 0;

    filteredTransactions.forEach((t) => {
      const amt = Number(t.amount) || 0;
      if (t.type === 'income') {
        totalIncome += amt;
      } else {
        totalExpense += amt;
        const ct = (t as ExpenseTransaction).costType;
        if (ct === 'fixed') fixedExpense += amt;
        else if (ct === 'variable') variableExpense += amt;
        else unclassifiedExpense += amt;
      }
    });

    const pendingPayoutsTotal = payouts
      .filter((p) => p.status === 'pending')
      .reduce((acc, p) => acc + (Number(p.payoutAmount) || 0), 0);

    const pendingPayoutsCount = payouts.filter((p) => p.status === 'pending').length;

    const netResult = totalIncome - totalExpense;
    const netResultAfterPendingPayouts = netResult - pendingPayoutsTotal;
    const netMarginPct = totalIncome > 0 ? (netResult / totalIncome) * 100 : 0;
    const projectedMarginPct =
      totalIncome > 0 ? (netResultAfterPendingPayouts / totalIncome) * 100 : 0;

    // Cobertura do Custo Fixo (Break-even)
    const fixedCoveragePct =
      fixedExpense > 0 ? Math.min(100, (totalIncome / fixedExpense) * 100) : totalIncome > 0 ? 100 : 0;
    const missingForBreakEven = Math.max(0, fixedExpense - totalIncome);

    return {
      totalIncome,
      totalExpense,
      fixedExpense,
      variableExpense,
      unclassifiedExpense,
      pendingPayoutsTotal,
      pendingPayoutsCount,
      netResult,
      netResultAfterPendingPayouts,
      netMarginPct,
      projectedMarginPct,
      fixedCoveragePct,
      missingForBreakEven,
    };
  }, [filteredTransactions, payouts]);

  // 2. Compromissos Próximos 30 dias + Atrasados (Contratos & Boletos)
  const commitments = useMemo(() => {
    const boletoMap = new Map<string, ContractBoleto>();
    boletos.forEach((b) => boletoMap.set(`${b.contractId}_${b.originalDueDate}`, b));

    const maxHorizon = addDays(today, 30);
    type UpcomingBill = {
      id: string;
      name: string;
      dueDate: Date;
      daysRemaining: number;
      amount: number;
      hasBoleto: boolean;
    };

    const bills: UpcomingBill[] = [];

    contracts
      .filter((c) => c.status === 'active' && c.paymentDueDate)
      .forEach((contract) => {
        const cycleDates = generateContractCycleDates(contract, maxHorizon);
        cycleDates.forEach((origDue) => {
          if (isRecurringCyclePaid(contract, origDue, allExpenses)) return;
          const key = getRecurringKey(contract.id, origDue);
          const boleto = boletoMap.get(key);
          const effDue = boleto?.dueDate
            ? startOfDay(parseFirestoreDate(boleto.dueDate))
            : startOfDay(origDue);
          const daysRemaining = differenceInDays(effDue, today);
          if (daysRemaining > 30) return;

          const effAmount =
            boleto?.amount !== undefined && boleto?.amount !== null
              ? Number(boleto.amount) || 0
              : Number(contract.amount) || 0;

          bills.push({
            id: key,
            name: contract.name,
            dueDate: effDue,
            daysRemaining,
            amount: effAmount,
            hasBoleto: Boolean(boleto),
          });
        });
      });

    bills.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());

    const overdue = bills.filter((b) => b.daysRemaining < 0);
    const dueToday = bills.filter((b) => b.daysRemaining === 0);
    const next7 = bills.filter((b) => b.daysRemaining >= 0 && b.daysRemaining <= 7);
    const next8to15 = bills.filter((b) => b.daysRemaining >= 8 && b.daysRemaining <= 15);
    const next16to30 = bills.filter((b) => b.daysRemaining >= 16 && b.daysRemaining <= 30);

    const sum = (arr: UpcomingBill[]) => arr.reduce((acc, b) => acc + b.amount, 0);

    return {
      bills,
      overdueCount: overdue.length,
      dueTodayCount: dueToday.length,
      overdueTotal: sum(overdue),
      next7Total: sum(next7),
      next8to15Total: sum(next8to15),
      next16to30Total: sum(next16to30),
      totalBills30Days: sum(bills),
      next7Count: next7.length,
      next8to15Count: next8to15.length,
      next16to30Count: next16to30.length,
    };
  }, [contracts, boletos, allExpenses, today]);

  // 3. Radar Operacional Rápido (Estoque crítico & Atividades atrasadas)
  const radar = useMemo(() => {
    const criticalStockCount = stockItems.filter((item) => {
      const lowStock = item.quantity <= item.minQuantity;
      const exp = item.expiryDate ? startOfDay(parseFirestoreDate(item.expiryDate)) : null;
      const expiringSoon = exp && exp.getTime() > 0 && differenceInDays(exp, today) <= 60;
      return lowStock || expiringSoon;
    }).length;

    const overdueActivitiesCount = activities.filter((act) => {
      if (act.status === 'completed') return false;
      if (act.priority === 'urgent') return true;
      if (!act.deadline) return false;
      const d = startOfDay(parseFirestoreDate(act.deadline));
      return d.getTime() > 0 && differenceInDays(d, today) < 0;
    }).length;

    return { criticalStockCount, overdueActivitiesCount };
  }, [stockItems, activities, today]);

  // 4. Dados do Gráfico Custos Fixos vs Variáveis
  const costTypeData = useMemo(() => {
    const items = [
      { name: 'Custos Fixos', value: financialHealth.fixedExpense, color: '#673AB7' },
      { name: 'Custos Variáveis', value: financialHealth.variableExpense, color: '#009688' },
    ];
    if (financialHealth.unclassifiedExpense > 0) {
      items.push({
        name: 'Não classificado',
        value: financialHealth.unclassifiedExpense,
        color: '#94A3B8',
      });
    }
    return items.filter((i) => i.value > 0);
  }, [financialHealth]);

  // 5. Dados do Gráfico Receitas por Forma de Pagamento
  const paymentMethodData = useMemo(() => {
    const map = new Map<string, number>();
    filteredTransactions
      .filter((t) => t.type === 'income')
      .forEach((t: any) => {
        const raw = (t.paymentMethod || '').trim().toLowerCase();
        const label = PAYMENT_METHOD_LABELS[raw] || (raw ? raw.toUpperCase() : 'Não informado');
        map.set(label, (map.get(label) || 0) + (Number(t.amount) || 0));
      });

    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [filteredTransactions]);

  const totalCommitmentsWithPayouts =
    commitments.totalBills30Days + financialHealth.pendingPayoutsTotal;

  const cashflowBuckets = [
    {
      label: 'Em atraso',
      count: commitments.overdueCount,
      amount: commitments.overdueTotal,
      tone: 'text-rose-600 dark:text-rose-400',
      barColor: 'bg-rose-500',
    },
    {
      label: 'Próximos 7 dias',
      count: commitments.next7Count,
      amount: commitments.next7Total,
      tone: 'text-amber-600 dark:text-amber-400',
      barColor: 'bg-amber-500',
    },
    {
      label: '8 a 15 dias',
      count: commitments.next8to15Count,
      amount: commitments.next8to15Total,
      tone: 'text-blue-600 dark:text-blue-400',
      barColor: 'bg-blue-500',
    },
    {
      label: '16 a 30 dias',
      count: commitments.next16to30Count,
      amount: commitments.next16to30Total,
      tone: 'text-slate-600 dark:text-slate-300',
      barColor: 'bg-slate-400',
    },
    {
      label: 'Repasses pendentes (Profissionais)',
      count: financialHealth.pendingPayoutsCount,
      amount: financialHealth.pendingPayoutsTotal,
      tone: 'text-purple-600 dark:text-purple-400',
      barColor: 'bg-purple-500',
    },
  ];

  const maxBucket = Math.max(1, ...cashflowBuckets.map((b) => b.amount));

  return (
    <div className="space-y-6">
      {/* Radar de Pendências da Gestão (clicável) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Link
          href="/transactions"
          className="group flex items-center justify-between rounded-lg border bg-card p-3.5 hover:border-primary/50 transition-colors"
        >
          <div className="flex items-center gap-3">
            <div
              className={`p-2 rounded-md ${
                commitments.overdueCount + commitments.dueTodayCount > 0
                  ? 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                  : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
              }`}
            >
              <CalendarClock className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Boletos vencidos / hoje</p>
              <p className="text-lg font-bold leading-tight">
                {commitments.overdueCount + commitments.dueTodayCount}
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
        </Link>

        <Link
          href="/payouts"
          className="group flex items-center justify-between rounded-lg border bg-card p-3.5 hover:border-primary/50 transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-md bg-purple-100 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400">
              <HandCoins className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Repasses a pagar</p>
              <p className="text-lg font-bold font-mono leading-tight">
                {formatCurrencyBRL(financialHealth.pendingPayoutsTotal)}
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
        </Link>

        <Link
          href="/supplies/stock"
          className="group flex items-center justify-between rounded-lg border bg-card p-3.5 hover:border-primary/50 transition-colors"
        >
          <div className="flex items-center gap-3">
            <div
              className={`p-2 rounded-md ${
                radar.criticalStockCount > 0
                  ? 'bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                  : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
              }`}
            >
              <Package className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Estoque crítico / vencendo</p>
              <p className="text-lg font-bold leading-tight">{radar.criticalStockCount}</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
        </Link>

        <Link
          href="/activities"
          className="group flex items-center justify-between rounded-lg border bg-card p-3.5 hover:border-primary/50 transition-colors"
        >
          <div className="flex items-center gap-3">
            <div
              className={`p-2 rounded-md ${
                radar.overdueActivitiesCount > 0
                  ? 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                  : 'bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
              }`}
            >
              <ClipboardList className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Atividades urgentes / atrasadas</p>
              <p className="text-lg font-bold leading-tight">{radar.overdueActivitiesCount}</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
        </Link>
      </div>

      {/* KPIs de Saúde Financeira Real */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              Margem Líquida (Realizada)
            </CardTitle>
            <Percent className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold font-mono ${
                financialHealth.netMarginPct >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {financialHealth.netMarginPct.toFixed(1)}%
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Resultado: {formatCurrencyBRL(financialHealth.netResult)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              Lucro Projetado (após Repasses)
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold font-mono ${
                financialHealth.netResultAfterPendingPayouts >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatCurrencyBRL(financialHealth.netResultAfterPendingPayouts)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Margem após repasses pendentes: {financialHealth.projectedMarginPct.toFixed(1)}%
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              Cobertura do Custo Fixo
            </CardTitle>
            {financialHealth.missingForBreakEven === 0 ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-500" />
            )}
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-bold font-mono">
                {financialHealth.fixedCoveragePct.toFixed(0)}%
              </span>
              <span className="text-xs text-muted-foreground">
                Fixo: {formatCurrencyBRL(financialHealth.fixedExpense)}
              </span>
            </div>
            <Progress value={financialHealth.fixedCoveragePct} className="h-2" />
            <p className="text-[11px] text-muted-foreground">
              {financialHealth.missingForBreakEven === 0
                ? 'Ponto de equilíbrio fixo atingido!'
                : `Faltam ${formatCurrencyBRL(financialHealth.missingForBreakEven)} para cobrir fixos`}
            </p>
          </CardContent>
        </Card>

        <Card className="border-amber-200/80 dark:border-amber-900/60">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              Compromissos (30 dias + Repasses)
            </CardTitle>
            <ShieldAlert className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono text-amber-600 dark:text-amber-400">
              {formatCurrencyBRL(totalCommitmentsWithPayouts)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {commitments.bills.length} conta(s)/boleto(s) + {financialHealth.pendingPayoutsCount}{' '}
              repasse(s)
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Previsão de Caixa 7 / 15 / 30 dias + Próximos Vencimentos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between">
            <div>
              <CardTitle className="font-headline text-lg">Previsão de Saídas (30 Dias)</CardTitle>
              <CardDescription>
                Distribuição de boletos/contratos em aberto e repasses pendentes por horizonte.
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/transactions">Ver contas</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {cashflowBuckets.map((bucket) => {
              const pct = Math.round((bucket.amount / maxBucket) * 100);
              return (
                <div key={bucket.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{bucket.label}</span>
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                        {bucket.count}
                      </Badge>
                    </div>
                    <span className={`font-mono font-bold ${bucket.tone}`}>
                      {formatCurrencyBRL(bucket.amount)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${bucket.barColor}`}
                      style={{ width: `${bucket.amount > 0 ? Math.max(4, pct) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-start justify-between">
            <div>
              <CardTitle className="font-headline text-lg">Próximas Contas / Boletos</CardTitle>
              <CardDescription>
                Itens mais urgentes a vencer nos próximos 30 dias (inclui boletos vinculados).
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/transactions">Pagar / Anexar</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {commitments.bills.length === 0 ? (
              <div className="flex h-52 items-center justify-center text-sm text-muted-foreground">
                Nenhuma conta ou boleto em aberto para os próximos 30 dias.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                {commitments.bills.slice(0, 8).map((bill) => (
                  <div
                    key={bill.id}
                    className="flex items-center justify-between gap-2 rounded-md border p-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium truncate">{bill.name}</span>
                        {bill.hasBoleto && (
                          <Badge
                            variant="outline"
                            className="text-[10px] border-blue-300 text-blue-700 dark:border-blue-800 dark:text-blue-300"
                          >
                            Boleto
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Vence em {format(bill.dueDate, 'dd/MM/yyyy', { locale: ptBR })}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono font-bold text-sm">
                        {bill.amount > 0 ? formatCurrencyBRL(bill.amount) : 'Variável'}
                      </p>
                      <Badge
                        variant={bill.daysRemaining < 0 ? 'destructive' : 'secondary'}
                        className="text-[10px]"
                      >
                        {bill.daysRemaining < 0
                          ? `Vencido há ${Math.abs(bill.daysRemaining)}d`
                          : bill.daysRemaining === 0
                            ? 'Vence hoje'
                            : `em ${bill.daysRemaining}d`}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Gráficos: Custos Fixos vs Variáveis + Receitas por Forma de Pagamento */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="font-headline text-lg">Custos Fixos vs. Variáveis</CardTitle>
            <CardDescription>
              Proporção das despesas pagas no período selecionado.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {costTypeData.length === 0 ? (
              <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
                Nenhuma despesa registrada no período.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={270}>
                <PieChart>
                  <Pie
                    data={costTypeData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={95}
                    paddingAngle={3}
                  >
                    {costTypeData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: any) => formatCurrencyBRL(Number(val) || 0)}
                  />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-headline text-lg flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-primary" />
              Receitas por Forma de Pagamento
            </CardTitle>
            <CardDescription>
              Distribuição das entradas recebidas por meio de pagamento.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {paymentMethodData.length === 0 ? (
              <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
                Nenhuma receita registrada no período.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={270}>
                <BarChart data={paymentMethodData} layout="vertical" margin={{ left: 20, right: 20 }}>
                  <XAxis
                    type="number"
                    tickFormatter={(v) => `R$${Math.round(v)}`}
                    fontSize={11}
                    stroke="hsl(var(--muted-foreground))"
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={110}
                    fontSize={11}
                    stroke="hsl(var(--muted-foreground))"
                  />
                  <Tooltip formatter={(val: any) => formatCurrencyBRL(Number(val) || 0)} />
                  <Bar dataKey="value" name="Recebido" radius={[0, 4, 4, 0]}>
                    {paymentMethodData.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
