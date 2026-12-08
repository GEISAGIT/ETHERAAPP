import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Clock,
  User,
  Phone,
  Trash2,
  CheckCircle2,
  Loader2,
  UserCheck,
  Play,
  XCircle,
  AlertTriangle,
  Stethoscope,
  DollarSign,
  HandCoins,
  Save,
} from 'lucide-react';
import {
  useFirestore,
  useUser,
  useCollection,
  useMemoFirebase,
  updateDocumentNonBlocking,
  deleteDocumentNonBlocking,
  addDocumentNonBlocking,
} from '@/firebase';
import {
  doc,
  serverTimestamp,
  collection,
  Timestamp,
  query,
  orderBy,
  updateDoc,
  deleteField,
} from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type { Appointment, AppointmentStatus, Professional } from '@/lib/types';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { syncPayoutsForAppointment } from '@/lib/payout-utils';
import { formatCurrencyBRL } from '@/lib/recurring-utils';

interface AppointmentDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment: Appointment;
}

const STATUS_OPTIONS: { value: AppointmentStatus; label: string; icon: any }[] = [
  { value: 'scheduled', label: 'Agendado', icon: Clock },
  { value: 'confirmed', label: 'Confirmado', icon: CheckCircle2 },
  { value: 'arrived', label: 'Chegou na Clínica', icon: UserCheck },
  { value: 'in_progress', label: 'Em Atendimento', icon: Play },
  { value: 'finished', label: 'Finalizado', icon: CheckCircle2 },
  { value: 'cancelled', label: 'Cancelado', icon: XCircle },
  { value: 'no_show', label: 'Faltou', icon: AlertTriangle },
];

export function AppointmentDetailsDialog({
  open,
  onOpenChange,
  appointment,
}: AppointmentDetailsDialogProps) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { user } = useUser();
  const [isUpdating, setIsUpdating] = useState(false);
  const [currentStatus, setCurrentStatus] = useState<AppointmentStatus>(appointment.status);

  // Campos de repasse / comissão vinculados ao agendamento
  const [serviceValueInput, setServiceValueInput] = useState<string>('');
  const [sellerId, setSellerId] = useState<string>('none');
  const [isSavingCommissionInfo, setIsSavingCommissionInfo] = useState(false);

  // Quick Payment state
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState<string>('150.00');
  const [paymentMethod, setPaymentMethod] = useState<string>('pix');
  const [paymentCategory, setPaymentCategory] = useState<string>('Consultas');
  const [isSavingPayment, setIsSavingPayment] = useState(false);

  const professionalsQuery = useMemoFirebase(() => {
    if (!firestore || !open) return null;
    return query(collection(firestore, 'professionals'), orderBy('fullName', 'asc'));
  }, [firestore, open]);

  const { data: professionals } = useCollection<Professional>(professionalsQuery);

  useEffect(() => {
    if (appointment) {
      setCurrentStatus(appointment.status);
      setServiceValueInput(
        appointment.serviceValue !== undefined && appointment.serviceValue > 0
          ? String(appointment.serviceValue)
          : ''
      );
      setSellerId(appointment.sellerProfessionalId || 'none');
      setPaymentAmount(
        appointment.serviceValue !== undefined && appointment.serviceValue > 0
          ? String(appointment.serviceValue)
          : '150.00'
      );
    }
  }, [appointment]);

  const buildUpdatedAppointment = (
    statusOverride?: AppointmentStatus,
    amountOverride?: number
  ): Appointment => {
    const parsedVal =
      amountOverride !== undefined
        ? amountOverride
        : serviceValueInput
          ? parseFloat(serviceValueInput.replace(',', '.'))
          : appointment.serviceValue;
    const sellerProf =
      sellerId && sellerId !== 'none'
        ? professionals?.find((p) => p.id === sellerId)
        : undefined;

    return {
      ...appointment,
      status: statusOverride ?? currentStatus,
      serviceValue:
        parsedVal !== undefined && !Number.isNaN(parsedVal) && parsedVal > 0 ? parsedVal : undefined,
      sellerProfessionalId: sellerId !== 'none' ? sellerId : undefined,
      sellerProfessionalName:
        sellerId !== 'none'
          ? sellerProf?.fullName || appointment.sellerProfessionalName
          : undefined,
    };
  };

  const handleStatusChange = async (newStatus: AppointmentStatus) => {
    if (!firestore) return;
    setCurrentStatus(newStatus);
    setIsUpdating(true);
    try {
      await updateDoc(doc(firestore, 'appointments', appointment.id), {
        status: newStatus,
        updatedAt: serverTimestamp(),
      });

      if (user) {
        const updatedApp = buildUpdatedAppointment(newStatus);
        const syncRes = await syncPayoutsForAppointment({
          firestore,
          appointment: updatedApp,
          currentUser: user,
        });

        if (newStatus === 'finished' && syncRes.createdOrUpdated > 0) {
          toast({
            title: 'Atendimento Finalizado & Repasse Vinculado!',
            description: `Serviço de ${appointment.patientName} concluído e registrado no extrato do profissional.`,
          });
          return;
        }
      }

      toast({
        title: 'Status Atualizado',
        description: `O agendamento agora está como: ${STATUS_OPTIONS.find((o) => o.value === newStatus)?.label || newStatus}`,
      });
    } catch (err) {
      console.error('Erro ao atualizar status do agendamento:', err);
      toast({
        variant: 'destructive',
        title: 'Erro ao atualizar status',
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSaveCommissionInfo = async () => {
    if (!firestore || !user) return;
    setIsSavingCommissionInfo(true);
    try {
      const parsedVal = serviceValueInput
        ? parseFloat(serviceValueInput.replace(',', '.'))
        : NaN;
      const validAmount = !Number.isNaN(parsedVal) && parsedVal > 0 ? parsedVal : undefined;
      const sellerProf =
        sellerId && sellerId !== 'none'
          ? professionals?.find((p) => p.id === sellerId)
          : undefined;

      const updatePayload: Record<string, any> = {
        updatedAt: serverTimestamp(),
      };

      if (validAmount !== undefined) {
        updatePayload.serviceValue = validAmount;
      } else {
        updatePayload.serviceValue = deleteField();
      }

      if (sellerId && sellerId !== 'none') {
        updatePayload.sellerProfessionalId = sellerId;
        updatePayload.sellerProfessionalName =
          sellerProf?.fullName || appointment.sellerProfessionalName || 'Vendedor';
      } else {
        updatePayload.sellerProfessionalId = deleteField();
        updatePayload.sellerProfessionalName = deleteField();
      }

      await updateDoc(doc(firestore, 'appointments', appointment.id), updatePayload);

      if (validAmount !== undefined) {
        setPaymentAmount(String(validAmount));
      }

      // Se o atendimento já está finalizado, atualiza os repasses imediatamente
      if (currentStatus === 'finished') {
        const updatedApp = buildUpdatedAppointment('finished', validAmount ?? 0);
        await syncPayoutsForAppointment({
          firestore,
          appointment: updatedApp,
          currentUser: user,
        });
      }

      toast({
        title: 'Vínculo Financeiro Salvo!',
        description:
          currentStatus === 'finished'
            ? 'Valor, vendedor e repasses pendentes foram atualizados.'
            : 'Valor e vendedor salvos. O repasse será vinculado quando o atendimento for finalizado.',
      });
    } catch (err) {
      console.error('Erro ao salvar dados de comissão:', err);
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar vínculo',
      });
    } finally {
      setIsSavingCommissionInfo(false);
    }
  };

  const handleCheckIn = () => {
    void handleStatusChange('arrived');
  };

  const handleStartService = () => {
    void handleStatusChange('in_progress');
  };

  const handleCheckout = () => {
    void handleStatusChange('finished');
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !user) return;
    const amountNum = parseFloat(paymentAmount.replace(',', '.'));
    if (isNaN(amountNum) || amountNum <= 0) {
      toast({
        variant: 'destructive',
        title: 'Valor Inválido',
        description: 'Informe um valor positivo.',
      });
      return;
    }

    setIsSavingPayment(true);
    try {
      addDocumentNonBlocking(collection(firestore, 'incomes'), {
        date: Timestamp.fromDate(new Date()),
        description: `Pagamento - ${appointment.serviceName} (${appointment.patientName})`,
        amount: amountNum,
        category: paymentCategory,
        paymentMethod: paymentMethod,
        patientId: appointment.patientId,
        patientName: appointment.patientName,
        appointmentId: appointment.id,
        userId: user.uid,
        createdByName: user.displayName || 'Usuário Desconhecido',
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });

      // Atualiza o valor do serviço no agendamento e sincroniza repasses se já estiver finalizado
      try {
        await updateDoc(doc(firestore, 'appointments', appointment.id), {
          serviceValue: amountNum,
          updatedAt: serverTimestamp(),
        });
        setServiceValueInput(String(amountNum));

        if (currentStatus === 'finished') {
          const updatedApp = buildUpdatedAppointment('finished', amountNum);
          await syncPayoutsForAppointment({
            firestore,
            appointment: updatedApp,
            currentUser: user,
            serviceAmountOverride: amountNum,
          });
        }
      } catch (syncErr) {
        console.warn('Receita salva, mas não foi possível sincronizar repasse:', syncErr);
      }

      toast({
        title: 'Pagamento Registrado',
        description: `Receita de ${formatCurrencyBRL(amountNum)} salva no financeiro.`,
      });
      setIsPaymentOpen(false);
    } catch (error) {
      toast({ variant: 'destructive', title: 'Erro ao registrar pagamento' });
    } finally {
      setIsSavingPayment(false);
    }
  };

  const handleDelete = () => {
    if (!firestore || !confirm('Deseja realmente excluir este agendamento?')) return;
    deleteDocumentNonBlocking(doc(firestore, 'appointments', appointment.id));
    toast({ title: 'Agendamento Excluído' });
    onOpenChange(false);
  };

  const activeProfessionals = (professionals || []).filter((p) => p.status === 'active');

  return (
    <>
      {/* Sub-diálogo de Lançamento Financeiro / Pagamento */}
      <Dialog open={isPaymentOpen} onOpenChange={setIsPaymentOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-headline flex items-center gap-2 text-emerald-600">
              <DollarSign className="h-5 w-5" />
              Registrar Pagamento
            </DialogTitle>
            <DialogDescription>
              Recebimento de {appointment.patientName} por {appointment.serviceName}.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSavePayment} className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Valor a Cobrar (R$)</Label>
              <Input
                type="number"
                step="0.01"
                placeholder="150,00"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label>Forma de Pagamento</Label>
              <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Selecione..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pix">Pix</SelectItem>
                  <SelectItem value="credit_card">Cartão de Crédito</SelectItem>
                  <SelectItem value="debit_card">Cartão de Débito</SelectItem>
                  <SelectItem value="cash">Dinheiro em Espécie</SelectItem>
                  <SelectItem value="insurance">Faturamento Convênio</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Categoria da Receita</Label>
              <Select value={paymentCategory} onValueChange={setPaymentCategory}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Selecione..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Consultas">Consultas</SelectItem>
                  <SelectItem value="Procedimentos">Procedimentos</SelectItem>
                  <SelectItem value="Exames">Exames</SelectItem>
                  <SelectItem value="Outros">Outros</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" onClick={() => setIsPaymentOpen(false)}>
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isSavingPayment}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {isSavingPayment && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Confirmar Recebimento
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Diálogo Principal de Detalhes do Agendamento */}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-headline flex items-center gap-2">
              <Stethoscope className="h-5 w-5 text-primary" />
              Detalhes do Agendamento
            </DialogTitle>
            <DialogDescription>Gerencie o atendimento, comissões e o fluxo financeiro.</DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-2">
            {/* Header Card */}
            <div className="bg-muted/30 p-4 rounded-xl border border-primary/10">
              <div className="flex justify-between items-start mb-3">
                <div>
                  <h3 className="text-lg font-bold leading-tight">{appointment.patientName}</h3>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground mt-1">
                    <Phone className="h-3.5 w-3.5" />
                    {appointment.patientPhone || 'Telefone não informado'}
                  </div>
                </div>
                <Badge variant="outline" className="font-bold uppercase tracking-tight">
                  {STATUS_OPTIONS.find((o) => o.value === currentStatus)?.label || currentStatus}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-3 border-t">
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase text-muted-foreground">
                    Profissional (Atendimento)
                  </span>
                  <p className="text-sm font-medium flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5 text-primary" /> {appointment.professionalName}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase text-muted-foreground">
                    Serviço
                  </span>
                  <p className="text-sm font-medium truncate">{appointment.serviceName}</p>
                </div>
              </div>
            </div>

            {/* Ações Rápidas de Atendimento & Check-in */}
            <div className="space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-1">
                Ações Rápidas do Atendimento
              </span>
              <div className="grid grid-cols-1 gap-2">
                {(currentStatus === 'scheduled' || currentStatus === 'confirmed') && (
                  <Button
                    type="button"
                    disabled={isUpdating}
                    onClick={handleCheckIn}
                    className="w-full bg-cyan-600 hover:bg-cyan-700 text-white font-bold h-10 shadow-sm"
                  >
                    <UserCheck className="mr-2 h-4 w-4" />
                    ✓ Realizar Check-in (Paciente Chegou)
                  </Button>
                )}

                {currentStatus === 'arrived' && (
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      disabled={isUpdating}
                      onClick={handleStartService}
                      className="bg-amber-600 hover:bg-amber-700 text-white font-bold h-10 shadow-sm"
                    >
                      <Play className="mr-2 h-4 w-4" />
                      Iniciar Atendimento
                    </Button>
                    <Button
                      type="button"
                      onClick={() => setIsPaymentOpen(true)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-10 shadow-sm"
                    >
                      <DollarSign className="mr-2 h-4 w-4" />
                      Cobrar / Pagamento
                    </Button>
                  </div>
                )}

                {currentStatus === 'in_progress' && (
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      disabled={isUpdating}
                      onClick={handleCheckout}
                      className="bg-slate-800 hover:bg-slate-900 text-white font-bold h-10 shadow-sm"
                    >
                      <CheckCircle2 className="mr-2 h-4 w-4" />
                      Finalizar (Checkout)
                    </Button>
                    <Button
                      type="button"
                      onClick={() => setIsPaymentOpen(true)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-10 shadow-sm"
                    >
                      <DollarSign className="mr-2 h-4 w-4" />
                      Cobrar / Pagamento
                    </Button>
                  </div>
                )}

                {currentStatus === 'finished' && (
                  <Button
                    type="button"
                    onClick={() => setIsPaymentOpen(true)}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-10 shadow-sm"
                  >
                    <DollarSign className="mr-2 h-4 w-4" />
                    Registrar Pagamento / Receita
                  </Button>
                )}
              </div>
            </div>

            {/* Vínculo de Valor e Vendedor (Comissão / Repasse) */}
            <div className="rounded-lg border bg-muted/20 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <HandCoins className="h-3.5 w-3.5 text-primary" />
                  Repasse &amp; Comissão por Venda
                </span>
                {currentStatus === 'finished' ? (
                  <Badge
                    variant="secondary"
                    className="bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 text-[10px]"
                  >
                    Serviço Realizado
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px]">
                    Vincula ao Finalizar
                  </Badge>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Valor do Serviço (R$)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Ex: 250,00"
                    value={serviceValueInput}
                    onChange={(e) => setServiceValueInput(e.target.value)}
                    className="h-9 bg-background"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Vendedor / Fechou a Venda (Opcional)</Label>
                  <Select value={sellerId} onValueChange={setSellerId}>
                    <SelectTrigger className="h-9 bg-background">
                      <SelectValue placeholder="Nenhum" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Nenhum (sem comissão de venda)</SelectItem>
                      {activeProfessionals.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.fullName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={isSavingCommissionInfo}
                  onClick={handleSaveCommissionInfo}
                  className="h-8 text-xs gap-1.5"
                >
                  {isSavingCommissionInfo ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Salvar Valor / Vendedor
                </Button>
              </div>
            </div>

            {/* Horário */}
            <div className="flex items-center justify-center gap-8 py-1">
              <div className="text-center">
                <span className="text-[10px] font-bold uppercase text-muted-foreground">Data</span>
                <div className="text-lg font-bold">
                  {format(appointment.startTime.toDate(), 'dd/MM/yyyy')}
                </div>
              </div>
              <div className="h-8 w-px bg-border" />
              <div className="text-center">
                <span className="text-[10px] font-bold uppercase text-muted-foreground">
                  Horário
                </span>
                <div className="text-lg font-bold text-primary">
                  {format(appointment.startTime.toDate(), 'HH:mm')} -{' '}
                  {format(appointment.endTime.toDate(), 'HH:mm')}
                </div>
              </div>
            </div>

            {/* Seletor de Status */}
            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase text-muted-foreground px-1">
                Alterar Situação Manualmente
              </label>
              <Select
                onValueChange={(v: AppointmentStatus) => void handleStatusChange(v)}
                value={currentStatus}
                disabled={isUpdating}
              >
                <SelectTrigger className="w-full h-10">
                  <SelectValue placeholder="Selecione o status" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      <div className="flex items-center gap-2">
                        <opt.icon className="h-4 w-4 opacity-70" />
                        {opt.label}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Notas */}
            {appointment.notes && (
              <div className="space-y-1 bg-amber-50 dark:bg-amber-950/20 p-3 rounded-lg border border-amber-200/50">
                <span className="text-[10px] font-bold uppercase text-amber-700">Observações</span>
                <p className="text-xs italic leading-relaxed text-amber-900 dark:text-amber-300">
                  &ldquo;{appointment.notes}&rdquo;
                </p>
              </div>
            )}
          </div>

          <DialogFooter className="sm:justify-between flex-row gap-2">
            <Button
              variant="ghost"
              className="text-destructive hover:bg-destructive/10"
              onClick={handleDelete}
            >
              <Trash2 className="h-4 w-4 mr-2" /> Excluir
            </Button>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
