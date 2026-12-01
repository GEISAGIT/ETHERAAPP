
'use client';

import { AppLayout } from '@/components/layout/app-layout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useCollection, useFirestore, useUser, useMemoFirebase, updateDocumentNonBlocking, useStorage, addDocumentNonBlocking, deleteDocumentNonBlocking } from '@/firebase';
import { collection, doc, query, Timestamp, serverTimestamp, where, setDoc, deleteDoc, getDocs, writeBatch } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import type { Employee, TimeAdjustment, AdjustmentType, WorkSchedule, WorkScheduleType, AttendanceRecord, AttendanceType, EmployeeDiscount, UserProfile, DailySchedule } from '@/lib/types';
import { useState, useMemo, useEffect, Suspense } from 'react';
import { CalendarIcon, Loader2, Save, Plus, Trash2, UserCheck, UploadCloud, FileText, Download, Printer, Stethoscope, Edit, PlusCircle, MessageSquare, AlertTriangle, CheckCircle2, History, DollarSign } from 'lucide-react';
import { format, differenceInMinutes, isSameDay, getDay, startOfMonth, endOfMonth, eachDayOfInterval } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import Link from 'next/link';

function parseAttendanceDate(val: any): Date {
  if (!val) return new Date();
  if (val instanceof Date) return val;
  if (typeof val.toDate === 'function') return val.toDate();
  if (typeof val.toMillis === 'function') return new Date(val.toMillis());
  if (typeof val === 'object' && typeof val.seconds === 'number') {
    return new Date(val.seconds * 1000 + (val.nanoseconds ? Math.floor(val.nanoseconds / 1000000) : 0));
  }
  const parsed = new Date(val);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

function parseHoursInputToMinutes(str: string): number {
  if (!str) return 0;
  const trimmed = str.trim().replace(',', '.');
  const isNegative = trimmed.startsWith('-');
  const unsigned = trimmed.replace(/^[+-]/, '');
  if (!unsigned) return 0;
  if (unsigned.includes(':')) {
    const parts = unsigned.split(':');
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1] || '0', 10);
    if (isNaN(h) || isNaN(m)) return 0;
    const total = Math.abs(h) * 60 + Math.abs(m);
    return isNegative ? -total : total;
  }
  const num = parseFloat(unsigned);
  if (isNaN(num)) return 0;
  const total = Math.round(Math.abs(num) * 60);
  return isNegative ? -total : total;
}

function getAdjustmentMinutes(adj?: TimeAdjustment | null): number {
  if (!adj) return 0;
  if (typeof adj.minutesToAcknowledge === 'number' && !isNaN(adj.minutesToAcknowledge)) {
    return Math.round(adj.minutesToAcknowledge);
  }
  if (adj.hoursToAcknowledge !== undefined && adj.hoursToAcknowledge !== null) {
    const num = Number(adj.hoursToAcknowledge);
    if (!isNaN(num)) {
      return Math.round(num * 60);
    }
  }
  return 0;
}

function formatMinutes(min: number): string {
  const rounded = Math.round(min || 0);
  if (rounded === 0) return '00:00';
  const sign = rounded < 0 ? '-' : '';
  const absMin = Math.abs(rounded);
  const h = Math.floor(absMin / 60);
  const m = absMin % 60;
  return `${sign}${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
}

function formatSignedMinutes(min: number): string {
  const rounded = Math.round(min || 0);
  if (rounded === 0) return '00:00';
  return rounded > 0 ? `+${formatMinutes(rounded)}` : formatMinutes(rounded);
}
import { useSearchParams } from 'next/navigation';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

const DEFAULT_SCHEDULES: Record<WorkScheduleType, WorkSchedule> = {
  '5x2': {
    type: '5x2',
    days: {
      1: { workDay: true, start: '08:00', end: '18:00', lunchStart: '12:00', lunchEnd: '13:00' },
      2: { workDay: true, start: '08:00', end: '18:00', lunchStart: '12:00', lunchEnd: '13:00' },
      3: { workDay: true, start: '08:00', end: '18:00', lunchStart: '12:00', lunchEnd: '13:00' },
      4: { workDay: true, start: '08:00', end: '18:00', lunchStart: '12:00', lunchEnd: '13:00' },
      5: { workDay: true, start: '08:00', end: '18:00', lunchStart: '12:00', lunchEnd: '13:00' },
      6: { workDay: false, start: '', end: '', lunchStart: '', lunchEnd: '' },
      0: { workDay: false, start: '', end: '', lunchStart: '', lunchEnd: '' },
    }
  },
  '6x1': {
    type: '6x1',
    days: {
      1: { workDay: true, start: '08:00', end: '17:00', lunchStart: '12:00', lunchEnd: '13:00' },
      2: { workDay: true, start: '08:00', end: '17:00', lunchStart: '12:00', lunchEnd: '13:00' },
      3: { workDay: true, start: '08:00', end: '17:00', lunchStart: '12:00', lunchEnd: '13:00' },
      4: { workDay: true, start: '08:00', end: '17:00', lunchStart: '12:00', lunchEnd: '13:00' },
      5: { workDay: true, start: '08:00', end: '17:00', lunchStart: '12:00', lunchEnd: '13:00' },
      6: { workDay: true, start: '08:00', end: '12:00', lunchStart: '', lunchEnd: '' },
      0: { workDay: false, start: '', end: '', lunchStart: '', lunchEnd: '' },
    }
  },
  '12x36': { type: '12x36', days: {} },
  'custom': { type: 'custom', days: {} }
};

const ADJUSTMENT_LABELS: Record<AdjustmentType, string> = {
  absence: 'Falta Injustificada',
  medical_certificate: 'Atestado Médico',
  holiday: 'Feriado',
  day_off: 'Folga',
  compensation: 'Compensação de Horas',
  bank_reset: 'Zeramento de Banco',
  bank_payout: 'Pagamento de Hora Extra (Baixa)',
  other: 'Outro'
};

const ATTENDANCE_LABELS: Record<AttendanceType, string> = {
  clock_in: 'Entrada',
  clock_out: 'Saída',
  break_start: 'Saída Almoço',
  break_end: 'Retorno Almoço'
};

function HRTimesheetContent() {
  const [isClient, setIsClient] = useState(false);
  const firestore = useFirestore();
  const storage = useStorage();
  const { user } = useUser();
  const { toast } = useToast();
  const searchParams = useSearchParams();

  const logoUrl = 'https://firebasestorage.googleapis.com/v0/b/studio-1445297951-c95ca.firebasestorage.app/o/uploads%2FjZm8ue98mEO7A0GSDTmExq8HYD82%2Fsimbolo_semfundo_verdeclaro.png?alt=media&token=c68144ba-c10e-4921-8fe7-eb791d34eebe';

  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [viewMonth, setViewMonth] = useState(format(new Date(), 'MM'));
  const [viewYear, setViewYear] = useState(format(new Date(), 'yyyy'));

  const viewDate = useMemo(() => {
    return new Date(parseInt(viewYear), parseInt(viewMonth) - 1, 1);
  }, [viewMonth, viewYear]);

  const [activeTab, setActiveTab] = useState('attendance');
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const [isAdjDialogOpen, setIsAdjDialogOpen] = useState(false);
  const [adjDate, setAdjDate] = useState<Date>(new Date());
  const [adjType, setAdjType] = useState<AdjustmentType>('medical_certificate');
  const [adjDirection, setAdjDirection] = useState<'credit' | 'debit'>('credit');
  const [isRangeAdj, setIsRangeAdj] = useState(false);
  const [adjEndDate, setAdjEndDate] = useState<Date>(new Date());
  const [adjNotes, setAdjNotes] = useState('');
  const [adjHours, setAdjHours] = useState('');
  const [adjFile, setAdjFile] = useState<File | null>(null);

  const [isManualPunchOpen, setIsManualPunchOpen] = useState(false);
  const [manualPunchDate, setManualPunchDate] = useState<Date>(new Date());
  const [manualPunchTime, setManualPunchTime] = useState('08:00');
  const [manualPunchType, setManualPunchType] = useState<AttendanceType>('clock_in');
  const [manualPunchNotes, setManualPunchNotes] = useState('');

  const [isEditPunchOpen, setIsEditPunchOpen] = useState(false);
  const [editingPunch, setEditingPunch] = useState<AttendanceRecord | null>(null);
  const [editPunchTime, setEditPunchTime] = useState('');
  const [editPunchNotes, setEditPunchNotes] = useState('');

  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);
  const [resetNotes, setResetNotes] = useState('');

  const [isPayoutDialogOpen, setIsPayoutDialogOpen] = useState(false);
  const [payoutDate, setPayoutDate] = useState<Date>(new Date());
  const [payoutHours, setPayoutHours] = useState('');
  const [payoutNotes, setPayoutNotes] = useState('');

  useEffect(() => {
    setIsClient(true);
    const urlId = searchParams.get('id');
    if (urlId) setSelectedEmployeeId(urlId);
  }, [searchParams]);

  const employeesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'employees'));
  }, [firestore, user]);

  const { data: employees, isLoading: employeesLoading } = useCollection<Employee>(employeesQuery);

  const usersQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'users'));
  }, [firestore, user]);

  const { data: users } = useCollection<UserProfile>(usersQuery);

  // Auto-heal any employee UID mismatches
  useEffect(() => {
    if (!firestore || !employees || !users) return;
    
    employees.forEach(async (employee) => {
      // Heal active employees or employees on notice
      if ((employee.status as string) !== 'active' && (employee.status as string) !== 'notice') return;
      
      const empEmail = employee.email?.trim().toLowerCase();
      if (!empEmail) return;

      const matchingUser = users.find(u => {
        const uEmail = u.email?.trim().toLowerCase();
        return uEmail === empEmail && ((u.status as string) === 'active' || (u.status as string) === 'pending_termination');
      });

      if (matchingUser && matchingUser.uid !== employee.id) {
        console.log(`HEALING: Found mismatch for ${employee.email}. Employee ID: ${employee.id}, User UID: ${matchingUser.uid}`);
        
        try {
          // 1. Copiar dados do funcionário para o UID do usuário correspondente
          const newEmployeeData = {
            ...employee,
            id: matchingUser.uid,
            updatedAt: serverTimestamp(),
          };
          
          const newDocRef = doc(firestore, 'employees', matchingUser.uid);
          await setDoc(newDocRef, newEmployeeData);
          
          // 2. Buscar e atualizar registros de ponto antigos para o novo UID (segurança)
          const qRecords = query(
            collection(firestore, 'attendanceRecords'),
            where('employeeId', '==', employee.id)
          );
          const recordsSnapshot = await getDocs(qRecords);
          
          // 3. Buscar e atualizar registros de banco de horas (timeEntries) antigos para o novo UID (segurança)
          const qEntries = query(
            collection(firestore, 'timeEntries'),
            where('userId', '==', employee.id)
          );
          const entriesSnapshot = await getDocs(qEntries);

          // Executar atualizações em lote (batch)
          const batch = writeBatch(firestore);
          
          recordsSnapshot.forEach((docSnap) => {
            batch.update(docSnap.ref, { employeeId: matchingUser.uid });
          });

          entriesSnapshot.forEach((docSnap) => {
            batch.update(docSnap.ref, { userId: matchingUser.uid });
          });
          
          // 4. Apagar documento do funcionário antigo com o ID incorreto/desatualizado
          const oldDocRef = doc(firestore, 'employees', employee.id);
          batch.delete(oldDocRef);
          
          await batch.commit();
          
          // 5. Se o funcionário em questão era o selecionado, atualizar a seleção
          if (selectedEmployeeId === employee.id) {
            setSelectedEmployeeId(matchingUser.uid);
          }
          
          toast({
            title: "Sincronização de Cadastro",
            description: `O cadastro de ${employee.fullName} foi associado corretamente à nova conta ativa.`
          });
        } catch (err) {
          console.error("Erro ao sincronizar UID do funcionário:", err);
        }
      }
    });
  }, [employees, users, firestore, selectedEmployeeId, toast]);

  const selectedEmployee = useMemo(() =>
    employees?.find(e => e.id === selectedEmployeeId) || null
    , [employees, selectedEmployeeId]);

  const attendanceQuery = useMemoFirebase(() => {
    if (!firestore || !selectedEmployeeId) return null;
    return query(
      collection(firestore, 'attendanceRecords'),
      where('employeeId', '==', selectedEmployeeId)
    );
  }, [firestore, selectedEmployeeId]);

  const { data: rawAttendance, isLoading: attendanceLoading } = useCollection<AttendanceRecord>(attendanceQuery);

  const [formData, setFormData] = useState<Partial<Employee>>({});

  useEffect(() => {
    if (selectedEmployee) {
      setFormData({
        ...selectedEmployee,
        workSchedule: selectedEmployee.workSchedule || DEFAULT_SCHEDULES['5x2'],
        adjustments: selectedEmployee.adjustments || [],
        discounts: selectedEmployee.discounts || [],
      });
    } else {
      setFormData({});
    }
  }, [selectedEmployee]);

  const handleUpdateField = (field: keyof Employee, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleUpdateScheduleDay = (day: number, config: Partial<DailySchedule>) => {
    const currentSchedule = formData.workSchedule || DEFAULT_SCHEDULES['5x2'];
    const updatedDays = {
      ...currentSchedule.days,
      [day]: { ...currentSchedule.days[day], ...config }
    };
    handleUpdateField('workSchedule', { ...currentSchedule, days: updatedDays });
  };

  const handleQuickApplySchedule = (start: string, end: string, lunchStart: string, lunchEnd: string) => {
    const currentSchedule = formData.workSchedule || DEFAULT_SCHEDULES['5x2'];
    const updatedDays = { ...currentSchedule.days };
    
    Object.keys(updatedDays).forEach(dayKey => {
      const day = parseInt(dayKey);
      if (updatedDays[day].workDay) {
        updatedDays[day] = { ...updatedDays[day], start, end, lunchStart, lunchEnd };
      }
    });

    handleUpdateField('workSchedule', { ...currentSchedule, days: updatedDays });
    toast({ title: 'Escala Atualizada', description: 'Horários aplicados a todos os dias úteis.' });
  };

  const handleSaveEmployee = () => {
    if (!firestore || !selectedEmployeeId) return;
    setIsSaving(true);

    const employeeRef = doc(firestore, 'employees', selectedEmployeeId);
    updateDocumentNonBlocking(employeeRef, {
      ...formData,
      updatedAt: serverTimestamp(),
    });

    setTimeout(() => {
      toast({ title: 'Dados Atualizados', description: 'As informações foram salvas.' });
      setIsSaving(false);
    }, 500);
  };

  const handleAddAdjustment = async () => {
    if (!firestore || !selectedEmployeeId) return;
    setIsSaving(true);

    let attachmentUrl = '';
    let attachmentName = '';

    if (adjFile && storage) {
      try {
        const storageRef = ref(storage, `adjustment-docs/${selectedEmployeeId}/${Date.now()}_${adjFile.name}`);
        const snapshot = await uploadBytes(storageRef, adjFile);
        attachmentUrl = await getDownloadURL(snapshot.ref);
        attachmentName = adjFile.name;
      } catch (e) {
        toast({ variant: 'destructive', title: 'Erro no anexo' });
      }
    }

    let minutesToAcknowledge: number | undefined = undefined;
    if (adjType === 'bank_payout') {
      const parsedMins = Math.abs(parseHoursInputToMinutes(adjHours));
      if (parsedMins <= 0) {
        toast({ variant: 'destructive', title: 'Informe uma quantidade válida de horas (ex: 01:00 ou 1.5)' });
        setIsSaving(false);
        return;
      }
      minutesToAcknowledge = -parsedMins;
    } else if (adjType === 'compensation') {
      const parsedMins = parseHoursInputToMinutes(adjHours);
      const absMins = Math.abs(parsedMins);
      if (absMins <= 0) {
        toast({ variant: 'destructive', title: 'Informe uma quantidade válida de horas (ex: 01:00 ou 1.5)' });
        setIsSaving(false);
        return;
      }
      const isNegative = adjHours.trim().startsWith('-') || adjDirection === 'debit';
      minutesToAcknowledge = isNegative ? -absMins : absMins;
    }

    const baseAdj: Record<string, any> = {
      type: adjType,
      description: adjNotes || '',
    };

    if (minutesToAcknowledge !== undefined && !isNaN(minutesToAcknowledge)) {
      baseAdj.minutesToAcknowledge = minutesToAcknowledge;
      baseAdj.hoursToAcknowledge = minutesToAcknowledge / 60;
    }
    if (attachmentUrl) {
      baseAdj.attachmentUrl = attachmentUrl;
    }
    if (attachmentName) {
      baseAdj.attachmentName = attachmentName;
    }

    let newAdjustments: TimeAdjustment[] = [];

    if (isRangeAdj) {
      const days = eachDayOfInterval({ start: adjDate, end: adjEndDate });
      newAdjustments = days.map(day => ({
        ...baseAdj,
        id: crypto.randomUUID(),
        date: Timestamp.fromDate(day),
      } as TimeAdjustment));
    } else {
      newAdjustments = [{
        ...baseAdj,
        id: crypto.randomUUID(),
        date: Timestamp.fromDate(adjDate),
      } as TimeAdjustment];
    }

    // Limpar quaisquer campos com valor undefined em ajustes anteriores
    const cleanedExisting = (formData.adjustments || []).map(a => {
      const item: any = { ...a };
      Object.keys(item).forEach(k => {
        if (item[k] === undefined) delete item[k];
      });
      return item as TimeAdjustment;
    });

    const updatedAdj = [...cleanedExisting, ...newAdjustments];
    handleUpdateField('adjustments', updatedAdj);

    const employeeRef = doc(firestore, 'employees', selectedEmployeeId);
    updateDocumentNonBlocking(employeeRef, { adjustments: updatedAdj });

    setIsAdjDialogOpen(false);
    setIsRangeAdj(false);
    setAdjDirection('credit');
    setAdjNotes('');
    setAdjHours('');
    setAdjFile(null);
    setIsSaving(false);
    toast({
      title: isRangeAdj ? `${newAdjustments.length} ocorrências lançadas` : 'Ocorrência lançada',
      description: minutesToAcknowledge !== undefined ? `Ajuste aplicado no banco: ${formatSignedMinutes(minutesToAcknowledge)}` : undefined,
    });
  };

  const handleDeleteAdjustment = (adjId: string) => {
    if (!firestore || !selectedEmployeeId) return;
    if (!confirm('Deseja realmente remover esta ocorrência/ajuste do banco de horas?')) return;

    const updatedAdj = (formData.adjustments || [])
      .filter(a => a.id !== adjId)
      .map(a => {
        const item: any = { ...a };
        Object.keys(item).forEach(k => {
          if (item[k] === undefined) delete item[k];
        });
        return item as TimeAdjustment;
      });

    handleUpdateField('adjustments', updatedAdj);
    const employeeRef = doc(firestore, 'employees', selectedEmployeeId);
    updateDocumentNonBlocking(employeeRef, { adjustments: updatedAdj });
    toast({ title: 'Ocorrência removida', description: 'O saldo do banco de horas foi recalculado.' });
  };

  const handleResetBank = async () => {
    if (!firestore || !selectedEmployeeId || !monthlySummary) return;
    setIsSaving(true);

    const minutesToReset = monthlySummary.balance;
    if (minutesToReset === 0) {
      toast({ title: 'Banco já está zerado', variant: 'default' });
      setIsSaving(false);
      setIsResetDialogOpen(false);
      return;
    }

    // Criamos um ajuste de zeramento real
    // A partir deste registro, o sistema reinicia os acumuladores no resumo mensal

    const newAdj: TimeAdjustment = {
      id: crypto.randomUUID(),
      date: Timestamp.fromDate(new Date()), // No zeramento real, usamos a data de HOJE para começar a contar de agora
      type: 'bank_reset',
      description: `ZERAMENTO DE BANCO: ${resetNotes}`,
    };

    const updatedAdj = [...(formData.adjustments || []), newAdj];
    handleUpdateField('adjustments', updatedAdj);

    const employeeRef = doc(firestore, 'employees', selectedEmployeeId);
    await updateDocumentNonBlocking(employeeRef, { adjustments: updatedAdj });

    setIsResetDialogOpen(false);
    setResetNotes('');
    setIsSaving(false);
    toast({ title: 'Banco de Horas Zerado' });
  };

  const handlePayoutBank = async () => {
    if (!firestore || !selectedEmployeeId || !monthlySummary) return;
    const minutesToPay = Math.abs(parseHoursInputToMinutes(payoutHours));
    if (minutesToPay <= 0) {
      toast({ title: 'Informe uma quantidade válida de horas (ex: 04:54 ou 4.9)', variant: 'destructive' });
      return;
    }
    setIsSaving(true);

    const hoursDecimal = minutesToPay / 60;
    const formattedHoursText = formatMinutes(minutesToPay);

    const newAdj: TimeAdjustment = {
      id: crypto.randomUUID(),
      date: Timestamp.fromDate(payoutDate),
      type: 'bank_payout',
      description: `PAGAMENTO DE HORA EXTRA: ${payoutNotes} (-${formattedHoursText})`,
      minutesToAcknowledge: -Math.abs(minutesToPay),
      hoursToAcknowledge: -Math.abs(hoursDecimal),
    };

    const updatedAdj = [...(formData.adjustments || []), newAdj];
    handleUpdateField('adjustments', updatedAdj);

    const employeeRef = doc(firestore, 'employees', selectedEmployeeId);
    await updateDocumentNonBlocking(employeeRef, { adjustments: updatedAdj });

    setIsPayoutDialogOpen(false);
    setPayoutHours('');
    setPayoutNotes('');
    setIsSaving(false);
    toast({ 
      title: 'Hora Extra Paga com Sucesso', 
      description: `${formattedHoursText} descontadas do banco de horas.` 
    });
  };

  const handleManualPunch = () => {
    if (!firestore || !selectedEmployee || !user) return;

    const [h, m] = manualPunchTime.split(':');
    const punchTimestamp = new Date(manualPunchDate);
    punchTimestamp.setHours(parseInt(h), parseInt(m), 0, 0);

    const recordData = {
      employeeId: selectedEmployee.id,
      employeeName: selectedEmployee.fullName,
      timestamp: Timestamp.fromDate(punchTimestamp),
      type: manualPunchType,
      manual: true,
      notes: manualPunchNotes,
      updatedBy: user.uid,
      updatedByName: user.displayName || 'Gestor'
    };

    addDocumentNonBlocking(collection(firestore, 'attendanceRecords'), recordData);

    setIsManualPunchOpen(false);
    setManualPunchNotes('');
    toast({ title: 'Batida Manual Registrada' });
  };

  const handleEditPunchSubmit = () => {
    if (!firestore || !editingPunch || !user) return;

    const [h, m] = editPunchTime.split(':');
    const newDate = parseAttendanceDate(editingPunch.timestamp);
    newDate.setHours(parseInt(h), parseInt(m), 0, 0);

    updateDocumentNonBlocking(doc(firestore, 'attendanceRecords', editingPunch.id), {
      timestamp: Timestamp.fromDate(newDate),
      notes: editPunchNotes,
      updatedBy: user.uid,
      updatedByName: user.displayName || 'Gestor'
    });

    setIsEditPunchOpen(false);
    setEditingPunch(null);
    setEditPunchTime('');
    setEditPunchNotes('');
    toast({ title: 'Horário Atualizado' });
  };

  const handleDeletePunch = (id: string) => {
    if (!firestore) return;
    if (confirm('Deseja realmente excluir esta marcação de ponto?')) {
      deleteDocumentNonBlocking(doc(firestore, 'attendanceRecords', id));
      toast({ title: 'Batida Removida' });
    }
  };

  const calculateHours = (records: AttendanceRecord[], dayDate: Date, dayAdjustments: TimeAdjustment[] = []) => {
    const validRecords = records
      .filter(r => r.timestamp)
      .map(r => parseAttendanceDate(r.timestamp))
      .sort((a, b) => a.getTime() - b.getTime());

    const dayOfWeek = getDay(dayDate);
    const schedule = formData.workSchedule || selectedEmployee?.workSchedule || DEFAULT_SCHEDULES['5x2'];
    const daySchedule = schedule?.days[dayOfWeek];
    const isWorkDay = daySchedule?.workDay ?? false;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dayDateStart = new Date(dayDate);
    dayDateStart.setHours(0, 0, 0, 0);
    const isFutureDay = dayDateStart > today;
    const isToday = dayDateStart.getTime() === today.getTime();

    let expectedMinutes = 0;
    if (isWorkDay) {
      const [sH, sM] = (daySchedule.start || "00:00").split(':').map(Number);
      const [eH, eM] = (daySchedule.end || "00:00").split(':').map(Number);
      const [lsH, lsM] = (daySchedule.lunchStart || "00:00").split(':').map(Number);
      const [leH, leM] = (daySchedule.lunchEnd || "00:00").split(':').map(Number);
      expectedMinutes = (eH * 60 + eM) - (sH * 60 + sM);
      if (lsH && leH) expectedMinutes -= (leH * 60 + leM) - (lsH * 60 + lsM);
    }

    let workedMinutes = 0;
    for (let i = 0; i < validRecords.length; i += 2) {
      if (validRecords[i + 1]) {
        workedMinutes += differenceInMinutes(validRecords[i + 1], validRecords[i]);
      }
    }

    // Verifica se houve zeramento de banco neste dia (respeitando ordem de lançamento no array)
    let lastResetIdx = -1;
    dayAdjustments.forEach((adj, idx) => {
      if (adj.type === 'bank_reset') lastResetIdx = idx;
    });

    const hasReset = lastResetIdx !== -1;
    // Se houve zeramento no dia, apenas ajustes lançados APÓS o último zeramento entram no saldo
    const effectiveAdjustments = hasReset ? dayAdjustments.slice(lastResetIdx + 1) : dayAdjustments;

    // Apenas atestado, feriado, folga ou outro/abono abonam a jornada do dia.
    // Compensação de horas e pagamento de hora extra NUNCA abonam o dia: somam/subtraem exatamente as horas lançadas!
    const hasExcuseAdjustment = effectiveAdjustments.some(
      a => a.type === 'medical_certificate' || a.type === 'holiday' || a.type === 'day_off' || a.type === 'other'
    );
    const hasAbsenceAdjustment = effectiveAdjustments.some(a => a.type === 'absence');

    if (!hasReset && hasExcuseAdjustment && isWorkDay) {
      workedMinutes = Math.max(workedMinutes, expectedMinutes);
    }

    // Se for dia futuro e não houver batida, não cobra a jornada esperada
    if (isFutureDay && workedMinutes === 0) {
      expectedMinutes = 0;
    }

    const hasCompletedShift = records.some(r => r.type === 'clock_out') || validRecords.length >= 4;
    const isInProgressToday = isToday && isWorkDay && !hasCompletedShift && !hasAbsenceAdjustment && !hasExcuseAdjustment && !hasReset;

    let workdayBalance = 0;
    if (hasReset) {
      // No dia do zeramento, o saldo do expediente até o zeramento é zerado
      workdayBalance = 0;
    } else if (isInProgressToday) {
      // Hoje com jornada ainda em andamento (sem saída registrada): não desconta falta antes do fim do expediente
      workdayBalance = workedMinutes > expectedMinutes ? workedMinutes - expectedMinutes : 0;
    } else {
      workdayBalance = workedMinutes - expectedMinutes;
      // Tolerância de 10 minutos (Art. 58, § 1º da CLT) aplicada apenas à diferença natural da jornada
      if (isWorkDay && Math.abs(workdayBalance) <= 10) {
        workdayBalance = 0;
      }
    }

    // Soma todos os ajustes manuais de horas (Compensação +/- e Baixa p/ Pgto H.E. -)
    const manualAdjustmentMinutes = effectiveAdjustments.reduce(
      (sum, adj) => sum + getAdjustmentMinutes(adj),
      0
    );

    const balance = Math.round(workdayBalance + manualAdjustmentMinutes);

    const isWeekend = !isWorkDay;

    let status = 'Jornada Normal';
    if (dayAdjustments.length > 0) {
      const displayAdjs = hasReset ? [dayAdjustments[lastResetIdx], ...effectiveAdjustments] : effectiveAdjustments;
      status = displayAdjs.map(adj => {
        const mins = getAdjustmentMinutes(adj);
        if (adj.type === 'bank_payout') {
          return `Baixa H.E. (${formatSignedMinutes(mins)})`;
        }
        if (adj.type === 'compensation') {
          return `Compensação (${formatSignedMinutes(mins)})`;
        }
        return ADJUSTMENT_LABELS[adj.type];
      }).join(' • ');
    } else if (isInProgressToday) {
      status = validRecords.length > 0 ? 'Em Andamento' : 'Aguardando Registro';
    } else if (isFutureDay && workedMinutes === 0) {
      status = isWorkDay ? 'Jornada Planejada' : 'Descanso (DSR)';
    } else if (isWeekend) {
      status = workedMinutes > 0 ? 'Extra no Descanso' : 'Descanso (DSR)';
    } else if (workedMinutes === 0 && isWorkDay) {
      status = 'Falta';
    } else if (balance > 0) {
      status = 'Crédito Banco de Horas';
    } else if (balance < 0) {
      status = 'Débito Banco de Horas';
    }

    return {
      worked: Math.round(workedMinutes),
      expected: Math.round(expectedMinutes),
      balance,
      isWeekend,
      status,
      hasReset,
      effectiveAdjustments
    };
  };

  const fullHistory = useMemo(() => {
    if (!isClient) return [];
    const start = startOfMonth(viewDate);
    const end = endOfMonth(viewDate);
    const days = eachDayOfInterval({ start, end });

    return days.map(day => {
      const dayStr = format(day, 'yyyy-MM-dd');
      const dayRecords = rawAttendance?.filter(r => {
        if (!r.timestamp) return false;
        const date = parseAttendanceDate(r.timestamp);
        return format(date, 'yyyy-MM-dd') === dayStr;
      }).sort((a, b) => {
        const tA = a.timestamp ? parseAttendanceDate(a.timestamp).getTime() : 0;
        const tB = b.timestamp ? parseAttendanceDate(b.timestamp).getTime() : 0;
        return tA - tB;
      }) || [];

      // Mantém TODOS os ajustes do dia na ordem em que foram registrados
      const dayAdjustments = (formData.adjustments || []).filter(a => {
        if (!a.date) return false;
        const adjDateObj = parseAttendanceDate(a.date);
        return isSameDay(adjDateObj, day);
      });

      return { date: day, records: dayRecords, adjustments: dayAdjustments };
    });
  }, [rawAttendance, formData.adjustments, isClient, viewDate]);

  const monthlySummary = useMemo(() => {
    let totalWorked = 0;
    let totalCredits = 0;
    let totalDebits = 0;
    let totalAbsences = 0;
    let totalCertificates = 0;

    // 1. Calcular o saldo acumulado carregado dos meses anteriores
    const startOfCurrentMonth = startOfMonth(viewDate);
    const toStartOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    
    const getCalculationStartDate = () => {
      const endOfCurrentMonth = endOfMonth(viewDate);
      const resets = (formData.adjustments || [])
        .filter(a => a.type === 'bank_reset' && a.date)
        .map(a => ({
          date: parseAttendanceDate(a.date),
          adj: a
        }))
        .filter(a => a.date <= endOfCurrentMonth)
        .sort((a, b) => b.date.getTime() - a.date.getTime());

      // O último banco foi zerado em maio de 2026, iniciando o cálculo a partir de 1 de junho de 2026.
      const minStartDate = new Date(2026, 5, 1); // 5 represents June (0-indexed)

      if (resets.length > 0) {
        const rDate = toStartOfDay(resets[0].date);
        return rDate < minStartDate ? minStartDate : rDate;
      }

      if (selectedEmployee?.hireDate) {
        const hDate = toStartOfDay(parseAttendanceDate(selectedEmployee.hireDate));
        return hDate < minStartDate ? minStartDate : hDate;
      }

      let earliest = startOfCurrentMonth;
      if (rawAttendance && rawAttendance.length > 0) {
        rawAttendance.forEach(r => {
          if (r.timestamp) {
            const d = toStartOfDay(parseAttendanceDate(r.timestamp));
            if (d < earliest) earliest = d;
          }
        });
      }
      (formData.adjustments || []).forEach(a => {
        if (a.date) {
          const d = toStartOfDay(parseAttendanceDate(a.date));
          if (d < earliest) earliest = d;
        }
      });
      return earliest < minStartDate ? minStartDate : earliest;
    };

    const calcStart = toStartOfDay(getCalculationStartDate());
    const prevEnd = new Date(startOfCurrentMonth.getFullYear(), startOfCurrentMonth.getMonth(), startOfCurrentMonth.getDate() - 1);
    let previousCredits = 0;
    let previousDebits = 0;

    if (calcStart <= prevEnd) {
      try {
        const prevDays = eachDayOfInterval({
          start: calcStart,
          end: prevEnd
        });

        prevDays.forEach(day => {
          const dayAdjs = (formData.adjustments || []).filter(a => {
            if (!a.date) return false;
            return isSameDay(parseAttendanceDate(a.date), day);
          });

          const dayStr = format(day, 'yyyy-MM-dd');
          const dayRecords = rawAttendance?.filter(r => {
            if (!r.timestamp) return false;
            const date = parseAttendanceDate(r.timestamp);
            return format(date, 'yyyy-MM-dd') === dayStr;
          }) || [];

          const stats = calculateHours(dayRecords, day, dayAdjs);
          if (stats.hasReset) {
            previousCredits = 0;
            previousDebits = 0;
          }
          if (stats.balance > 0) previousCredits += stats.balance;
          if (stats.balance < 0) previousDebits += Math.abs(stats.balance);
        });
      } catch (err) {
        console.error("Erro ao calcular saldo anterior:", err);
      }
    }

    // 2. Calcular os valores do mês atual
    fullHistory.forEach(day => {
      const stats = calculateHours(day.records, day.date, day.adjustments);
      if (stats.hasReset) {
        totalCredits = 0;
        totalDebits = 0;
        previousCredits = 0;
        previousDebits = 0;
      }

      totalWorked += stats.worked;
      if (stats.balance > 0) totalCredits += stats.balance;
      if (stats.balance < 0) totalDebits += Math.abs(stats.balance);

      if (stats.status === 'Falta' || day.adjustments.some(a => a.type === 'absence')) totalAbsences++;
      if (day.adjustments.some(a => a.type === 'medical_certificate')) totalCertificates++;
    });

    const previousBalance = Math.round(previousCredits - previousDebits);
    const currentMonthBalance = Math.round(totalCredits - totalDebits);
    const finalBalance = Math.round(previousBalance + currentMonthBalance);

    return {
      worked: Math.round(totalWorked),
      credits: Math.round(totalCredits),
      debits: Math.round(totalDebits),
      previousBalance,
      balance: finalBalance,
      absences: totalAbsences,
      certificates: totalCertificates
    };
  }, [fullHistory, formData.workSchedule, formData.adjustments, selectedEmployee, rawAttendance, viewDate]);

  // Lista todas as ocorrências / ajustes lançados no mês atual para visualização e remoção
  const monthlyAdjustments = useMemo(() => {
    const start = startOfMonth(viewDate);
    const end = endOfMonth(viewDate);
    return (formData.adjustments || [])
      .filter(a => {
        if (!a.date) return false;
        const d = parseAttendanceDate(a.date);
        return d >= start && d <= end;
      })
      .map(a => ({
        ...a,
        parsedDate: parseAttendanceDate(a.date),
        minutes: getAdjustmentMinutes(a)
      }))
      .sort((a, b) => a.parsedDate.getTime() - b.parsedDate.getTime());
  }, [formData.adjustments, viewDate]);

  // Coleta as batidas justificadas para a legenda detalhada (com horário e data)
  const justifiedPunches = useMemo(() => {
    const list: { date: Date; type: AttendanceType; time: string; notes: string }[] = [];
    fullHistory.forEach(day => {
      day.records.forEach(r => {
        if (r.notes || r.manual) {
          const time = format(r.timestamp instanceof Timestamp ? r.timestamp.toDate() : new Date(r.timestamp), 'HH:mm');
          list.push({
            date: day.date,
            type: r.type,
            time,
            notes: r.notes || 'Marcação Manual / Ajuste Administrativo'
          });
        }
      });
    });
    return list;
  }, [fullHistory]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !storage || !selectedEmployeeId) return;
    setIsUploading(true);
    try {
      const storageRef = ref(storage, `employee-docs/${selectedEmployeeId}/${Date.now()}_${file.name}`);
      const snapshot = await uploadBytes(storageRef, file);
      const url = await getDownloadURL(snapshot.ref);
      const newDoc = { id: crypto.randomUUID(), name: file.name, url, uploadedAt: Timestamp.now() };
      const updatedDocs = [...(formData.documents || []), newDoc];
      handleUpdateField('documents', updatedDocs);
      toast({ title: 'Documento anexado' });
    } catch (e) { toast({ variant: 'destructive', title: 'Erro no upload' }); }
    finally { setIsUploading(false); }
  };

  const PunchCell = ({ record, dayDate, type }: { record?: AttendanceRecord, dayDate: Date, type: AttendanceType }) => {
    const isJustified = record && (record.manual || record.notes);

    return (
      <TableCell className="relative group/cell border-x text-center print:p-0 print:border-x-[1px] min-w-[65px] print:min-w-[40px]">
        {record ? (
          <div className="flex items-center justify-center gap-1 print:gap-0 print:block">
            <span className={cn("text-xs font-medium print:text-[7.5pt]", record.manual && "text-amber-600")}>
              {format(record.timestamp instanceof Timestamp ? record.timestamp.toDate() : new Date(record.timestamp), 'HH:mm')}
              {isJustified && <span className="text-[10px] ml-0.5 align-top text-primary font-bold" title="Marcação com justificativa">*</span>}
            </span>
            {record.notes && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <MessageSquare className="h-2.5 w-2.5 text-muted-foreground opacity-50 print:hidden" />
                  </TooltipTrigger>
                  <TooltipContent><p className="max-w-[200px] text-xs">{record.notes}</p></TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
            <div className="absolute inset-0 bg-background/80 backdrop-blur-[1px] opacity-0 group-hover/cell:opacity-100 transition-opacity flex items-center justify-center gap-1 print:hidden">
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-primary hover:bg-primary/10"
                onClick={() => {
                  setEditingPunch(record);
                  setEditPunchTime(format(record.timestamp instanceof Timestamp ? record.timestamp.toDate() : new Date(record.timestamp), 'HH:mm'));
                  setEditPunchNotes(record.notes || '');
                  setIsEditPunchOpen(true);
                }}
              >
                <Edit className="h-3 w-3" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-destructive hover:bg-destructive/10"
                onClick={() => handleDeletePunch(record.id)}
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-1">
            <span className="text-[10px] text-muted-foreground opacity-30 print:hidden">--:--</span>
            <div className="absolute inset-0 bg-background/80 opacity-0 group-hover/cell:opacity-100 transition-opacity flex items-center justify-center print:hidden">
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-primary hover:bg-primary/10"
                onClick={() => {
                  setManualPunchDate(dayDate);
                  setManualPunchType(type);
                  setManualPunchTime(type === 'clock_in' ? '08:00' : type === 'break_start' ? '12:00' : type === 'break_end' ? '13:00' : '18:00');
                  setIsManualPunchOpen(true);
                }}
              >
                <Plus className="h-3 w-3" />
              </Button>
            </div>
          </div>
        )}
      </TableCell>
    );
  };

  if (!isClient) return null;
  if (employeesLoading) return <div className="flex h-[400px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

  return (
    <div className="space-y-8 print:space-y-0 print:m-0">
      <style jsx global>{`
        @media print {
          @page { margin: 0.5cm; size: A4 portrait; }
          :root, .dark, html, body {
            --background: 0 0% 100% !important;
            --foreground: 0 0% 0% !important;
            --card: 0 0% 100% !important;
            --card-foreground: 0 0% 0% !important;
            --popover: 0 0% 100% !important;
            --popover-foreground: 0 0% 0% !important;
            --primary: 0 0% 0% !important;
            --primary-foreground: 0 0% 100% !important;
            --secondary: 210 40% 96.1% !important;
            --secondary-foreground: 0 0% 0% !important;
            --muted: 210 40% 96.1% !important;
            --muted-foreground: 215.4 16.3% 30% !important;
            --accent: 210 40% 96.1% !important;
            --accent-foreground: 0 0% 0% !important;
            --border: 0 0% 0% !important;
            color-scheme: light !important;
            background-color: white !important;
            color: black !important;
          }
          body { background: white !important; font-size: 8pt; line-height: 1.1; color: black !important; }
          .app-layout-main { padding: 0 !important; margin: 0 !important; background: white !important; }
          header, .print\:hidden { display: none !important; }
          .card { border: none !important; box-shadow: none !important; margin: 0 !important; padding: 0 !important; background: white !important; color: black !important; }
          table { border-collapse: collapse !important; width: 100% !important; margin-bottom: 0 !important; table-layout: fixed; border: 1px solid black !important; background: white !important; color: black !important; }
          th, td { 
            border: 1px solid black !important; 
            padding: 1px 4px !important; 
            height: 16px !important; 
            line-height: 1.1 !important; 
            vertical-align: middle !important;
            color: black !important;
          }
          .print\:bg-slate-100 { background-color: #f1f5f9 !important; }
          .print\:bg-slate-50 { background-color: #f8fafc !important; }
          .print\:bg-muted\/10 { background-color: #f8fafc !important; }
          .tabs-content { margin: 0 !important; padding: 0 !important; }
          .card-content { padding: 0 !important; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        }
      `}</style>

      {/* Dialogs */}
      <Dialog open={isAdjDialogOpen} onOpenChange={setIsAdjDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Lançar Ocorrência / Justificativa</DialogTitle>
            <DialogDescription>Ajuste o saldo de horas ou registre ausências legais.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="flex items-center justify-between space-x-2 bg-muted/30 p-3 rounded-lg border border-primary/10">
              <div className="space-y-0.5">
                <Label className="text-sm font-bold">Lançar Período</Label>
                <p className="text-[10px] text-muted-foreground">Habilite para selecionar data inicial e final</p>
              </div>
              <Switch checked={isRangeAdj} onCheckedChange={setIsRangeAdj} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{isRangeAdj ? 'Data Inicial' : 'Data'}</Label>
                <Input 
                  type="date" 
                  value={adjDate instanceof Date && !isNaN(adjDate.getTime()) ? format(adjDate, 'yyyy-MM-dd') : ''} 
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    const newDate = new Date(val + 'T12:00:00');
                    if (!isNaN(newDate.getTime())) {
                      setAdjDate(newDate);
                    }
                  }} 
                />
              </div>
              {isRangeAdj && (
                <div className="space-y-2">
                  <Label>Data Final</Label>
                  <Input 
                    type="date" 
                    value={adjEndDate instanceof Date && !isNaN(adjEndDate.getTime()) ? format(adjEndDate, 'yyyy-MM-dd') : ''} 
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      const newDate = new Date(val + 'T12:00:00');
                      if (!isNaN(newDate.getTime())) {
                        setAdjEndDate(newDate);
                      }
                    }} 
                  />
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label>Tipo</Label>
              <Select value={adjType} onValueChange={(v: AdjustmentType) => setAdjType(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(ADJUSTMENT_LABELS).map(([key, label]) => (
                    <SelectItem key={key} value={key}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {(adjType === 'bank_payout' || adjType === 'compensation') && (
              <div className="space-y-3 bg-muted/20 p-3 rounded-lg border border-primary/10">
                {adjType === 'compensation' && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold uppercase text-muted-foreground">Operação no Banco de Horas</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={adjDirection === 'credit' ? 'default' : 'outline'}
                        className={cn(adjDirection === 'credit' && "bg-emerald-600 hover:bg-emerald-700 text-white")}
                        onClick={() => setAdjDirection('credit')}
                      >
                        + Adicionar (Crédito)
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={adjDirection === 'debit' ? 'default' : 'outline'}
                        className={cn(adjDirection === 'debit' && "bg-red-600 hover:bg-red-700 text-white")}
                        onClick={() => setAdjDirection('debit')}
                      >
                        - Descontar (Débito)
                      </Button>
                    </div>
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label>
                    {adjType === 'bank_payout'
                      ? 'Quantidade de Horas a Pagar / Descontar (ex: 05:00 ou 1:30)'
                      : 'Quantidade de Horas (ex: 01:00, 02:30 ou 1.5)'}
                  </Label>
                  <Input
                    type="text"
                    placeholder="Ex: 01:00 ou 02:30"
                    value={adjHours}
                    onChange={(e) => setAdjHours(e.target.value)}
                  />
                  {adjHours && Math.abs(parseHoursInputToMinutes(adjHours)) > 0 && (() => {
                    const absM = Math.abs(parseHoursInputToMinutes(adjHours));
                    const isNeg = adjType === 'bank_payout' || adjHours.trim().startsWith('-') || (adjType === 'compensation' && adjDirection === 'debit');
                    const signedM = isNeg ? -absM : absM;
                    return (
                      <p className={cn("text-xs font-mono font-semibold", signedM >= 0 ? "text-emerald-600" : "text-red-600")}>
                        Será lançado no banco: {formatSignedMinutes(signedM)}
                        {adjHours.includes('.') && !adjHours.includes(':') && (
                          <span className="text-[10px] text-muted-foreground font-sans ml-1">
                            (dica: para horas e minutos exatos use HH:MM, ex: 05:02)
                          </span>
                        )}
                      </p>
                    );
                  })()}
                </div>
              </div>
            )}
            <div className="space-y-2">
              <Label>Observações</Label>
              <Textarea value={adjNotes} onChange={(e) => setAdjNotes(e.target.value)} placeholder="Justificativa obrigatória..." />
            </div>
            <div className="space-y-2">
              <Label>Anexo do Documento (Opcional)</Label>
              <Input type="file" onChange={e => setAdjFile(e.target.files?.[0] || null)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsAdjDialogOpen(false)}>Cancelar</Button>
            <Button onClick={handleAddAdjustment} disabled={isSaving || !adjNotes || ((adjType === 'bank_payout' || adjType === 'compensation') && !adjHours)}>Salvar Ocorrência</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isResetDialogOpen} onOpenChange={setIsResetDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Zerar Banco de Horas</DialogTitle>
            <DialogDescription>
              Esta ação irá ignorar os créditos e débitos acumulados até o momento e reiniciará a contagem do saldo a partir de hoje.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="space-y-2">
              <Label>Justificativa do Zeramento</Label>
              <Textarea 
                value={resetNotes} 
                onChange={(e) => setResetNotes(e.target.value)} 
                placeholder="Ex: Pagamento em folha, acordo individual, etc..." 
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsResetDialogOpen(false)}>Cancelar</Button>
            <Button 
              variant="destructive" 
              onClick={handleResetBank} 
              disabled={isSaving || !resetNotes}
            >
              {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Confirmar e Zerar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isPayoutDialogOpen} onOpenChange={setIsPayoutDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-600">
              <DollarSign className="h-5 w-5" /> Pagar Hora Extra (Baixa do Banco)
            </DialogTitle>
            <DialogDescription>
              Resgate e pague o valor integral das horas extras realizadas, sem descontar os débitos de atrasos do período.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            {monthlySummary && (
              <div className="grid grid-cols-3 gap-2 bg-muted/30 p-3 rounded-lg border border-primary/10 text-center">
                <div className="space-y-1 border-r pr-2">
                  <p className="text-[10px] text-muted-foreground font-bold uppercase">H.E. Realizadas (Bruto)</p>
                  <p className="text-base font-bold font-mono text-emerald-600">
                    +{formatMinutes(monthlySummary.credits)}
                  </p>
                  <Button 
                    type="button" 
                    variant="outline" 
                    size="sm" 
                    className="h-6 text-[9px] px-2 border-emerald-500 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50"
                    onClick={() => setPayoutHours(formatMinutes(monthlySummary.credits))}
                  >
                    Pagar Bruto ({formatMinutes(monthlySummary.credits)})
                  </Button>
                </div>

                <div className="space-y-1 border-r pr-2">
                  <p className="text-[10px] text-muted-foreground font-bold uppercase">Atrasos/Faltas (Débito)</p>
                  <p className="text-base font-bold font-mono text-red-600">
                    -{formatMinutes(monthlySummary.debits)}
                  </p>
                  <p className="text-[9px] text-muted-foreground italic">Fica no banco p/ compensar</p>
                </div>

                <div className="space-y-1">
                  <p className="text-[10px] text-muted-foreground font-bold uppercase">Saldo Líquido</p>
                  <p className={cn("text-base font-bold font-mono", monthlySummary.balance >= 0 ? "text-emerald-600" : "text-red-600")}>
                    {formatMinutes(monthlySummary.balance)}
                  </p>
                  {monthlySummary.balance > 0 && (
                    <Button 
                      type="button" 
                      variant="outline" 
                      size="sm" 
                      className="h-6 text-[9px] px-2"
                      onClick={() => setPayoutHours(formatMinutes(monthlySummary.balance))}
                    >
                      Pagar Líquido ({formatMinutes(monthlySummary.balance)})
                    </Button>
                  )}
                </div>
              </div>
            )}

            <div className="p-2.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-md text-[11px] text-amber-800 dark:text-amber-300 leading-snug">
              💡 <strong>Regra de Hora Extra Cheia:</strong> Ao pagar o valor <strong>bruto</strong> ({monthlySummary ? formatMinutes(monthlySummary.credits) : '00:00'}), o funcionário recebe todas as horas extras trabalhadas no sábado/extras, e os débitos ({monthlySummary ? formatMinutes(monthlySummary.debits) : '00:00'}) permanecem no banco para ele compensar trabalhando posteriormente.
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Data do Pagamento / Baixa</Label>
                <Input 
                  type="date" 
                  value={payoutDate instanceof Date && !isNaN(payoutDate.getTime()) ? format(payoutDate, 'yyyy-MM-dd') : ''} 
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    const newDate = new Date(val + 'T12:00:00');
                    if (!isNaN(newDate.getTime())) setPayoutDate(newDate);
                  }} 
                />
              </div>
              <div className="space-y-2">
                <Label>Horas a Pagar (ex: 04:54 ou 4.9)</Label>
                <Input 
                  type="text"
                  placeholder="Ex: 04:54 ou 4.9" 
                  value={payoutHours} 
                  onChange={(e) => setPayoutHours(e.target.value)} 
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Justificativa / Observações</Label>
              <Textarea 
                value={payoutNotes} 
                onChange={(e) => setPayoutNotes(e.target.value)} 
                placeholder="Ex: Pagamento efetuado em folha como 100% hora extra..." 
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsPayoutDialogOpen(false)}>Cancelar</Button>
            <Button 
              className="bg-emerald-600 hover:bg-emerald-700 text-white" 
              onClick={handlePayoutBank} 
              disabled={isSaving || !payoutNotes || !payoutHours}
            >
              {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <DollarSign className="mr-2 h-4 w-4" />}
              Confirmar Pagamento e Baixar Banco
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isManualPunchOpen} onOpenChange={setIsManualPunchOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Lançamento Manual de Ponto</DialogTitle>
            <DialogDescription>Insira uma batida retroativa com justificativa.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Data</Label>
                <Input 
                  type="date" 
                  value={manualPunchDate instanceof Date && !isNaN(manualPunchDate.getTime()) ? format(manualPunchDate, 'yyyy-MM-dd') : ''} 
                  onChange={e => {
                    const val = e.target.value;
                    if (!val) return;
                    const newDate = new Date(val + 'T12:00:00');
                    if (!isNaN(newDate.getTime())) {
                      setManualPunchDate(newDate);
                    }
                  }} 
                />
              </div>
              <div className="space-y-2">
                <Label>Horário</Label>
                <Input type="time" value={manualPunchTime} onChange={e => setManualPunchTime(e.target.value)} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Tipo de Marcação</Label>
              <Select value={manualPunchType} onValueChange={(v: AttendanceType) => setManualPunchType(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(ATTENDANCE_LABELS).map(([key, label]) => (
                    <SelectItem key={key} value={key}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Justificativa do Lançamento</Label>
              <Textarea value={manualPunchNotes} onChange={e => setManualPunchNotes(e.target.value)} placeholder="Obrigatório para auditoria..." required />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsManualPunchOpen(false)}>Cancelar</Button>
            <Button onClick={handleManualPunch} disabled={!manualPunchNotes}>Gravar no Histórico</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isEditPunchOpen} onOpenChange={setIsEditPunchOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ajustar Horário Registrado</DialogTitle>
            <DialogDescription>Corrija marcações com erro ou esquecimento.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="space-y-2">
              <Label>Novo Horário</Label>
              <Input type="time" value={editPunchTime} onChange={e => setEditPunchTime(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Justificativa do Ajuste</Label>
              <Textarea value={editPunchNotes} onChange={e => setEditPunchNotes(e.target.value)} placeholder="Motivo da alteração..." required />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsEditPunchOpen(false)}>Cancelar</Button>
            <Button onClick={handleEditPunchSubmit} disabled={!editPunchNotes}>Confirmar Ajuste</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="font-headline text-3xl font-bold tracking-tight text-primary">Controle de Funcionários</h1>
          <p className="text-muted-foreground">Ficha completa, escala CLT e espelho de ponto oficial.</p>
        </div>
        <div className="flex gap-2">
          {selectedEmployeeId && (
            <>
              <Button variant="outline" onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" /> Imprimir Espelho</Button>
              <Button onClick={handleSaveEmployee} disabled={isSaving}>
                {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Salvar Ficha
              </Button>
            </>
          )}
        </div>
      </header>

      {/* Print-only Header (Elegant & Professional) */}
      <div className="hidden print:block border-b-2 border-black pb-4 mb-4">
        <div className="flex justify-between items-center mb-4">
          <div className="flex items-center gap-4">
            <img 
              src={logoUrl} 
              alt="Logo Ethera" 
              className="w-12 h-12 object-contain"
              onError={(e) => {
                (e.target as HTMLImageElement).src = '/images/logo.png';
              }}
            />
            <div>
              <h1 className="text-xl font-bold text-primary leading-none tracking-tight">ETHERA</h1>
              <p className="text-[8pt] font-semibold text-muted-foreground uppercase tracking-widest">Saúde & Longevidade</p>
            </div>
          </div>
          <div className="text-right">
            <h2 className="text-lg font-bold uppercase tracking-tight">Espelho de Ponto Mensal</h2>
            <p className="text-[10pt] font-bold text-primary">{format(viewDate, 'MMMM / yyyy', { locale: ptBR }).toUpperCase()}</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 text-[8pt] bg-slate-50 p-2 rounded-md border border-black/20">
          <div className="space-y-1">
            <p><span className="font-bold text-slate-500 uppercase text-[7pt]">Colaborador:</span><br /><span className="text-[9pt] font-bold">{selectedEmployee?.fullName.toUpperCase()}</span></p>
            <p><span className="font-bold text-slate-500 uppercase text-[7pt]">CPF:</span> {selectedEmployee?.cpf}</p>
          </div>
          <div className="space-y-1 border-l border-black/10 pl-4">
            <p><span className="font-bold text-slate-500 uppercase text-[7pt]">Cargo:</span><br />{selectedEmployee?.position?.toUpperCase() || '--'}</p>
            <p><span className="font-bold text-slate-500 uppercase text-[7pt]">Matrícula:</span> {selectedEmployee?.registrationNumber || '--'}</p>
          </div>
          <div className="space-y-1 border-l border-black/10 pl-4 text-right">
            <p><span className="font-bold text-slate-500 uppercase text-[7pt]">Admissão:</span> {selectedEmployee?.hireDate ? format(selectedEmployee.hireDate.toDate(), 'dd/MM/yyyy') : '--'}</p>
            <p><span className="font-bold text-slate-500 uppercase text-[7pt]">Vencimento Férias:</span> {selectedEmployee?.vacationExpirationDate ? format(selectedEmployee.vacationExpirationDate.toDate(), 'dd/MM/yyyy') : '--'}</p>
          </div>
        </div>
      </div>

      <Card className="border-primary/20 shadow-sm print:hidden">
        <CardHeader className="pb-4"><CardTitle className="text-lg flex items-center gap-2"><UserCheck className="h-5 w-5 text-primary" /> Selecione o Colaborador</CardTitle></CardHeader>
        <CardContent className="flex flex-col md:flex-row gap-4">
          <div className="flex-1 space-y-2">
            <Label className="text-xs uppercase text-muted-foreground font-bold">Colaborador</Label>
            <Select value={selectedEmployeeId} onValueChange={setSelectedEmployeeId}>
              <SelectTrigger><SelectValue placeholder="Escolha um colaborador..." /></SelectTrigger>
              <SelectContent>
                {employees?.map(emp => (
                  <SelectItem key={emp.id} value={emp.id}>{emp.fullName} ({emp.position})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          
          <div className="w-full md:w-48 space-y-2">
            <Label className="text-xs uppercase text-muted-foreground font-bold">Mês de Referência</Label>
            <Select value={viewMonth} onValueChange={setViewMonth}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {[
                  { v: '01', l: 'Janeiro' }, { v: '02', l: 'Fevereiro' }, { v: '03', l: 'Março' },
                  { v: '04', l: 'Abril' }, { v: '05', l: 'Maio' }, { v: '06', l: 'Junho' },
                  { v: '07', l: 'Julho' }, { v: '08', l: 'Agosto' }, { v: '09', l: 'Setembro' },
                  { v: '10', l: 'Outubro' }, { v: '11', l: 'Novembro' }, { v: '12', l: 'Dezembro' }
                ].map(m => (
                  <SelectItem key={m.v} value={m.v}>{m.l}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-full md:w-32 space-y-2">
            <Label className="text-xs uppercase text-muted-foreground font-bold">Ano</Label>
            <Select value={viewYear} onValueChange={setViewYear}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {[
                  new Date().getFullYear(),
                  new Date().getFullYear() - 1,
                  new Date().getFullYear() - 2
                ].map(y => (
                  <SelectItem key={y} value={y.toString()}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {selectedEmployee ? (
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6 print:space-y-0">
          <TabsList className="grid w-full grid-cols-2 lg:grid-cols-6 h-auto p-1 bg-muted/50 print:hidden">
            <TabsTrigger value="attendance" className="py-2">Folha Ponto</TabsTrigger>
            <TabsTrigger value="contract" className="py-2">Contrato & Escala</TabsTrigger>
            <TabsTrigger value="finance" className="py-2">Financeiro</TabsTrigger>
            <TabsTrigger value="documents" className="py-2">Documentos</TabsTrigger>
          </TabsList>

          <TabsContent value="attendance" className="space-y-6 print:space-y-0">
            <Card className="print:border-none print:shadow-none overflow-hidden border-primary/10">
              <CardHeader className="flex flex-row items-center justify-between print:hidden">
                <div>
                  <CardTitle className="text-lg">Registro de Frequência</CardTitle>
                  <CardDescription>Detalhamento diário da jornada contratada vs. realizada.</CardDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setAdjDate(new Date());
                      setAdjEndDate(new Date());
                      setAdjDirection('credit');
                      setAdjHours('');
                      setAdjNotes('');
                      setIsAdjDialogOpen(true);
                    }}
                  >
                    <Stethoscope className="mr-2 h-4 w-4" /> Lançar Atestado/Falta/Compensação
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-emerald-700 border-emerald-300 hover:bg-emerald-50 dark:text-emerald-400 dark:border-emerald-800 dark:hover:bg-emerald-950/40 font-semibold"
                    onClick={() => {
                      setPayoutDate(new Date());
                      setPayoutHours('');
                      setPayoutNotes('');
                      setIsPayoutDialogOpen(true);
                    }}
                  >
                    <DollarSign className="mr-2 h-4 w-4 text-emerald-600" /> Pagar Hora Extra (Baixa Banco)
                  </Button>
                  <Button variant="outline" size="sm" className="text-amber-600 border-amber-200 hover:bg-amber-50" onClick={() => setIsResetDialogOpen(true)}>
                    <History className="mr-2 h-4 w-4" /> Zerar Banco
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-0 sm:p-0 print:p-0">
                <div className="overflow-x-auto">
                  <Table className="print:text-[7.5pt] border-collapse border-black leading-none">
                    <TableHeader>
                      <TableRow className="bg-muted/50 print:bg-slate-100 h-8 border-b-2 border-black">
                        <TableHead className="w-28 print:w-[100px] border-r border-black pl-4 print:pl-2 font-bold text-foreground">DATA</TableHead>
                        <TableHead className="text-center font-bold text-foreground border-r border-black">ENTRADA</TableHead>
                        <TableHead className="text-center font-bold text-foreground border-r border-black">ALM. (S)</TableHead>
                        <TableHead className="text-center font-bold text-foreground border-r border-black">ALM. (R)</TableHead>
                        <TableHead className="text-center border-r border-black font-bold text-foreground">SAIDA</TableHead>
                        <TableHead className="text-center w-16 print:w-[45px] border-r border-black font-bold text-foreground">TRAB.</TableHead>
                        <TableHead className="text-center w-16 print:w-[50px] border-r border-black font-bold text-foreground">SALDO</TableHead>
                        <TableHead className="pl-4 print:pl-2 font-bold text-foreground">STATUS / OCORRÊNCIA</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {fullHistory.map((day) => {
                        const stats = calculateHours(day.records, day.date, day.adjustments);
                        const sortedRecords = [...day.records].sort((a,b) => {
                          const tA = parseAttendanceDate(a.timestamp).getTime();
                          const tB = parseAttendanceDate(b.timestamp).getTime();
                          return tA - tB;
                        });
                        const clockIn = sortedRecords[0];
                        const breakStart = sortedRecords[1];
                        const breakEnd = sortedRecords[2];
                        const clockOut = sortedRecords[3];

                        return (
                          <TableRow key={day.date.toISOString()} className={cn(stats.isWeekend && "bg-muted/30 print:bg-slate-50", "h-4 border-b border-black")}>
                            <TableCell className="font-bold border-r border-black pl-4 print:pl-2 whitespace-nowrap overflow-hidden">
                              {format(day.date, "dd/MM (eee)", { locale: ptBR })}
                            </TableCell>

                            <PunchCell record={clockIn} dayDate={day.date} type="clock_in" />
                            <PunchCell record={breakStart} dayDate={day.date} type="break_start" />
                            <PunchCell record={breakEnd} dayDate={day.date} type="break_end" />
                            <PunchCell record={clockOut} dayDate={day.date} type="clock_out" />

                            <TableCell className="text-center border-r border-black bg-muted/5 font-mono print:font-bold">{formatMinutes(stats.worked)}</TableCell>
                            <TableCell className={cn("text-center font-bold border-r border-black font-mono", stats.balance > 0 ? "text-emerald-600" : stats.balance < 0 ? "text-red-600" : "text-muted-foreground")}>
                              {stats.balance !== 0 ? formatSignedMinutes(stats.balance) : '--:--'}
                            </TableCell>
                            <TableCell className="pl-4 print:pl-2">
                              <span className={cn("text-[9px] print:text-[6.5pt] uppercase font-semibold",
                                stats.status === 'Falta' ? 'text-red-600' :
                                  stats.status.includes('Atestado') ? 'text-blue-600' :
                                    stats.status.includes('Descanso') ? 'text-muted-foreground' : 'text-foreground'
                              )}>
                                {stats.status}
                              </span>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Resumo e Assinaturas (Espaçado e Elegante) */}
                <div className="grid grid-cols-2 gap-0 border-t-2 border-black print:mt-4">
                  <div className="p-4 print:p-2 bg-muted/10 border-r-2 border-black">
                    <h3 className="font-bold text-[11px] mb-1 uppercase tracking-widest text-primary flex items-center gap-2">
                      <History className="h-4 w-4" /> Resumo Consolidado
                    </h3>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[10px] print:text-[7.5pt]">
                      <span className="text-muted-foreground">Total Horas Trabalhadas:</span>
                      <span className="font-bold text-right font-mono">{formatMinutes(monthlySummary.worked)}</span>
                      <span className="text-muted-foreground">Saldo Anterior (Carregado):</span>
                      <span className={cn("font-bold text-right font-mono", (monthlySummary.previousBalance || 0) > 0 ? "text-emerald-600" : (monthlySummary.previousBalance || 0) < 0 ? "text-red-600" : "text-muted-foreground")}>
                        {formatSignedMinutes(monthlySummary.previousBalance || 0)}
                      </span>
                      <span className="text-muted-foreground">Créditos do Mês:</span>
                      <span className="font-bold text-right text-emerald-600 font-mono">+{formatMinutes(monthlySummary.credits)}</span>
                      <span className="text-muted-foreground">Débitos do Mês:</span>
                      <span className="font-bold text-right text-red-600 font-mono">-{formatMinutes(monthlySummary.debits)}</span>
                      <div className="col-span-2 border-t border-dashed border-black mt-1 pt-1 flex justify-between items-center">
                        <span className="font-bold text-[10px]">SALDO FINAL ACUMULADO:</span>
                        <Badge className={cn("text-[10px] font-mono px-3 h-5", monthlySummary.balance >= 0 ? "bg-emerald-600" : "bg-red-600")}>
                          {formatSignedMinutes(monthlySummary.balance)}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 print:p-2 bg-primary/5">
                    <h3 className="font-bold text-[11px] mb-1 uppercase tracking-widest text-primary flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4" /> Estatísticas & Avisos
                    </h3>
                    <div className="space-y-1 text-[10px] print:text-[7.5pt]">
                      <div className="flex justify-between"><span>Faltas Injustificadas:</span><span className="font-bold text-red-600">{monthlySummary.absences} dias</span></div>
                      <div className="flex justify-between"><span>Atestados Médicos:</span><span className="font-bold text-blue-600">{monthlySummary.certificates} dias</span></div>
                      <p className="text-[7pt] text-muted-foreground mt-2 italic leading-snug border-t border-black/10 pt-1">
                        * Documento gerado eletronicamente conforme Art. 59 da CLT e Portaria 671/2021 do MTP (incluindo tolerância de 10 min).
                      </p>
                    </div>
                  </div>
                </div>

                {/* Seção de Ocorrências e Ajustes do Mês (permite auditar e excluir lançamentos errados) */}
                {monthlyAdjustments.length > 0 && (
                  <div className="mt-4 p-4 border-t border-black print:mt-2 print:p-2">
                    <h4 className="text-[10px] font-bold uppercase mb-2 flex items-center gap-2 text-primary">
                      <History className="h-3 w-3" /> Ocorrências e Ajustes do Banco no Mês ({monthlyAdjustments.length})
                    </h4>
                    <div className="space-y-1.5">
                      {monthlyAdjustments.map((adj) => (
                        <div
                          key={adj.id}
                          className="flex items-center justify-between gap-2 text-[10px] print:text-[7pt] p-2 print:p-0.5 rounded-md bg-muted/30 print:bg-transparent border border-border/60 print:border-none"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-foreground">
                              {format(adj.parsedDate, 'dd/MM/yyyy')}
                            </span>
                            <Badge variant="outline" className="text-[9px] h-4 px-1.5 uppercase">
                              {ADJUSTMENT_LABELS[adj.type] || adj.type}
                            </Badge>
                            {adj.minutes !== 0 && (
                              <span className={cn("font-mono font-bold", adj.minutes > 0 ? "text-emerald-600" : "text-red-600")}>
                                {formatSignedMinutes(adj.minutes)}
                              </span>
                            )}
                            {adj.description && (
                              <span className="text-muted-foreground italic">— {adj.description}</span>
                            )}
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-destructive hover:bg-destructive/10 shrink-0 print:hidden"
                            title="Remover esta ocorrência"
                            onClick={() => handleDeleteAdjustment(adj.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Seção de Notas Explicativas Refinada (Visível na tela e na impressão) */}
                {justifiedPunches.length > 0 && (
                  <div className="mt-4 p-4 border-t border-black print:mt-2 print:p-2">
                    <h4 className="text-[10px] font-bold uppercase mb-2 flex items-center gap-2 text-primary">
                      <MessageSquare className="h-3 w-3" /> Observações e Justificativas de Ajustes
                    </h4>
                    <div className="grid grid-cols-1 gap-1">
                      {justifiedPunches.map((jp, i) => (
                        <p key={i} className="text-[9px] print:text-[7pt] text-muted-foreground italic leading-tight">
                          <span className="font-bold text-primary">*</span> {format(jp.date, 'dd/MM')} - {ATTENDANCE_LABELS[jp.type]} às {jp.time}: {jp.notes}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                <div className="hidden print:grid grid-cols-2 gap-12 mt-8 text-center text-[8pt]">
                  <div className="space-y-1">
                    <div className="border-t border-black pt-1">
                      <p className="font-bold uppercase">{selectedEmployee?.fullName.toUpperCase()}</p>
                      <p className="text-[7pt] text-muted-foreground uppercase tracking-widest">Assinatura do Colaborador</p>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="border-t border-black pt-1">
                      <p className="font-bold uppercase">ETHERA LONGEVIDADE - RH</p>
                      <p className="text-[7pt] text-muted-foreground uppercase tracking-widest">Carimbo e Assinatura da Empresa</p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="contract" className="space-y-6 print:hidden">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <Card className="lg:col-span-2 border-primary/10">
                <CardHeader><CardTitle className="text-md flex items-center gap-2"><FileText className="h-4 w-4 text-primary" /> Dados Contratuais & CLT</CardTitle></CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>Matrícula Interna</Label><Input value={formData.registrationNumber || ''} onChange={e => handleUpdateField('registrationNumber', e.target.value)} placeholder="0000" /></div>
                  <div className="space-y-2"><Label>PIS / PASEP</Label><Input value={formData.pisPasep || ''} onChange={e => handleUpdateField('pisPasep', e.target.value)} placeholder="000.00000.00-0" /></div>
                  <div className="space-y-2"><Label>CTPS (Nº e Série)</Label><Input value={formData.ctps || ''} onChange={e => handleUpdateField('ctps', e.target.value)} placeholder="000000 / 000-0" /></div>
                  <div className="space-y-2"><Label>Telefone</Label><Input value={formData.phone || ''} onChange={e => handleUpdateField('phone', e.target.value)} placeholder="(00) 00000-0000" /></div>
                  <div className="space-y-2">
                    <Label>Fim da Experiência</Label>
                    <Popover modal>
                      <PopoverTrigger asChild><Button variant="outline" className={cn("w-full justify-start text-left font-normal", !formData.experienceEndDate && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{formData.experienceEndDate ? format(formData.experienceEndDate instanceof Timestamp ? formData.experienceEndDate.toDate() : new Date(formData.experienceEndDate), "dd/MM/yyyy") : <span>Selecionar data</span>}</Button></PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={formData.experienceEndDate instanceof Timestamp ? formData.experienceEndDate.toDate() : (formData.experienceEndDate ? new Date(formData.experienceEndDate) : undefined)} onSelect={d => handleUpdateField('experienceEndDate', d ? Timestamp.fromDate(d) : null)} initialFocus locale={ptBR} /></PopoverContent>
                    </Popover>
                  </div>
                  <div className="space-y-2">
                    <Label>Vencimento de Férias</Label>
                    <Popover modal>
                      <PopoverTrigger asChild><Button variant="outline" className={cn("w-full justify-start text-left font-normal", !formData.vacationExpirationDate && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{formData.vacationExpirationDate ? format(formData.vacationExpirationDate instanceof Timestamp ? formData.vacationExpirationDate.toDate() : new Date(formData.vacationExpirationDate), "dd/MM/yyyy") : <span>Selecionar data</span>}</Button></PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={formData.vacationExpirationDate instanceof Timestamp ? formData.vacationExpirationDate.toDate() : (formData.vacationExpirationDate ? new Date(formData.vacationExpirationDate) : undefined)} onSelect={d => handleUpdateField('vacationExpirationDate', d ? Timestamp.fromDate(d) : null)} initialFocus locale={ptBR} /></PopoverContent>
                    </Popover>
                  </div>
                </CardContent>
              </Card>
              <Card className="lg:col-span-1 border-primary/10">
                <CardHeader><CardTitle className="text-md flex items-center gap-2"><History className="h-4 w-4 text-primary" /> Escala Contratada</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label>Modelo de Escala</Label>
                    <Select value={formData.workSchedule?.type} onValueChange={(v: WorkScheduleType) => handleUpdateField('workSchedule', DEFAULT_SCHEDULES[v])}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="5x2">5x2 (Seg a Sex)</SelectItem>
                        <SelectItem value="6x1">6x1 (Sábado Parcial)</SelectItem>
                        <SelectItem value="12x36">12x36 (Plantão)</SelectItem>
                        <SelectItem value="custom">Personalizada</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {formData.workSchedule && (
                    <div className="space-y-4 pt-4 border-t">
                      <Label className="text-xs font-bold uppercase text-primary">Configuração Rápida (Jornada Padrão)</Label>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label className="text-[10px]">Entrada</Label>
                          <Input 
                            type="time" 
                            className="h-8 text-xs" 
                            defaultValue={Object.values(formData.workSchedule.days).find(d => d.workDay)?.start || '08:00'}
                            onBlur={(e) => {
                              const start = e.target.value;
                              const current = Object.values(formData.workSchedule!.days).find(d => d.workDay);
                              handleQuickApplySchedule(start, current?.end || '18:00', current?.lunchStart || '12:00', current?.lunchEnd || '13:00');
                            }}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px]">Saída</Label>
                          <Input 
                            type="time" 
                            className="h-8 text-xs" 
                            defaultValue={Object.values(formData.workSchedule.days).find(d => d.workDay)?.end || '18:00'}
                            onBlur={(e) => {
                              const end = e.target.value;
                              const current = Object.values(formData.workSchedule!.days).find(d => d.workDay);
                              handleQuickApplySchedule(current?.start || '08:00', end, current?.lunchStart || '12:00', current?.lunchEnd || '13:00');
                            }}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px]">Início Almoço</Label>
                          <Input 
                            type="time" 
                            className="h-8 text-xs" 
                            defaultValue={Object.values(formData.workSchedule.days).find(d => d.workDay)?.lunchStart || '12:00'}
                            onBlur={(e) => {
                              const lStart = e.target.value;
                              const current = Object.values(formData.workSchedule!.days).find(d => d.workDay);
                              handleQuickApplySchedule(current?.start || '08:00', current?.end || '18:00', lStart, current?.lunchEnd || '13:00');
                            }}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px]">Fim Almoço</Label>
                          <Input 
                            type="time" 
                            className="h-8 text-xs" 
                            defaultValue={Object.values(formData.workSchedule.days).find(d => d.workDay)?.lunchEnd || '13:00'}
                            onBlur={(e) => {
                              const lEnd = e.target.value;
                              const current = Object.values(formData.workSchedule!.days).find(d => d.workDay);
                              handleQuickApplySchedule(current?.start || '08:00', current?.end || '18:00', current?.lunchStart || '12:00', lEnd);
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2"><Label>Regime de Contratação</Label><Select value={formData.regimeType} onValueChange={v => handleUpdateField('regimeType', v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="CLT">CLT (Consolidado)</SelectItem><SelectItem value="PJ">PJ (Prestador)</SelectItem><SelectItem value="intern">Estagiário</SelectItem></SelectContent></Select></div>
                </CardContent>
              </Card>

              {formData.workSchedule && (
                <Card className="lg:col-span-3 border-primary/10">
                  <CardHeader><CardTitle className="text-md flex items-center gap-2"><History className="h-4 w-4 text-primary" /> Detalhamento da Escala por Dia</CardTitle></CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                      {[1, 2, 3, 4, 5, 6, 0].map((dayNum) => {
                        const dayConfig = formData.workSchedule?.days[dayNum] || { workDay: false, start: '', end: '', lunchStart: '', lunchEnd: '' };
                        const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
                        return (
                          <div key={dayNum} className={cn("p-3 border rounded-lg space-y-3 transition-colors", dayConfig.workDay ? "border-primary/30 bg-primary/5" : "bg-muted/20 opacity-60")}>
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-sm">{dayNames[dayNum]}</span>
                              <Switch 
                                checked={dayConfig.workDay} 
                                onCheckedChange={(checked) => handleUpdateScheduleDay(dayNum, { workDay: checked })}
                              />
                            </div>
                            {dayConfig.workDay && (
                              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-primary/10">
                                <div className="space-y-1">
                                  <Label className="text-[10px]">Entrada</Label>
                                  <Input type="time" className="h-7 text-[10px]" value={dayConfig.start} onChange={e => handleUpdateScheduleDay(dayNum, { start: e.target.value })} />
                                </div>
                                <div className="space-y-1">
                                  <Label className="text-[10px]">Saída</Label>
                                  <Input type="time" className="h-7 text-[10px]" value={dayConfig.end} onChange={e => handleUpdateScheduleDay(dayNum, { end: e.target.value })} />
                                </div>
                                <div className="space-y-1">
                                  <Label className="text-[10px]">Alm. (S)</Label>
                                  <Input type="time" className="h-7 text-[10px]" value={dayConfig.lunchStart} onChange={e => handleUpdateScheduleDay(dayNum, { lunchStart: e.target.value })} />
                                </div>
                                <div className="space-y-1">
                                  <Label className="text-[10px]">Alm. (R)</Label>
                                  <Input type="time" className="h-7 text-[10px]" value={dayConfig.lunchEnd} onChange={e => handleUpdateScheduleDay(dayNum, { lunchEnd: e.target.value })} />
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          </TabsContent>

          <TabsContent value="finance" className="space-y-6 print:hidden">
            <Card className="border-primary/10">
              <CardHeader className="flex flex-row items-center justify-between"><div><CardTitle className="text-lg">Verbas e Descontos</CardTitle></div></CardHeader>
              <CardContent className="space-y-4">
                {formData.discounts?.map((disc, idx) => (
                  <div key={disc.id} className="flex items-end gap-4 border p-4 rounded-lg bg-card group hover:border-primary/30 transition-colors">
                    <div className="flex-1 space-y-2"><Label>Descrição</Label><Input value={disc.name} onChange={e => { const newDiscounts = [...(formData.discounts || [])]; newDiscounts[idx].name = e.target.value; handleUpdateField('discounts', newDiscounts); }} /></div>
                    <div className="w-32 space-y-2"><Label>Percentual (%)</Label><Input type="number" value={disc.percentage} onChange={e => { const newDiscounts = [...(formData.discounts || [])]; newDiscounts[idx].percentage = Number(e.target.value); handleUpdateField('discounts', newDiscounts); }} /></div>
                    <Button variant="ghost" size="icon" className="text-destructive opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => handleUpdateField('discounts', formData.discounts?.filter(d => d.id !== disc.id))}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="documents" className="space-y-6 print:hidden">
            <Card className="border-primary/10">
              <CardHeader className="flex flex-row items-center justify-between"><div><CardTitle className="text-md">Documentos</CardTitle></div><div className="relative"><Input type="file" className="hidden" id="doc-upload-hr" onChange={handleFileUpload} disabled={isUploading} /><Button variant="outline" size="sm" asChild disabled={isUploading}><label htmlFor="doc-upload-hr" className="cursor-pointer">{isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />} Anexar</label></Button></div></CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {formData.documents?.map((doc) => (
                  <div key={doc.id} className="flex items-center justify-between p-4 border rounded-xl group hover:border-primary/50 bg-card transition-all">
                    <div className="flex items-center gap-3 overflow-hidden"><FileText className="h-6 w-6 text-primary shrink-0" /><div className="flex flex-col overflow-hidden"><span className="text-sm font-bold truncate">{doc.name}</span><span className="text-[10px] text-muted-foreground">Enviado em {doc.uploadedAt ? format(doc.uploadedAt.toDate(), 'dd/MM/yy') : '--'}</span></div></div>
                    <Button variant="ghost" size="icon" className="h-9 w-9 text-primary" asChild><Link href={doc.url} target="_blank"><Download className="h-4 w-4" /></Link></Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      ) : (
        <div className="flex h-96 flex-col items-center justify-center rounded-2xl border-2 border-dashed bg-muted/5 print:hidden">
          <UserCheck className="h-12 w-12 text-primary/20 mb-4" />
          <p className="text-muted-foreground font-semibold text-lg text-center px-8">Selecione um colaborador acima para visualizar a ficha e o espelho de ponto.</p>
        </div>
      )}
    </div>
  );
}

export default function HRTimesheetPage() {
  return (
    <AppLayout>
      <Suspense fallback={<div className="flex h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>}>
        <HRTimesheetContent />
      </Suspense>
    </AppLayout>
  );
}
