'use client';

import { useState, useMemo } from 'react';
import type { Appointment, Consultation, UserProfile, Patient } from '@/lib/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  Users, 
  Stethoscope, 
  History, 
  Search, 
  Play, 
  CheckCircle2, 
  Clock, 
  UserPlus,
  ClipboardList,
  FileText,
  AlertTriangle,
  Edit,
  DollarSign,
  Loader2
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { useFirestore, useUser, updateDocumentNonBlocking, addDocumentNonBlocking } from '@/firebase';
import { doc, serverTimestamp, collection, Timestamp, updateDoc } from 'firebase/firestore';
import { syncPayoutsForAppointment } from '@/lib/payout-utils';
import { useToast } from '@/hooks/use-toast';
import { AnamnesisForm } from './anamnesis-form';

function formatTimeSafe(dateVal: any): string {
  if (!dateVal) return '-';
  try {
    if (typeof dateVal?.toDate === 'function') {
      const d = dateVal.toDate();
      if (!isNaN(d.getTime())) return format(d, 'HH:mm');
    }
    if (dateVal?.seconds !== undefined) {
      const d = new Date(dateVal.seconds * 1000);
      if (!isNaN(d.getTime())) return format(d, 'HH:mm');
    }
    const d = new Date(dateVal);
    if (!isNaN(d.getTime())) return format(d, 'HH:mm');
    return '-';
  } catch {
    return '-';
  }
}
import { PatientClinicalRecord } from './patient-clinical-record';
import { AddPatientDialog } from '@/components/patients/add-patient-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';

interface ConsultationClientProps {
  appointments: Appointment[];
  consultations: Consultation[];
  patients?: Patient[];
  userProfile: UserProfile | null | undefined;
}

export function ConsultationClient({ appointments, consultations, patients = [], userProfile }: ConsultationClientProps) {
  const [activeTab, setActiveTab] = useState('waiting');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
  const [viewingPatientId, setViewingPatientId] = useState<string | null>(null);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [isEditPatientOpen, setIsEditPatientOpen] = useState(false);
  
  // Payment modal state
  const [paymentAppointment, setPaymentAppointment] = useState<Appointment | null>(null);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState<string>('150.00');
  const [paymentMethod, setPaymentMethod] = useState<string>('pix');
  const [paymentCategory, setPaymentCategory] = useState<string>('Consultas');
  const [isSavingPayment, setIsSavingPayment] = useState(false);

  // Walk-in consultation modal state
  const [isWalkinOpen, setIsWalkinOpen] = useState(false);
  const [walkinPatientId, setWalkinPatientId] = useState('');
  const [walkinServiceName, setWalkinServiceName] = useState('Consulta Clínica');
  const [walkinNotes, setWalkinNotes] = useState('');

  // History search & detail modal state
  const [historySearch, setHistorySearch] = useState('');
  const [viewingConsultation, setViewingConsultation] = useState<Consultation | null>(null);

  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const handleOpenPayment = (app: Appointment) => {
    setPaymentAppointment(app);
    setIsPaymentOpen(true);
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !user || !paymentAppointment) return;
    const amountNum = parseFloat(paymentAmount.replace(',', '.'));
    if (isNaN(amountNum) || amountNum <= 0) {
      toast({ variant: 'destructive', title: 'Valor Inválido', description: 'Informe um valor positivo.' });
      return;
    }

    setIsSavingPayment(true);
    try {
      addDocumentNonBlocking(collection(firestore, 'incomes'), {
        date: Timestamp.fromDate(new Date()),
        description: `Pagamento - ${paymentAppointment.serviceName} (${paymentAppointment.patientName})`,
        amount: amountNum,
        category: paymentCategory,
        paymentMethod: paymentMethod,
        patientId: paymentAppointment.patientId,
        patientName: paymentAppointment.patientName,
        appointmentId: paymentAppointment.id,
        userId: user.uid,
        createdByName: user.displayName || 'Usuário Desconhecido',
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });

      if (paymentAppointment.id && !paymentAppointment.id.startsWith('walkin-')) {
        try {
          await updateDoc(doc(firestore, 'appointments', paymentAppointment.id), {
            serviceValue: amountNum,
            updatedAt: serverTimestamp(),
          });
          if (paymentAppointment.status === 'finished') {
            await syncPayoutsForAppointment({
              firestore,
              appointment: { ...paymentAppointment, serviceValue: amountNum },
              currentUser: user,
              serviceAmountOverride: amountNum,
            });
          }
        } catch (syncErr) {
          console.warn('Não foi possível sincronizar repasse ao cobrar:', syncErr);
        }
      }

      toast({ title: 'Pagamento Registrado!', description: `Receita de R$ ${amountNum.toFixed(2)} salva no financeiro.` });
      setIsPaymentOpen(false);
      setPaymentAppointment(null);
    } catch (error) {
      toast({ variant: 'destructive', title: 'Erro ao registrar pagamento' });
    } finally {
      setIsSavingPayment(false);
    }
  };

  const patientsMap = useMemo(() => {
    const map = new Map<string, Patient>();
    patients.forEach(p => map.set(p.id, p));
    return map;
  }, [patients]);

  const waitingPatients = useMemo(() => {
    return appointments.filter(a => a.status === 'scheduled' || a.status === 'confirmed' || a.status === 'arrived');
  }, [appointments]);

  const inProgressPatients = useMemo(() => {
    return appointments.filter(a => a.status === 'in_progress');
  }, [appointments]);

  const sortedConsultations = useMemo(() => {
    return [...consultations].sort((a, b) => {
      const timeA = a.date?.toMillis ? a.date.toMillis() : (a.date?.seconds ? a.date.seconds * 1000 : (a.date ? new Date(a.date as any).getTime() : 0));
      const timeB = b.date?.toMillis ? b.date.toMillis() : (b.date?.seconds ? b.date.seconds * 1000 : (b.date ? new Date(b.date as any).getTime() : 0));
      return timeB - timeA;
    });
  }, [consultations]);

  const filteredConsultations = useMemo(() => {
    if (!historySearch.trim()) return sortedConsultations;
    const term = historySearch.toLowerCase();
    return sortedConsultations.filter(c => 
      c.patientName?.toLowerCase().includes(term) ||
      c.professionalName?.toLowerCase().includes(term) ||
      c.diagnosis?.toLowerCase().includes(term)
    );
  }, [sortedConsultations, historySearch]);

  const handleCheckIn = (appointmentId: string) => {
    if (!firestore) return;
    updateDocumentNonBlocking(doc(firestore, 'appointments', appointmentId), {
      status: 'arrived',
      updatedAt: serverTimestamp()
    });
    toast({ title: 'Check-in Realizado', description: 'Paciente marcado como presente.' });
  };

  const handleStartConsultation = (appointment: Appointment) => {
    if (!firestore) return;
    updateDocumentNonBlocking(doc(firestore, 'appointments', appointment.id), {
      status: 'in_progress',
      updatedAt: serverTimestamp()
    });
    setSelectedAppointment(appointment);
    setActiveTab('active-call');
    toast({ title: 'Atendimento Iniciado', description: `Iniciando consulta para ${appointment.patientName}.` });
  };

  const handleStartWalkinConsultation = () => {
    if (!walkinPatientId) {
      toast({ variant: 'destructive', title: 'Selecione o Paciente', description: 'Escolha um paciente cadastrado para iniciar o atendimento.' });
      return;
    }
    const pat = patients.find(p => p.id === walkinPatientId);
    if (!pat) return;

    const pseudoAppointment: Appointment = {
      id: `walkin-${Date.now()}`,
      patientId: pat.id,
      patientName: pat.fullName,
      serviceName: walkinServiceName || 'Consulta Clínica',
      professionalId: user?.uid || '',
      professionalName: user?.displayName || userProfile?.displayName || 'Médico / Profissional',
      startTime: Timestamp.now(),
      endTime: Timestamp.now(),
      status: 'in_progress',
      notes: walkinNotes,
    };

    setSelectedAppointment(pseudoAppointment);
    setActiveTab('active-call');
    setIsWalkinOpen(false);
    setWalkinPatientId('');
    setWalkinNotes('');
    toast({ title: 'Atendimento Iniciado', description: `Iniciando atendimento de ${pat.fullName}.` });
  };

  return (
    <div className="space-y-8">
      {/* Sub-diálogo de Lançamento Financeiro / Pagamento */}
      {paymentAppointment && (
        <Dialog open={isPaymentOpen} onOpenChange={setIsPaymentOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="font-headline flex items-center gap-2 text-emerald-600">
                <DollarSign className="h-5 w-5" />
                Registrar Pagamento
              </DialogTitle>
              <DialogDescription>
                Recebimento de {paymentAppointment.patientName} por {paymentAppointment.serviceName}.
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
                <Button type="button" variant="ghost" onClick={() => setIsPaymentOpen(false)}>Cancelar</Button>
                <Button type="submit" disabled={isSavingPayment} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                  {isSavingPayment && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Confirmar Recebimento
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {editingPatient && (
        <AddPatientDialog 
          open={isEditPatientOpen} 
          onOpenChange={setIsEditPatientOpen}
          patient={editingPatient}
        />
      )}

      {/* Diálogo: Iniciar Atendimento Imediato (Avulso / Sem agendamento prévio) */}
      <Dialog open={isWalkinOpen} onOpenChange={setIsWalkinOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-headline flex items-center gap-2 text-primary">
              <Stethoscope className="h-5 w-5" />
              Iniciar Atendimento Imediato
            </DialogTitle>
            <DialogDescription>
              Selecione o paciente cadastrado para abrir a estação de atendimento clínico agora mesmo.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Selecione o Paciente *</Label>
              <Select value={walkinPatientId} onValueChange={setWalkinPatientId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Escolha um paciente cadastrado..." />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  {patients.length === 0 ? (
                    <SelectItem value="none" disabled>Nenhum paciente cadastrado</SelectItem>
                  ) : (
                    patients.map(p => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.fullName} {p.cpf ? `(CPF: ${p.cpf})` : ''}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Tipo de Atendimento / Serviço</Label>
              <Input 
                placeholder="Ex: Consulta Clínica, Avaliação Médica, Retorno..." 
                value={walkinServiceName} 
                onChange={(e) => setWalkinServiceName(e.target.value)} 
              />
            </div>

            <div className="space-y-2">
              <Label>Motivo Inicial / Observações (Opcional)</Label>
              <Input 
                placeholder="Ex: Paciente com febre, tosse e cefaleia..." 
                value={walkinNotes} 
                onChange={(e) => setWalkinNotes(e.target.value)} 
              />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button type="button" variant="ghost" onClick={() => setIsWalkinOpen(false)}>Cancelar</Button>
            <Button 
              type="button" 
              onClick={handleStartWalkinConsultation}
              disabled={!walkinPatientId}
              className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold"
            >
              <Play className="h-4 w-4 mr-2" /> Iniciar Atendimento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo: Ver Detalhes da Consulta Finalizada */}
      {viewingConsultation && (
        <Dialog open={!!viewingConsultation} onOpenChange={(open) => { if (!open) setViewingConsultation(null); }}>
          <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="font-headline flex items-center gap-2 text-primary">
                <FileText className="h-5 w-5" />
                Consulta: {viewingConsultation.patientName}
              </DialogTitle>
              <DialogDescription>
                Atendimento realizado com {viewingConsultation.professionalName || 'Profissional'}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2 text-sm">
              <div className="grid grid-cols-2 gap-4 p-3 bg-muted/40 rounded-xl border">
                <div>
                  <span className="text-xs text-muted-foreground block">Diagnóstico / CID:</span>
                  <span className="font-bold text-primary">{viewingConsultation.diagnosis || 'Não informado'}</span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">Data & Hora:</span>
                  <span className="font-medium">
                    {(() => {
                      try {
                        if (viewingConsultation.date?.toDate) return format(viewingConsultation.date.toDate(), "dd/MM/yyyy 'às' HH:mm");
                        if (viewingConsultation.date?.seconds) return format(new Date(viewingConsultation.date.seconds * 1000), "dd/MM/yyyy 'às' HH:mm");
                        return '-';
                      } catch {
                        return '-';
                      }
                    })()}
                  </span>
                </div>
              </div>

              {viewingConsultation.vitals && (viewingConsultation.vitals.bloodPressure || viewingConsultation.vitals.heartRate) && (
                <div className="p-3 bg-primary/5 rounded-xl border space-y-1">
                  <span className="text-xs font-bold uppercase text-primary tracking-wider block">Sinais Vitais</span>
                  <div className="flex flex-wrap gap-3 text-xs">
                    {viewingConsultation.vitals.bloodPressure && <span><strong>PA:</strong> {viewingConsultation.vitals.bloodPressure}</span>}
                    {viewingConsultation.vitals.heartRate && <span><strong>FC:</strong> {viewingConsultation.vitals.heartRate} bpm</span>}
                    {viewingConsultation.vitals.temperature && <span><strong>Temp:</strong> {viewingConsultation.vitals.temperature} °C</span>}
                    {viewingConsultation.vitals.weight && <span><strong>Peso:</strong> {viewingConsultation.vitals.weight} kg</span>}
                  </div>
                </div>
              )}

              {viewingConsultation.anamnesis && (
                <div className="space-y-2">
                  <span className="text-xs font-bold uppercase text-muted-foreground tracking-wider block">Anamnese</span>
                  {viewingConsultation.anamnesis.chiefComplaint && (
                    <p className="text-xs"><strong>Queixa Principal:</strong> {viewingConsultation.anamnesis.chiefComplaint}</p>
                  )}
                  {viewingConsultation.anamnesis.historyOfPresentIllness && (
                    <p className="text-xs"><strong>HMA:</strong> {viewingConsultation.anamnesis.historyOfPresentIllness}</p>
                  )}
                </div>
              )}

              {viewingConsultation.evolution && (
                <div className="space-y-1 p-3 bg-muted/20 rounded-xl border">
                  <span className="text-xs font-bold uppercase text-primary tracking-wider block">Evolução Clínica</span>
                  <p className="text-sm whitespace-pre-line leading-relaxed">{viewingConsultation.evolution}</p>
                </div>
              )}

              {viewingConsultation.prescription && (
                <div className="space-y-1 p-3 bg-emerald-500/5 rounded-xl border border-emerald-500/20">
                  <span className="text-xs font-bold uppercase text-emerald-600 tracking-wider block">Prescrição Médica</span>
                  <p className="text-xs font-mono whitespace-pre-line text-emerald-950 dark:text-emerald-300">{viewingConsultation.prescription}</p>
                </div>
              )}

              {viewingConsultation.labExamsRequested && (
                <div className="space-y-1 p-3 bg-blue-500/5 rounded-xl border border-blue-500/20">
                  <span className="text-xs font-bold uppercase text-blue-600 tracking-wider block">Exames Solicitados</span>
                  <p className="text-xs font-mono whitespace-pre-line text-blue-950 dark:text-blue-300">{viewingConsultation.labExamsRequested}</p>
                </div>
              )}

              {viewingConsultation.reportsAndCertificates && (
                <div className="space-y-1 p-3 bg-amber-500/5 rounded-xl border border-amber-500/20">
                  <span className="text-xs font-bold uppercase text-amber-600 tracking-wider block">Atestados / Laudos</span>
                  <p className="text-xs whitespace-pre-line">{viewingConsultation.reportsAndCertificates}</p>
                </div>
              )}

              {viewingConsultation.productsUsed && viewingConsultation.productsUsed.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-xs font-bold uppercase text-cyan-700 tracking-wider block">Materiais e Insumos</span>
                  <div className="flex flex-wrap gap-2">
                    {viewingConsultation.productsUsed.map((prod: any, idx: number) => (
                      <Badge key={idx} variant="outline" className="bg-cyan-50 text-cyan-800 border-cyan-200">
                        {prod.name} ({prod.qty}x)
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <DialogFooter className="pt-3 border-t flex flex-row items-center justify-between sm:justify-between">
              <Button 
                variant="outline" 
                onClick={() => {
                  const pId = viewingConsultation.patientId;
                  setViewingConsultation(null);
                  if (pId) {
                    setViewingPatientId(pId);
                    setActiveTab('records');
                  }
                }}
              >
                Abrir Prontuário Completo
              </Button>
              <Button onClick={() => setViewingConsultation(null)}>Fechar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <header>
          <h1 className="font-headline text-3xl font-bold tracking-tight text-primary">Atendimento</h1>
          <p className="text-muted-foreground">Gerencie o fluxo de pacientes, anamnese e histórico clínico.</p>
        </header>
        <Button 
          onClick={() => setIsWalkinOpen(true)}
          className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold shadow-sm"
        >
          <Play className="h-4 w-4 mr-2" /> Iniciar Atendimento Imediato
        </Button>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-4 max-w-2xl mb-8">
          <TabsTrigger value="waiting" className="gap-2">
            <Users className="h-4 w-4" /> Recepção / Fila
            <Badge variant="secondary" className="ml-1.5 h-5 px-1.5">{waitingPatients.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="active-call" className="gap-2">
            <Stethoscope className="h-4 w-4" /> Consultório
            <Badge variant="secondary" className="ml-1.5 h-5 px-1.5">{inProgressPatients.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-2">
            <History className="h-4 w-4" /> Histórico
            <Badge variant="secondary" className="ml-1.5 h-5 px-1.5">{consultations.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="records" className="gap-2">
            <FileText className="h-4 w-4" /> Prontuários
          </TabsTrigger>
        </TabsList>

        {/* ABA: RECEPÇÃO / FILA */}
        <TabsContent value="waiting" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-primary" /> Pacientes para Atendimento
                </CardTitle>
                <CardDescription>Confirme a chegada dos pacientes para iniciar o atendimento médico.</CardDescription>
              </div>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => setIsWalkinOpen(true)}
                className="text-primary border-primary/30 hover:bg-primary/5"
              >
                <Play className="h-3.5 w-3.5 mr-1.5 text-primary" /> Atendimento Imediato
              </Button>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {waitingPatients.length === 0 ? (
                  <div className="text-center py-12 border-2 border-dashed rounded-lg space-y-3">
                    <p className="text-muted-foreground italic">Nenhum paciente aguardando ou agendado no momento.</p>
                    <Button 
                      variant="default" 
                      size="sm" 
                      onClick={() => setIsWalkinOpen(true)}
                      className="bg-primary font-bold"
                    >
                      <Play className="h-3.5 w-3.5 mr-2" /> Iniciar Atendimento com Paciente Cadastrado
                    </Button>
                  </div>
                ) : (
                  waitingPatients.map((app) => {
                    const patientDoc = patientsMap.get(app.patientId);
                    const isPre = patientDoc?.isPreRegistration;

                    return (
                      <div key={app.id} className="flex items-center justify-between p-4 border rounded-xl hover:bg-muted/30 transition-colors">
                        <div className="flex items-center gap-4">
                          <div className={cn(
                            "p-2.5 rounded-full",
                            app.status === 'arrived' ? "bg-emerald-500/10 text-emerald-600" : "bg-blue-500/10 text-blue-600"
                          )}>
                            <Clock className="h-5 w-5" />
                          </div>
                          <div className="flex flex-col">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-base">{app.patientName}</span>
                              {isPre && (
                                <Badge 
                                  variant="outline" 
                                  className="bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800 text-[11px] font-semibold cursor-pointer hover:bg-amber-100 flex items-center gap-1"
                                  onClick={() => {
                                    if (patientDoc) {
                                      setEditingPatient(patientDoc);
                                      setIsEditPatientOpen(true);
                                    }
                                  }}
                                  title="Clique para concluir o cadastro"
                                >
                                  <AlertTriangle className="h-3 w-3 text-amber-600" />
                                  Cadastro Incompleto (Pré-Cadastro)
                                </Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-3 text-xs text-muted-foreground">
                              <span className="font-medium text-primary uppercase">
                                {formatTimeSafe(app.startTime)}
                              </span>
                              <span className="bullet">•</span>
                              <span>{app.serviceName}</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className={cn(
                            "uppercase font-bold text-[10px]",
                            app.status === 'arrived' ? "text-emerald-600 border-emerald-200" : "text-blue-600 border-blue-200"
                          )}>
                            {app.status === 'arrived' ? 'Presente' : 'Agendado'}
                          </Badge>
                          
                          {patientDoc && (
                            <Button 
                              variant="outline" 
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:text-primary"
                              onClick={() => {
                                setEditingPatient(patientDoc);
                                setIsEditPatientOpen(true);
                              }}
                              title="Editar Dados do Paciente"
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                          )}

                          <Button 
                            type="button"
                            variant="outline"
                            size="sm"
                            className="bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 hover:text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 font-semibold"
                            onClick={() => handleOpenPayment(app)}
                            title="Cobrar / Registrar Pagamento"
                          >
                            <DollarSign className="h-3.5 w-3.5 mr-1" /> Cobrar
                          </Button>

                          {app.status !== 'arrived' ? (
                            <Button size="sm" onClick={() => handleCheckIn(app.id)}>Confirmar Chegada</Button>
                          ) : (
                            <Button size="sm" variant="default" className="bg-amber-600 hover:bg-amber-700 font-bold" onClick={() => handleStartConsultation(app)}>
                              <Play className="mr-2 h-3.5 w-3.5" /> Chamar Paciente
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ABA: CONSULTÓRIO (ATENDIMENTO ATIVO) */}
        <TabsContent value="active-call" className="space-y-6">
          {selectedAppointment ? (
            <AnamnesisForm 
              appointment={selectedAppointment} 
              onComplete={() => {
                setSelectedAppointment(null);
                setActiveTab('history');
              }}
              onCancel={() => setSelectedAppointment(null)}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card className="border-primary/20 bg-primary/5">
                <CardHeader>
                  <CardTitle>Nenhum paciente selecionado</CardTitle>
                  <CardDescription>Selecione um paciente na aba "Recepção" ou inicie um atendimento avulso.</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col items-center justify-center py-10 space-y-4">
                  <Stethoscope className="h-20 w-20 text-primary/30" />
                  <Button 
                    onClick={() => setIsWalkinOpen(true)}
                    className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold"
                  >
                    <Play className="h-4 w-4 mr-2" /> Iniciar Atendimento Imediato
                  </Button>
                </CardContent>
              </Card>
              
              {inProgressPatients.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Atendimentos em Aberto</CardTitle>
                    <CardDescription>Retome uma consulta que já foi iniciada.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {inProgressPatients.map(app => (
                      <Button key={app.id} variant="outline" className="w-full justify-between h-auto py-3 px-4" onClick={() => setSelectedAppointment(app)}>
                        <div className="text-left">
                          <p className="font-bold">{app.patientName}</p>
                          <p className="text-[10px] text-muted-foreground uppercase">{app.serviceName}</p>
                        </div>
                        <Play className="h-4 w-4 text-primary" />
                      </Button>
                    ))}
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </TabsContent>

        {/* ABA: HISTÓRICO DE CONSULTAS */}
        <TabsContent value="history" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <History className="h-5 w-5 text-primary" /> Histórico de Atendimentos
                </CardTitle>
                <CardDescription>
                  Consultas finalizadas na clínica ({filteredConsultations.length} {filteredConsultations.length === 1 ? 'registro' : 'registros'}).
                </CardDescription>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input 
                  placeholder="Buscar por paciente, médico ou CID..." 
                  className="pl-8 h-9 text-xs" 
                  value={historySearch} 
                  onChange={(e) => setHistorySearch(e.target.value)} 
                />
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {filteredConsultations.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground italic space-y-2">
                  <p>{historySearch ? 'Nenhum atendimento corresponde à busca.' : 'Nenhum atendimento finalizado registrado até o momento.'}</p>
                  {!historySearch && (
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => setIsWalkinOpen(true)}
                      className="text-primary border-primary/30 mt-2"
                    >
                      <Play className="h-3.5 w-3.5 mr-1.5" /> Iniciar Primeiro Atendimento
                    </Button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 border-y">
                      <tr>
                        <th className="text-left py-3 px-4 font-bold uppercase text-[10px] text-muted-foreground">Data</th>
                        <th className="text-left py-3 px-4 font-bold uppercase text-[10px] text-muted-foreground">Paciente</th>
                        <th className="text-left py-3 px-4 font-bold uppercase text-[10px] text-muted-foreground">Profissional</th>
                        <th className="text-left py-3 px-4 font-bold uppercase text-[10px] text-muted-foreground">Diagnóstico</th>
                        <th className="text-right py-3 px-4 font-bold uppercase text-[10px] text-muted-foreground">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {filteredConsultations.map(cons => {
                        let formattedDate = '-';
                        try {
                          if (cons.date?.toDate) {
                            formattedDate = format(cons.date.toDate(), 'dd/MM/yy HH:mm');
                          } else if (cons.date?.seconds) {
                            formattedDate = format(new Date(cons.date.seconds * 1000), 'dd/MM/yy HH:mm');
                          } else if (cons.date) {
                            formattedDate = format(new Date(cons.date as any), 'dd/MM/yy HH:mm');
                          }
                        } catch {
                          formattedDate = '-';
                        }

                        return (
                          <tr key={cons.id} className="hover:bg-muted/20 transition-colors">
                            <td className="py-3 px-4 font-medium text-xs whitespace-nowrap">{formattedDate}</td>
                            <td className="py-3 px-4 font-bold">{cons.patientName}</td>
                            <td className="py-3 px-4 text-muted-foreground text-xs">{cons.professionalName || 'Não informado'}</td>
                            <td className="py-3 px-4 italic truncate max-w-[200px] text-xs">{cons.diagnosis || 'Não informado'}</td>
                            <td className="py-3 px-4 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button 
                                  variant="outline" 
                                  size="sm" 
                                  className="h-8 text-xs"
                                  onClick={() => setViewingConsultation(cons)}
                                >
                                  Ver Detalhes
                                </Button>
                                <Button 
                                  variant="ghost" 
                                  size="sm" 
                                  className="h-8 text-xs text-primary"
                                  onClick={() => { setViewingPatientId(cons.patientId); setActiveTab('records'); }}
                                >
                                  Prontuário
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ABA: PRONTUÁRIOS (FICHA DO PACIENTE) */}
        <TabsContent value="records" className="space-y-6">
          <PatientClinicalRecord 
            patientId={viewingPatientId} 
            consultations={consultations} 
            patients={patients}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
