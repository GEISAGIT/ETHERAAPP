'use client';
import type { Contract, ExpenseTransaction, UserProfile } from '@/lib/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { addMonths, addYears, format, isAfter, startOfDay, isBefore, differenceInDays, startOfMonth, endOfMonth, isWithinInterval } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { PayRecurringTransactionDialog } from './pay-recurring-transaction-dialog';
import { AlertCircleIcon, CheckCircle2, MoreHorizontal, Search, Trash2, X, XCircle } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';

export function parseFirestoreDate(val: any): Date {
    if (!val) return new Date(0);
    if (val instanceof Date) return val;
    if (typeof val.toDate === 'function') return val.toDate();
    if (typeof val === 'object' && typeof val.seconds === 'number') {
        return new Date(val.seconds * 1000);
    }
    const d = new Date(val);
    return isNaN(d.getTime()) ? new Date(0) : d;
}

export function getRecurringKey(contractId: string, dueDate: Date): string {
    return `${contractId}_${format(dueDate, 'yyyy-MM-dd')}`;
}

export function getRecurringDocId(contractId: string, dueDate: Date): string {
    return `rec_${contractId}_${format(dueDate, 'yyyy-MM-dd')}`;
}

export function isRecurringCyclePaid(
    contract: Contract,
    dueDate: Date,
    expenses: ExpenseTransaction[],
    optimisticPaidKeys?: Set<string>
): boolean {
    const dueDateIso = format(dueDate, 'yyyy-MM-dd');
    const dueDateBr = format(dueDate, 'dd/MM/yyyy');
    const key = getRecurringKey(contract.id, dueDate);
    const deterministicId = getRecurringDocId(contract.id, dueDate);

    if (optimisticPaidKeys?.has(key)) {
        return true;
    }

    const cycleStart = startOfMonth(dueDate);
    const cycleEnd = endOfMonth(dueDate);

    return expenses.some(expense => {
        // 1. Match exato por ID determinístico ou metadados estruturados
        if (expense.id === deterministicId) return true;
        if (expense.recurringKey && expense.recurringKey === key) return true;
        if (expense.contractId && expense.contractId === contract.id && expense.recurringDueDate === dueDateIso) {
            return true;
        }

        // 2. Match exato para pagamentos recorrentes legados salvos com "Vencimento original: dd/MM/yyyy"
        if (expense.description === contract.name && expense.notes?.includes(`Vencimento original: ${dueDateBr}`)) {
            return true;
        }

        // 3. Fallback para lançamentos manuais antigos (sem "Vencimento original:") dentro do mês do vencimento
        if (
            expense.description === contract.name &&
            !expense.recurringDueDate &&
            !expense.notes?.includes('Vencimento original:')
        ) {
            const expDate = parseFirestoreDate(expense.date);
            return isWithinInterval(expDate, { start: cycleStart, end: cycleEnd });
        }

        return false;
    });
}

const formatCurrency = (value?: number) => {
    if (value === undefined) return 'Variável';
    return new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
    }).format(value);
};

const frequencyFunctionMap = {
    monthly: (date: Date, count: number) => addMonths(date, count),
    bimonthly: (date: Date, count: number) => addMonths(date, count * 2),
    quarterly: (date: Date, count: number) => addMonths(date, count * 3),
    semiannually: (date: Date, count: number) => addMonths(date, count * 6),
    annually: (date: Date, count: number) => addYears(date, count),
};

type PaymentStatus = {
    status: 'Vencido' | 'Vence hoje' | 'Vence em breve' | 'Em dia';
    daysRemaining: number;
    dueDate: Date;
    isDue: boolean;
};

const getDueDateForMonth = (year: number, month: number, dueDay: number): Date => {
    const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
    return new Date(year, month, Math.min(dueDay, lastDayOfMonth));
};

export function RecurringTransactions({ contracts, expenses, userProfile, onDeleteContract }: { 
  contracts: Contract[], 
  expenses: ExpenseTransaction[],
  userProfile: UserProfile | null | undefined,
  onDeleteContract: (contract: Contract) => void,
}) {
    const [isPayDialogOpen, setIsPayDialogOpen] = useState(false);
    const [selectedPayment, setSelectedPayment] = useState<{contract: Contract, dueDate: Date} | null>(null);
    const [upcomingPayments, setUpcomingPayments] = useState<(Contract & { paymentStatus: PaymentStatus })[]>([]);
    const [optimisticPaidKeys, setOptimisticPaidKeys] = useState<Set<string>>(() => new Set());
    const [searchTerm, setSearchTerm] = useState('');
    const [filterMonth, setFilterMonth] = useState<string>('all');
    const [filterStatus, setFilterStatus] = useState<string>('all');
    const [filterContract, setFilterContract] = useState<string>('all');
    const [isClient, setIsClient] = useState(false);
    const { toast } = useToast();
    const isAdmin = userProfile?.role === 'admin';

    useEffect(() => {
        setIsClient(true);
    }, []);

    useEffect(() => {
        if (!isClient) return;
        
        const pendencies: (Contract & { paymentStatus: PaymentStatus })[] = [];
        const today = startOfDay(new Date());
        const currentMonthEnd = endOfMonth(today);

        contracts.forEach(contract => {
            if (contract.status !== 'active' || !contract.paymentDueDate) return;

            const { paymentFrequency, paymentDueDate, createdAt, expirationDate } = contract;
            const frequencyFn = frequencyFunctionMap[paymentFrequency] || frequencyFunctionMap.monthly;
            const createdDay = startOfDay(parseFirestoreDate(createdAt));
            const expDate = expirationDate ? startOfDay(parseFirestoreDate(expirationDate)) : null;

            let currentDueDate = getDueDateForMonth(createdDay.getFullYear(), createdDay.getMonth(), paymentDueDate);
            if (isBefore(currentDueDate, createdDay)) {
                const nextRaw = frequencyFn(currentDueDate, 1);
                currentDueDate = getDueDateForMonth(nextRaw.getFullYear(), nextRaw.getMonth(), paymentDueDate);
            }

            let iterations = 0;
            while (iterations < 120) {
                iterations++;

                if (expDate && isAfter(currentDueDate, expDate)) {
                    break;
                }

                const daysRemaining = differenceInDays(currentDueDate, today);

                // Acumula todos os meses em aberto até o ciclo atual (e até 15 dias à frente),
                // parando antes de gerar meses futuros distantes.
                if (isAfter(currentDueDate, currentMonthEnd) && daysRemaining > 15) {
                    break;
                }

                const isPaid = isRecurringCyclePaid(contract, currentDueDate, expenses, optimisticPaidKeys);

                if (!isPaid) {
                    let status: 'Vencido' | 'Vence hoje' | 'Vence em breve' | 'Em dia' = 'Em dia';

                    if (daysRemaining < 0) {
                        status = 'Vencido';
                    } else if (daysRemaining === 0) {
                        status = 'Vence hoje';
                    } else if (daysRemaining <= 10) {
                        status = 'Vence em breve';
                    }
                    
                    pendencies.push({
                        ...contract,
                        paymentStatus: {
                            status,
                            daysRemaining,
                            dueDate: currentDueDate,
                            isDue: true,
                        }
                    });
                }

                const nextRaw = frequencyFn(currentDueDate, 1);
                currentDueDate = getDueDateForMonth(nextRaw.getFullYear(), nextRaw.getMonth(), paymentDueDate);
            }
        });

        setUpcomingPayments(pendencies.sort((a, b) => a.paymentStatus.dueDate.getTime() - b.paymentStatus.dueDate.getTime()));
    }, [contracts, expenses, optimisticPaidKeys, isClient]);


    const handlePayClick = (contract: Contract, dueDate: Date) => {
        if (isRecurringCyclePaid(contract, dueDate, expenses, optimisticPaidKeys)) {
            toast({
                variant: 'destructive',
                title: 'Vencimento já pago',
                description: `O pagamento de "${contract.name}" referente a ${format(dueDate, 'dd/MM/yyyy')} já foi registrado.`,
            });
            return;
        }
        setSelectedPayment({ contract, dueDate });
        setIsPayDialogOpen(true);
    };

    const handlePaymentSuccess = useCallback((recurringKey: string) => {
        setOptimisticPaidKeys(prev => {
            const next = new Set(prev);
            next.add(recurringKey);
            return next;
        });
    }, []);

    const handleDialogOpenChange = (open: boolean) => {
        setIsPayDialogOpen(open);
        if (!open) {
            setSelectedPayment(null);
        }
    };

    const availableMonths = useMemo(() => {
        const map = new Map<string, string>();
        upcomingPayments.forEach(p => {
            const key = format(p.paymentStatus.dueDate, 'yyyy-MM');
            if (!map.has(key)) {
                map.set(key, format(p.paymentStatus.dueDate, 'MMM/yyyy', { locale: ptBR }));
            }
        });
        return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    }, [upcomingPayments]);

    const availableContracts = useMemo(() => {
        const map = new Map<string, string>();
        upcomingPayments.forEach(p => {
            if (!map.has(p.id)) {
                map.set(p.id, p.name);
            }
        });
        return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
    }, [upcomingPayments]);

    const filteredPayments = useMemo(() => {
        const term = searchTerm.trim().toLowerCase();
        return upcomingPayments.filter(p => {
            if (term) {
                const nameMatch = p.name.toLowerCase().includes(term);
                const catMatch = (p.fullCategoryPath?.description || '').toLowerCase().includes(term);
                const groupMatch = (p.fullCategoryPath?.category || '').toLowerCase().includes(term);
                if (!nameMatch && !catMatch && !groupMatch) return false;
            }
            if (filterContract !== 'all' && p.id !== filterContract) return false;
            if (filterMonth !== 'all' && format(p.paymentStatus.dueDate, 'yyyy-MM') !== filterMonth) return false;
            if (filterStatus !== 'all' && p.paymentStatus.status !== filterStatus) return false;
            return true;
        });
    }, [upcomingPayments, searchTerm, filterContract, filterMonth, filterStatus]);

    const hasActiveFilters = searchTerm.trim() !== '' || filterContract !== 'all' || filterMonth !== 'all' || filterStatus !== 'all';

    const handleClearFilters = () => {
        setSearchTerm('');
        setFilterContract('all');
        setFilterMonth('all');
        setFilterStatus('all');
    };

    const overdueCount = filteredPayments.filter(p => p.paymentStatus.status === 'Vencido').length;
    const upcomingCount = filteredPayments.length - overdueCount;
    const totalPendingAmount = filteredPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    const getStatusComponent = (paymentStatus: PaymentStatus) => {
        switch (paymentStatus.status) {
            case 'Vencido': {
                const overdueDays = Math.abs(paymentStatus.daysRemaining);
                return (
                    <Badge variant="destructive" className="items-center gap-1">
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Vencido há {overdueDays} {overdueDays === 1 ? 'dia' : 'dias'}</span>
                    </Badge>
                );
            }
            case 'Vence hoje':
                 return (
                    <Badge variant="destructive" className="bg-amber-500 hover:bg-amber-600 items-center gap-1">
                        <AlertCircleIcon className="h-3.5 w-3.5" />
                        <span>Vence hoje!</span>
                    </Badge>
                );
            case 'Vence em breve':
                return (
                    <Badge variant="secondary" className="bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/50 dark:text-amber-300 dark:border-amber-700 items-center gap-1">
                        <AlertCircleIcon className="h-3.5 w-3.5" />
                        <span>Vence em {paymentStatus.daysRemaining} {paymentStatus.daysRemaining === 1 ? 'dia' : 'dias'}</span>
                    </Badge>
                );
            default:
                return (
                     <Badge variant="secondary" className="items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
                        <span>Em dia</span>
                    </Badge>
                );
        }
    }


    return (
        <>
            <PayRecurringTransactionDialog 
                open={isPayDialogOpen}
                onOpenChange={handleDialogOpenChange}
                payment={selectedPayment}
                expenses={expenses}
                optimisticPaidKeys={optimisticPaidKeys}
                onPaymentSuccess={handlePaymentSuccess}
            />
            <Card>
                <CardHeader className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div>
                        <CardTitle>Próximos Vencimentos</CardTitle>
                        <CardDescription>
                            Contas recorrentes em aberto acumuladas por mês. Contas já pagas saem automaticamente da lista.
                        </CardDescription>
                    </div>
                    {upcomingPayments.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                            {overdueCount > 0 && (
                                <Badge variant="destructive">
                                    {overdueCount} {overdueCount === 1 ? 'vencida' : 'vencidas'}
                                </Badge>
                            )}
                            {upcomingCount > 0 && (
                                <Badge variant="secondary">
                                    {upcomingCount} {upcomingCount === 1 ? 'a vencer' : 'a vencer'}
                                </Badge>
                            )}
                            {totalPendingAmount > 0 && (
                                <Badge variant="outline" className="font-mono font-semibold">
                                    Em aberto (fixas): {formatCurrency(totalPendingAmount)}
                                </Badge>
                            )}
                        </div>
                    )}
                </CardHeader>
                <CardContent className="space-y-4">
                    {upcomingPayments.length > 0 && (
                        <div className="flex flex-col md:flex-row flex-wrap items-stretch md:items-center gap-2 rounded-lg border bg-muted/30 p-3">
                            <div className="relative flex-1 min-w-[200px]">
                                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input
                                    placeholder="Buscar conta ou categoria..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    className="pl-8 h-9 bg-background"
                                />
                            </div>
                            <Select value={filterContract} onValueChange={setFilterContract}>
                                <SelectTrigger className="w-full md:w-[190px] h-9 bg-background">
                                    <SelectValue placeholder="Contrato" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Todas as contas</SelectItem>
                                    {availableContracts.map(([id, name]) => (
                                        <SelectItem key={id} value={id}>{name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Select value={filterMonth} onValueChange={setFilterMonth}>
                                <SelectTrigger className="w-full md:w-[155px] h-9 bg-background">
                                    <SelectValue placeholder="Mês" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Todos os meses</SelectItem>
                                    {availableMonths.map(([key, label]) => (
                                        <SelectItem key={key} value={key} className="uppercase">
                                            Ref. {label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Select value={filterStatus} onValueChange={setFilterStatus}>
                                <SelectTrigger className="w-full md:w-[165px] h-9 bg-background">
                                    <SelectValue placeholder="Status" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Todos os status</SelectItem>
                                    <SelectItem value="Vencido">Vencido</SelectItem>
                                    <SelectItem value="Vence hoje">Vence hoje</SelectItem>
                                    <SelectItem value="Vence em breve">Vence em breve</SelectItem>
                                    <SelectItem value="Em dia">Em dia</SelectItem>
                                </SelectContent>
                            </Select>
                            {hasActiveFilters && (
                                <Button variant="ghost" size="sm" onClick={handleClearFilters} className="h-9 px-2.5">
                                    <X className="mr-1 h-4 w-4" />
                                    Limpar
                                </Button>
                            )}
                        </div>
                    )}

                    {upcomingPayments.length === 0 ? (
                        <div className="flex h-40 items-center justify-center text-center">
                            <p className="text-muted-foreground">
                                Nenhuma pendência de pagamento encontrada.
                            </p>
                        </div>
                    ) : filteredPayments.length === 0 ? (
                        <div className="flex h-36 flex-col items-center justify-center gap-2 text-center">
                            <p className="text-muted-foreground">
                                Nenhuma conta encontrada com os filtros selecionados.
                            </p>
                            <Button variant="outline" size="sm" onClick={handleClearFilters}>
                                Limpar filtros
                            </Button>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {filteredPayments.map(payment => {
                                const rowKey = `${payment.id}_${format(payment.paymentStatus.dueDate, 'yyyy-MM-dd')}`;
                                const isAlreadyPaid = isRecurringCyclePaid(payment, payment.paymentStatus.dueDate, expenses, optimisticPaidKeys);
                                const refLabel = format(payment.paymentStatus.dueDate, 'MMM/yyyy', { locale: ptBR });
                                return (
                                <div key={rowKey} className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-md border p-4">
                                    <div className="flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="font-semibold">{payment.name}</p>
                                            <Badge variant="outline" className="text-[11px] uppercase">
                                                Ref. {refLabel}
                                            </Badge>
                                        </div>
                                        <p className="text-sm text-muted-foreground">
                                            {payment.fullCategoryPath?.description || 'Sem categoria'}
                                        </p>
                                    </div>
                                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 w-full sm:w-auto">
                                        <div className="flex items-center justify-between sm:justify-start gap-4">
                                            <Badge variant="outline">{formatCurrency(payment.amount)}</Badge>
                                            <p className="text-sm font-medium">
                                                Vence em: {payment.paymentStatus ? format(payment.paymentStatus.dueDate, 'dd/MM/yyyy', { locale: ptBR }) : 'N/A'}
                                            </p>
                                        </div>
                                    <div className="flex items-center justify-between sm:justify-start gap-2">
                                        {getStatusComponent(payment.paymentStatus)}
                                        <Button
                                            size="sm"
                                            disabled={isAlreadyPaid}
                                            onClick={() => handlePayClick(payment, payment.paymentStatus.dueDate)}
                                        >
                                            {isAlreadyPaid ? 'Pago' : 'Pagar'}
                                        </Button>
                                        {isAdmin && (
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <Button variant="ghost" size="icon" className="h-8 w-8">
                                                        <span className="sr-only">Abrir menu</span>
                                                        <MoreHorizontal className="h-4 w-4" />
                                                    </Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end">
                                                    <DropdownMenuItem
                                                        onClick={() => onDeleteContract(payment)}
                                                        className="text-red-500 focus:text-red-500"
                                                    >
                                                        <Trash2 className="mr-2 h-4 w-4" />
                                                        Excluir Contrato
                                                    </DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        )}
                                    </div>
                                    </div>
                                </div>
                                );
                            })}
                        </div>
                    )}
                </CardContent>
            </Card>
        </>
    );
}
