'use client';

import { useMemo, useState } from 'react';
import type { ExpenseTransaction, Transaction } from '@/lib/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Paperclip,
  ReceiptText,
  Search,
  X,
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import Papa from 'papaparse';
import Link from 'next/link';
import { useToast } from '@/hooks/use-toast';
import { formatCurrencyBRL, parseFirestoreDate } from '@/lib/recurring-utils';

interface GeneralStatementProps {
  transactions: Transaction[];
}

type TypeFilter = 'all' | 'income' | 'expense';
type CostTypeFilter = 'all' | 'fixed' | 'variable';
type SortOption = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';

function getCategoryLabel(t: Transaction): string {
  if (t.type === 'expense') {
    const exp = t as ExpenseTransaction;
    if (exp.fullCategoryPath?.category) {
      return exp.fullCategoryPath.category;
    }
  }
  return t.category || 'Sem categoria';
}

function getGroupLabel(t: Transaction): string | null {
  if (t.type === 'expense') {
    const exp = t as ExpenseTransaction;
    return exp.fullCategoryPath?.group || null;
  }
  return null;
}

export function GeneralStatement({ transactions }: GeneralStatementProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [costTypeFilter, setCostTypeFilter] = useState<CostTypeFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('date_desc');
  const [pageSize, setPageSize] = useState<number>(15);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const { toast } = useToast();

  const availableMonths = useMemo(() => {
    const map = new Map<string, string>();
    transactions.forEach((t) => {
      const d = parseFirestoreDate(t.date);
      if (d.getTime() <= 0) return;
      const key = format(d, 'yyyy-MM');
      if (!map.has(key)) {
        map.set(key, format(d, 'MMM/yyyy', { locale: ptBR }));
      }
    });
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [transactions]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach((t) => {
      const cat = getCategoryLabel(t);
      if (cat) set.add(cat);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [transactions]);

  // Totais rápidos por tipo considerando mês/busca/categoria (para os botões de filtro rápido)
  const baseWithoutType = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return transactions.filter((t) => {
      if (term) {
        const desc = (t.description || '').toLowerCase();
        const cat = getCategoryLabel(t).toLowerCase();
        const group = (getGroupLabel(t) || '').toLowerCase();
        const notes = (t.notes || '').toLowerCase();
        const createdBy = (t.createdByName || '').toLowerCase();
        if (
          !desc.includes(term) &&
          !cat.includes(term) &&
          !group.includes(term) &&
          !notes.includes(term) &&
          !createdBy.includes(term)
        ) {
          return false;
        }
      }
      if (monthFilter !== 'all') {
        const d = parseFirestoreDate(t.date);
        if (format(d, 'yyyy-MM') !== monthFilter) return false;
      }
      if (categoryFilter !== 'all' && getCategoryLabel(t) !== categoryFilter) {
        return false;
      }
      if (costTypeFilter !== 'all') {
        if (t.type !== 'expense') return false;
        if ((t as ExpenseTransaction).costType !== costTypeFilter) return false;
      }
      return true;
    });
  }, [transactions, searchTerm, monthFilter, categoryFilter, costTypeFilter]);

  const quickCounts = useMemo(() => {
    let incomeCount = 0;
    let expenseCount = 0;
    baseWithoutType.forEach((t) => {
      if (t.type === 'income') incomeCount++;
      else expenseCount++;
    });
    return {
      all: baseWithoutType.length,
      income: incomeCount,
      expense: expenseCount,
    };
  }, [baseWithoutType]);

  const filteredTransactions = useMemo(() => {
    const list =
      typeFilter === 'all'
        ? baseWithoutType
        : baseWithoutType.filter((t) => t.type === typeFilter);

    return [...list].sort((a, b) => {
      const dateA = parseFirestoreDate(a.date).getTime();
      const dateB = parseFirestoreDate(b.date).getTime();
      const amountA = Number(a.amount) || 0;
      const amountB = Number(b.amount) || 0;

      switch (sortBy) {
        case 'date_asc':
          return dateA - dateB;
        case 'amount_desc':
          return amountB - amountA;
        case 'amount_asc':
          return amountA - amountB;
        case 'date_desc':
        default:
          return dateB - dateA;
      }
    });
  }, [baseWithoutType, typeFilter, sortBy]);

  const totals = useMemo(() => {
    let totalReceived = 0;
    let totalPaid = 0;

    filteredTransactions.forEach((t) => {
      const amt = Number(t.amount) || 0;
      if (t.type === 'income') totalReceived += amt;
      else totalPaid += amt;
    });

    return {
      totalReceived,
      totalPaid,
      balance: totalReceived - totalPaid,
    };
  }, [filteredTransactions]);

  const totalPages = Math.max(1, Math.ceil(filteredTransactions.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedTransactions = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredTransactions.slice(start, start + pageSize);
  }, [filteredTransactions, safePage, pageSize]);

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    typeFilter !== 'all' ||
    monthFilter !== 'all' ||
    categoryFilter !== 'all' ||
    costTypeFilter !== 'all';

  const handleClearFilters = () => {
    setSearchTerm('');
    setTypeFilter('all');
    setMonthFilter('all');
    setCategoryFilter('all');
    setCostTypeFilter('all');
    setCurrentPage(1);
  };

  const handleExportCsv = () => {
    if (filteredTransactions.length === 0) {
      toast({
        title: 'Nada para exportar',
        description: 'Não há transações no filtro selecionado.',
      });
      return;
    }

    const rows = filteredTransactions.map((t) => {
      const isIncome = t.type === 'income';
      return {
        Data: format(parseFirestoreDate(t.date), 'dd/MM/yyyy'),
        Situação: isIncome ? 'Recebido (Entrada)' : 'Pago (Saída)',
        Descrição: t.description,
        Grupo: getGroupLabel(t) || '-',
        Categoria: getCategoryLabel(t),
        'Tipo de Custo': isIncome
          ? '-'
          : (t as ExpenseTransaction).costType === 'fixed'
            ? 'Fixo'
            : 'Variável',
        'Valor (R$)': (isIncome ? Number(t.amount) : -Number(t.amount)).toFixed(2),
        Responsável: t.createdByName || '-',
        Observação: t.notes || '',
      };
    });

    const csv = Papa.unparse(rows, { delimiter: ';' });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `extrato_geral_${format(new Date(), 'yyyy-MM-dd')}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <Card>
      <CardHeader className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4">
        <div>
          <CardTitle className="font-headline text-xl flex items-center gap-2">
            <ReceiptText className="h-5 w-5 text-primary" />
            Extrato Geral de Transações
          </CardTitle>
          <CardDescription>
            Consulte tudo o que já foi recebido (receitas) e o que já foi pago (despesas), com
            filtros rápidos por tipo, período e categoria.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportCsv} className="gap-1.5">
            <Download className="h-4 w-4" />
            Exportar CSV
          </Button>
          <Button variant="secondary" size="sm" asChild>
            <Link href="/transactions">Gerenciar em Transações</Link>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Botões rápidos: Tudo / Recebidos / Pagos + Totais do Filtro */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={typeFilter === 'all' ? 'default' : 'outline'}
              onClick={() => {
                setTypeFilter('all');
                setCurrentPage(1);
              }}
              className="gap-1.5"
            >
              Tudo
              <Badge variant="secondary" className="ml-0.5 text-[11px] px-1.5 py-0">
                {quickCounts.all}
              </Badge>
            </Button>

            <Button
              type="button"
              size="sm"
              variant={typeFilter === 'income' ? 'default' : 'outline'}
              onClick={() => {
                setTypeFilter('income');
                setCostTypeFilter('all');
                setCurrentPage(1);
              }}
              className={
                typeFilter === 'income'
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5'
                  : 'text-emerald-700 border-emerald-200 hover:bg-emerald-50 dark:text-emerald-400 dark:border-emerald-900 dark:hover:bg-emerald-950/40 gap-1.5'
              }
            >
              <ArrowDownLeft className="h-3.5 w-3.5" />
              Recebidos (Receitas)
              <Badge
                variant="secondary"
                className="ml-0.5 text-[11px] px-1.5 py-0 bg-background/80 text-foreground"
              >
                {quickCounts.income}
              </Badge>
            </Button>

            <Button
              type="button"
              size="sm"
              variant={typeFilter === 'expense' ? 'default' : 'outline'}
              onClick={() => {
                setTypeFilter('expense');
                setCurrentPage(1);
              }}
              className={
                typeFilter === 'expense'
                  ? 'bg-rose-600 hover:bg-rose-700 text-white gap-1.5'
                  : 'text-rose-700 border-rose-200 hover:bg-rose-50 dark:text-rose-400 dark:border-rose-900 dark:hover:bg-rose-950/40 gap-1.5'
              }
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              Pagos (Despesas)
              <Badge
                variant="secondary"
                className="ml-0.5 text-[11px] px-1.5 py-0 bg-background/80 text-foreground"
              >
                {quickCounts.expense}
              </Badge>
            </Button>
          </div>

          {/* Resumo dinâmico do filtro atual */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="rounded-md border border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30 px-2.5 py-1.5">
              <span className="text-muted-foreground mr-1">Recebido:</span>
              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                {formatCurrencyBRL(totals.totalReceived)}
              </span>
            </div>
            <div className="rounded-md border border-rose-200 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/30 px-2.5 py-1.5">
              <span className="text-muted-foreground mr-1">Pago:</span>
              <span className="font-mono font-bold text-rose-700 dark:text-rose-400">
                {formatCurrencyBRL(totals.totalPaid)}
              </span>
            </div>
            <div className="rounded-md border bg-muted/40 px-2.5 py-1.5">
              <span className="text-muted-foreground mr-1">Saldo:</span>
              <span
                className={`font-mono font-bold ${
                  totals.balance >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {totals.balance >= 0 ? '+' : ''}
                {formatCurrencyBRL(totals.balance)}
              </span>
            </div>
          </div>
        </div>

        {/* Barra de Filtros */}
        <div className="flex flex-col md:flex-row flex-wrap items-stretch md:items-center gap-2 rounded-lg border bg-muted/30 p-3">
          <div className="relative flex-1 min-w-[210px]">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por descrição, categoria, observação ou responsável..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="pl-8 h-9 bg-background"
            />
          </div>

          <Select
            value={monthFilter}
            onValueChange={(v) => {
              setMonthFilter(v);
              setCurrentPage(1);
            }}
          >
            <SelectTrigger className="w-full md:w-[150px] h-9 bg-background">
              <SelectValue placeholder="Mês" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os meses</SelectItem>
              {availableMonths.map(([key, label]) => (
                <SelectItem key={key} value={key} className="uppercase">
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={categoryFilter}
            onValueChange={(v) => {
              setCategoryFilter(v);
              setCurrentPage(1);
            }}
          >
            <SelectTrigger className="w-full md:w-[180px] h-9 bg-background">
              <SelectValue placeholder="Categoria" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas categorias</SelectItem>
              {availableCategories.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {typeFilter !== 'income' && (
            <Select
              value={costTypeFilter}
              onValueChange={(v: CostTypeFilter) => {
                setCostTypeFilter(v);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="w-full md:w-[140px] h-9 bg-background">
                <SelectValue placeholder="Custo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Fixo / Variável</SelectItem>
                <SelectItem value="fixed">Custo Fixo</SelectItem>
                <SelectItem value="variable">Custo Variável</SelectItem>
              </SelectContent>
            </Select>
          )}

          <Select value={sortBy} onValueChange={(v: SortOption) => setSortBy(v)}>
            <SelectTrigger className="w-full md:w-[165px] h-9 bg-background">
              <SelectValue placeholder="Ordenar" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="date_desc">Mais recentes</SelectItem>
              <SelectItem value="date_asc">Mais antigos</SelectItem>
              <SelectItem value="amount_desc">Maior valor</SelectItem>
              <SelectItem value="amount_asc">Menor valor</SelectItem>
            </SelectContent>
          </Select>

          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={handleClearFilters} className="h-9 px-2.5">
              <X className="mr-1 h-4 w-4" />
              Limpar
            </Button>
          )}
        </div>

        {/* Tabela do Extrato */}
        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[100px]">Data</TableHead>
                <TableHead className="w-[125px]">Situação</TableHead>
                <TableHead>Descrição</TableHead>
                <TableHead>Categoria</TableHead>
                <TableHead className="hidden md:table-cell">Responsável</TableHead>
                <TableHead className="text-right">Valor</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedTransactions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-28 text-center text-muted-foreground">
                    Nenhuma transação encontrada com os filtros selecionados.
                  </TableCell>
                </TableRow>
              ) : (
                paginatedTransactions.map((t) => {
                  const isIncome = t.type === 'income';
                  const exp = !isIncome ? (t as ExpenseTransaction) : null;
                  const categoryLabel = getCategoryLabel(t);
                  const groupLabel = getGroupLabel(t);

                  return (
                    <TableRow key={`${t.type}_${t.id}`}>
                      <TableCell className="font-mono text-xs whitespace-nowrap">
                        {format(parseFirestoreDate(t.date), 'dd/MM/yyyy')}
                      </TableCell>

                      <TableCell className="whitespace-nowrap">
                        {isIncome ? (
                          <Badge
                            variant="secondary"
                            className="bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-800 gap-1 text-[11px]"
                          >
                            <ArrowDownLeft className="h-3 w-3" />
                            Recebido
                          </Badge>
                        ) : (
                          <Badge
                            variant="secondary"
                            className="bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-900/40 dark:text-rose-300 dark:border-rose-800 gap-1 text-[11px]"
                          >
                            <ArrowUpRight className="h-3 w-3" />
                            Pago
                          </Badge>
                        )}
                      </TableCell>

                      <TableCell>
                        <div className="flex flex-col gap-0.5 max-w-[340px]">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-sm truncate" title={t.description}>
                              {t.description}
                            </span>
                            {exp?.boletoUrl && (
                              <a
                                href={exp.boletoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Abrir boleto vinculado"
                                className="text-blue-600 hover:text-blue-700 dark:text-blue-400 shrink-0"
                              >
                                <FileText className="h-3.5 w-3.5" />
                              </a>
                            )}
                            {t.receiptUrl && (
                              <a
                                href={t.receiptUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Abrir comprovante"
                                className="text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 shrink-0"
                              >
                                <Paperclip className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                          {t.notes && (
                            <span
                              className="text-[11px] text-muted-foreground truncate"
                              title={t.notes}
                            >
                              {t.notes}
                            </span>
                          )}
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge variant="outline" className="text-[11px]">
                            {categoryLabel}
                          </Badge>
                          {groupLabel && (
                            <span className="text-[10px] text-muted-foreground hidden sm:inline">
                              ({groupLabel})
                            </span>
                          )}
                          {exp?.costType && (
                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                              {exp.costType === 'fixed' ? 'Fixo' : 'Variável'}
                            </Badge>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="hidden md:table-cell text-xs text-muted-foreground">
                        {t.createdByName || '-'}
                      </TableCell>

                      <TableCell
                        className={`text-right font-mono font-semibold text-sm whitespace-nowrap ${
                          isIncome
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {isIncome ? '+' : '-'} {formatCurrencyBRL(Number(t.amount) || 0)}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Paginação */}
        {filteredTransactions.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <span>
                Mostrando{' '}
                <strong className="text-foreground">
                  {(safePage - 1) * pageSize + 1}–
                  {Math.min(safePage * pageSize, filteredTransactions.length)}
                </strong>{' '}
                de <strong className="text-foreground">{filteredTransactions.length}</strong>{' '}
                lançamento(s)
              </span>
              <Select
                value={String(pageSize)}
                onValueChange={(v) => {
                  setPageSize(Number(v));
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-7 w-[95px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="15">15 / pág.</SelectItem>
                  <SelectItem value="30">30 / pág.</SelectItem>
                  <SelectItem value="50">50 / pág.</SelectItem>
                  <SelectItem value="100">100 / pág.</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Anterior
                </Button>
                <span className="px-2">
                  Página <strong className="text-foreground">{safePage}</strong> de {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                >
                  Próxima
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
