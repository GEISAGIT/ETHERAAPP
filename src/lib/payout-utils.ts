import {
  deleteDoc,
  doc,
  Firestore,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import type {
  Appointment,
  PayoutCalculationType,
  PayoutRole,
  Professional,
  ProfessionalPayout,
  ProfessionalPayoutConfig,
} from '@/lib/types';
import { parseFirestoreDate } from './recurring-utils';

export function getExecutionPayoutId(appointmentId: string): string {
  return `exec_${appointmentId}`;
}

export function getSalePayoutId(appointmentId: string): string {
  return `sale_${appointmentId}`;
}

export function normalizeServiceKey(name?: string): string {
  return (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function calculatePayoutAmount(
  serviceAmount: number,
  type: PayoutCalculationType,
  rate: number
): number {
  const safeService = Number.isFinite(serviceAmount) && serviceAmount > 0 ? serviceAmount : 0;
  const safeRate = Number.isFinite(rate) && rate >= 0 ? rate : 0;

  if (type === 'percentage') {
    return Math.round(safeService * (safeRate / 100) * 100) / 100;
  }
  return Math.round(safeRate * 100) / 100;
}

export type ResolvedPayoutRule = {
  enabled: boolean;
  type: PayoutCalculationType;
  rate: number;
  source: 'service' | 'default' | 'unconfigured';
};

export function resolvePayoutRule(
  config: ProfessionalPayoutConfig | null | undefined,
  serviceName: string,
  role: PayoutRole
): ResolvedPayoutRule {
  if (!config) {
    // Mesmo sem regra configurada ainda, mantemos o atendimento vinculado com valor 0
    // para que o financeiro não perca nenhum serviço realizado.
    return {
      enabled: true,
      type: 'fixed',
      rate: 0,
      source: 'unconfigured',
    };
  }

  const normalizedTarget = normalizeServiceKey(serviceName);
  if (normalizedTarget && Array.isArray(config.serviceRules) && config.serviceRules.length > 0) {
    const matchedRule = config.serviceRules.find(
      (r) => r.role === role && normalizeServiceKey(r.serviceName) === normalizedTarget
    );
    if (matchedRule) {
      return {
        enabled: true,
        type: matchedRule.type,
        rate: Number(matchedRule.value) || 0,
        source: 'service',
      };
    }
  }

  if (role === 'execution') {
    return {
      enabled: Boolean(config.executionEnabled),
      type: config.executionType || 'percentage',
      rate: Number(config.executionValue) || 0,
      source: 'default',
    };
  }

  return {
    enabled: Boolean(config.saleEnabled),
    type: config.saleType || 'percentage',
    rate: Number(config.saleValue) || 0,
    source: 'default',
  };
}

export function formatRuleLabel(type: PayoutCalculationType, rate: number): string {
  if (type === 'percentage') {
    return `${rate}%`;
  }
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(rate);
}

interface SyncAppointmentPayoutsParams {
  firestore: Firestore;
  appointment: Appointment;
  currentUser: { uid: string; displayName?: string | null };
  configsMap?: Map<string, ProfessionalPayoutConfig>;
  professionalsMap?: Map<string, Professional>;
  serviceAmountOverride?: number;
}

export interface SyncPayoutResult {
  createdOrUpdated: number;
  skippedPaid: number;
  removed: number;
}

async function loadConfig(
  firestore: Firestore,
  professionalId: string,
  configsMap?: Map<string, ProfessionalPayoutConfig>
): Promise<ProfessionalPayoutConfig | null> {
  if (configsMap && configsMap.has(professionalId)) {
    return configsMap.get(professionalId) || null;
  }
  try {
    const snap = await getDoc(doc(firestore, 'professionalPayoutConfigs', professionalId));
    if (snap.exists()) {
      return { id: snap.id, ...(snap.data() as Omit<ProfessionalPayoutConfig, 'id'>) };
    }
  } catch (err) {
    console.warn('Não foi possível ler configuração de repasse:', err);
  }
  return null;
}

async function loadProfessional(
  firestore: Firestore,
  professionalId: string,
  professionalsMap?: Map<string, Professional>
): Promise<Professional | null> {
  if (professionalsMap && professionalsMap.has(professionalId)) {
    return professionalsMap.get(professionalId) || null;
  }
  try {
    const snap = await getDoc(doc(firestore, 'professionals', professionalId));
    if (snap.exists()) {
      return { id: snap.id, ...(snap.data() as Omit<Professional, 'id'>) };
    }
  } catch {
    // Opcional — segue com dados do agendamento/config
  }
  return null;
}

async function deletePendingPayoutIfExists(firestore: Firestore, payoutId: string): Promise<boolean> {
  const ref = doc(firestore, 'professionalPayouts', payoutId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as Partial<ProfessionalPayout>;
      if (data.status === 'pending') {
        await deleteDoc(ref);
        return true;
      }
    }
  } catch {
    // Ignora se não existir ou se não puder ler
  }
  return false;
}

async function upsertAppointmentRolePayout(params: {
  firestore: Firestore;
  payoutId: string;
  appointment: Appointment;
  professionalId: string;
  professionalName: string;
  role: PayoutRole;
  serviceAmount: number;
  currentUser: { uid: string; displayName?: string | null };
  configsMap?: Map<string, ProfessionalPayoutConfig>;
  professionalsMap?: Map<string, Professional>;
}): Promise<'saved' | 'skipped_paid' | 'removed' | 'noop'> {
  const {
    firestore,
    payoutId,
    appointment,
    professionalId,
    professionalName,
    role,
    serviceAmount,
    currentUser,
    configsMap,
    professionalsMap,
  } = params;

  const payoutRef = doc(firestore, 'professionalPayouts', payoutId);
  let existing: Partial<ProfessionalPayout> | null = null;
  try {
    const snap = await getDoc(payoutRef);
    if (snap.exists()) {
      existing = snap.data() as Partial<ProfessionalPayout>;
    }
  } catch {
    // Segue para criação
  }

  // Nunca sobrescreve um repasse já pago!
  if (existing && existing.status === 'paid') {
    return 'skipped_paid';
  }

  const config = await loadConfig(firestore, professionalId, configsMap);
  const rule = resolvePayoutRule(config, appointment.serviceName, role);

  if (!rule.enabled) {
    if (existing && existing.status === 'pending') {
      await deleteDoc(payoutRef);
      return 'removed';
    }
    return 'noop';
  }

  const professional = await loadProfessional(firestore, professionalId, professionalsMap);
  const linkedUserId = config?.linkedUserId || professional?.userId || '';
  const linkedUserEmail = (config?.linkedUserEmail || professional?.email || '').trim().toLowerCase();

  const payoutAmount = calculatePayoutAmount(serviceAmount, rule.type, rule.rate);
  const serviceDate = parseFirestoreDate(appointment.startTime);

  // Se o profissional mudou em um item pendente existente, removemos e recriamos para respeitar imutabilidade de professionalId
  if (existing && existing.professionalId && existing.professionalId !== professionalId) {
    await deleteDoc(payoutRef);
    existing = null;
  }

  const payload: Record<string, any> = {
    professionalId,
    professionalName: professionalName || config?.professionalName || professional?.fullName || 'Profissional',
    linkedUserId,
    linkedUserEmail,
    appointmentId: appointment.id,
    patientId: appointment.patientId || '',
    patientName: appointment.patientName || 'Paciente',
    serviceName: appointment.serviceName || 'Atendimento',
    serviceDate: Timestamp.fromDate(serviceDate.getTime() > 0 ? serviceDate : new Date()),
    role,
    serviceAmount: Math.max(0, Number(serviceAmount) || 0),
    calculationType: rule.type,
    calculationRate: Math.max(0, Number(rule.rate) || 0),
    payoutAmount: Math.max(0, Number(payoutAmount) || 0),
    status: 'pending',
    manual: false,
    notes:
      rule.source === 'unconfigured'
        ? 'Regra de repasse ainda não configurada para este profissional.'
        : '',
    updatedAt: serverTimestamp(),
    updatedBy: currentUser.uid,
  };

  if (!existing) {
    payload.createdAt = serverTimestamp();
    payload.createdBy = currentUser.uid;
    payload.createdByName = currentUser.displayName || 'Sistema';
  }

  await setDoc(payoutRef, payload, { merge: true });
  return 'saved';
}

/**
 * Sincroniza os repasses de Atendimento (execução) e Venda (opcional) de um agendamento.
 * Só vincula repasses se o agendamento estiver realmente finalizado (`status === 'finished'`).
 */
export async function syncPayoutsForAppointment({
  firestore,
  appointment,
  currentUser,
  configsMap,
  professionalsMap,
  serviceAmountOverride,
}: SyncAppointmentPayoutsParams): Promise<SyncPayoutResult> {
  const result: SyncPayoutResult = {
    createdOrUpdated: 0,
    skippedPaid: 0,
    removed: 0,
  };

  if (!appointment.id || appointment.id.startsWith('walkin-')) {
    return result;
  }

  const execId = getExecutionPayoutId(appointment.id);
  const saleId = getSalePayoutId(appointment.id);

  // Se o atendimento não foi realizado (agendado, cancelado, faltou, etc.), remove pendências vinculadas
  if (appointment.status !== 'finished') {
    if (await deletePendingPayoutIfExists(firestore, execId)) result.removed++;
    if (await deletePendingPayoutIfExists(firestore, saleId)) result.removed++;
    return result;
  }

  const effectiveServiceAmount =
    serviceAmountOverride !== undefined
      ? serviceAmountOverride
      : Number(appointment.serviceValue) || 0;

  // Cenário 2: Profissional que realizou o atendimento
  if (appointment.professionalId) {
    const execOutcome = await upsertAppointmentRolePayout({
      firestore,
      payoutId: execId,
      appointment,
      professionalId: appointment.professionalId,
      professionalName: appointment.professionalName,
      role: 'execution',
      serviceAmount: effectiveServiceAmount,
      currentUser,
      configsMap,
      professionalsMap,
    });
    if (execOutcome === 'saved') result.createdOrUpdated++;
    if (execOutcome === 'skipped_paid') result.skippedPaid++;
    if (execOutcome === 'removed') result.removed++;
  }

  // Cenário 1: Profissional que fechou a venda (opcional)
  if (appointment.sellerProfessionalId) {
    const saleOutcome = await upsertAppointmentRolePayout({
      firestore,
      payoutId: saleId,
      appointment,
      professionalId: appointment.sellerProfessionalId,
      professionalName: appointment.sellerProfessionalName || 'Vendedor',
      role: 'sale',
      serviceAmount: effectiveServiceAmount,
      currentUser,
      configsMap,
      professionalsMap,
    });
    if (saleOutcome === 'saved') result.createdOrUpdated++;
    if (saleOutcome === 'skipped_paid') result.skippedPaid++;
    if (saleOutcome === 'removed') result.removed++;
  } else {
    if (await deletePendingPayoutIfExists(firestore, saleId)) {
      result.removed++;
    }
  }

  return result;
}
