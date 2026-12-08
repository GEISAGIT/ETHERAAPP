import type { Contract, ExpenseTransaction } from '@/lib/types';
import {
  addMonths,
  addYears,
  endOfMonth,
  format,
  isAfter,
  isBefore,
  isWithinInterval,
  startOfDay,
  startOfMonth,
} from 'date-fns';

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

/**
 * Converte 'yyyy-MM-dd' para Date local ao meio-dia, evitando deslocamento de fuso horário (UTC-3).
 */
export function parseIsoDateLocal(isoDate: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) {
    return parseFirestoreDate(isoDate);
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  return new Date(year, month, day, 12, 0, 0);
}

export function getRecurringKey(contractId: string, originalDueDate: Date): string {
  return `${contractId}_${format(originalDueDate, 'yyyy-MM-dd')}`;
}

export function getRecurringDocId(contractId: string, originalDueDate: Date): string {
  return `rec_${contractId}_${format(originalDueDate, 'yyyy-MM-dd')}`;
}

export function getDueDateForMonth(year: number, month: number, dueDay: number): Date {
  const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(dueDay, lastDayOfMonth), 12, 0, 0);
}

export const frequencyFunctionMap = {
  monthly: (date: Date, count: number) => addMonths(date, count),
  bimonthly: (date: Date, count: number) => addMonths(date, count * 2),
  quarterly: (date: Date, count: number) => addMonths(date, count * 3),
  semiannually: (date: Date, count: number) => addMonths(date, count * 6),
  annually: (date: Date, count: number) => addYears(date, count),
};

export function isRecurringCyclePaid(
  contract: Pick<Contract, 'id' | 'name'>,
  originalDueDate: Date,
  expenses: ExpenseTransaction[],
  optimisticPaidKeys?: Set<string>
): boolean {
  const dueDateIso = format(originalDueDate, 'yyyy-MM-dd');
  const dueDateBr = format(originalDueDate, 'dd/MM/yyyy');
  const key = getRecurringKey(contract.id, originalDueDate);
  const deterministicId = getRecurringDocId(contract.id, originalDueDate);

  if (optimisticPaidKeys?.has(key)) {
    return true;
  }

  const cycleStart = startOfMonth(originalDueDate);
  const cycleEnd = endOfMonth(originalDueDate);

  return expenses.some((expense) => {
    // 1. Match exato por ID determinístico ou metadados estruturados
    if (expense.id === deterministicId) return true;
    if (expense.recurringKey && expense.recurringKey === key) return true;
    if (
      expense.contractId &&
      expense.contractId === contract.id &&
      expense.recurringDueDate === dueDateIso
    ) {
      return true;
    }

    // 2. Match exato para pagamentos recorrentes legados salvos com "Vencimento original: dd/MM/yyyy"
    if (
      expense.description === contract.name &&
      expense.notes?.includes(`Vencimento original: ${dueDateBr}`)
    ) {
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

/**
 * Gera datas de vencimento originais de um contrato desde a criação até `maxDate`.
 */
export function generateContractCycleDates(contract: Contract, maxDate: Date): Date[] {
  if (!contract.paymentDueDate) return [];

  const { paymentFrequency, paymentDueDate, createdAt, expirationDate } = contract;
  const frequencyFn = frequencyFunctionMap[paymentFrequency] || frequencyFunctionMap.monthly;
  const createdDay = startOfDay(parseFirestoreDate(createdAt));
  const expDate = expirationDate ? startOfDay(parseFirestoreDate(expirationDate)) : null;

  let currentDueDate = getDueDateForMonth(
    createdDay.getFullYear(),
    createdDay.getMonth(),
    paymentDueDate
  );

  if (isBefore(startOfDay(currentDueDate), createdDay)) {
    const nextRaw = frequencyFn(currentDueDate, 1);
    currentDueDate = getDueDateForMonth(nextRaw.getFullYear(), nextRaw.getMonth(), paymentDueDate);
  }

  const dates: Date[] = [];
  let iterations = 0;
  while (iterations < 120) {
    iterations++;

    if (expDate && isAfter(startOfDay(currentDueDate), expDate)) {
      break;
    }
    if (isAfter(startOfDay(currentDueDate), startOfDay(maxDate))) {
      break;
    }

    dates.push(currentDueDate);

    const nextRaw = frequencyFn(currentDueDate, 1);
    currentDueDate = getDueDateForMonth(nextRaw.getFullYear(), nextRaw.getMonth(), paymentDueDate);
  }

  return dates;
}

export function formatCurrencyBRL(value?: number, fallback = 'Variável'): string {
  if (value === undefined || value === null || Number.isNaN(value)) return fallback;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}
