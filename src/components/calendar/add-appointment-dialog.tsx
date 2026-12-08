'use client';

import { useState, useMemo, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog';
import { Loader2, CalendarIcon, User, Search, Check, ChevronsUpDown, Clock, AlertTriangle, UserPlus } from 'lucide-react';
import { Label } from '@/components/ui/label';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useUser, useCollection, addDocumentNonBlocking, useMemoFirebase } from '@/firebase';
import { collection, serverTimestamp, query, orderBy, Timestamp, addDoc } from 'firebase/firestore';
import { cn } from '@/lib/utils';
import { format, addHours, setHours, setMinutes } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Calendar } from '@/components/ui/calendar';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { Patient, Professional } from '@/lib/types';

const formSchema = z.object({
  patientId: z.string().min(1, 'Selecione um paciente.'),
  professionalId: z.string().min(1, 'Selecione o profissional.'),
  serviceName: z.string().min(2, 'O serviço é obrigatório.'),
  serviceValue: z.string().optional(),
  sellerProfessionalId: z.string().optional(),
  date: z.date({ required_error: 'A data é obrigatória.' }),
  startTime: z.string().min(5, 'Hora de início obrigatória.'),
  endTime: z.string().min(5, 'Hora de término obrigatória.'),
  notes: z.string().optional(),
});

type FormValues = z.infer<typeof formSchema>;

export function AddAppointmentDialog({ 
  open, 
  onOpenChange,
  initialData
}: { 
  open: boolean, 
  onOpenChange: (open: boolean) => void,
  initialData?: {
    professionalId?: string;
    date?: Date;
    startTime?: string;
    endTime?: string;
  }
}) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { user: currentUser } = useUser();
  const [patientSearchOpen, setPatientSearchOpen] = useState(false);
  const [isQuickPatientOpen, setIsQuickPatientOpen] = useState(false);
  const [quickFullName, setQuickFullName] = useState('');
  const [quickPhone, setQuickPhone] = useState('');
  const [quickCpf, setQuickCpf] = useState('');
  const [quickPatientType, setQuickPatientType] = useState<'particular' | 'insurance'>('particular');
  const [quickProvider, setQuickProvider] = useState('');
  const [quickCardNumber, setQuickCardNumber] = useState('');
  const [isCreatingPatient, setIsCreatingPatient] = useState(false);

  const handleQuickPatientSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickFullName.trim()) {
      toast({ variant: 'destructive', title: 'Nome Obrigatório', description: 'Informe ao menos o nome do paciente.' });
      return;
    }

    if (quickPatientType === 'insurance' && !quickProvider.trim()) {
      toast({ variant: 'destructive', title: 'Convênio Obrigatório', description: 'Informe o nome do convênio do paciente.' });
      return;
    }

    if (!firestore || !currentUser) return;

    setIsCreatingPatient(true);
    try {
      const docRef = await addDoc(collection(firestore, 'patients'), {
        fullName: quickFullName.trim(),
        phone: quickPhone.trim() || '',
        cpf: quickCpf.trim() || 'Não informado',
        gender: 'not_informed',
        status: 'active',
        isPreRegistration: true,
        insurance: quickPatientType === 'insurance' ? {
          provider: quickProvider.trim(),
          cardNumber: quickCardNumber.trim() || '',
        } : {
          provider: 'Particular',
          cardNumber: '',
        },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      form.setValue('patientId', docRef.id, { shouldValidate: true });
      toast({ title: 'Pré-Cadastro Concluído', description: `Paciente ${quickFullName.trim()} foi cadastrado e selecionado.` });

      setQuickFullName('');
      setQuickPhone('');
      setQuickCpf('');
      setQuickPatientType('particular');
      setQuickProvider('');
      setQuickCardNumber('');
      setIsQuickPatientOpen(false);
      setPatientSearchOpen(false);
    } catch (error) {
      console.error('Erro ao pré-cadastrar paciente:', error);
      toast({ variant: 'destructive', title: 'Erro ao cadastrar paciente' });
    } finally {
      setIsCreatingPatient(false);
    }
  };

  // Queries
  const patientsQuery = useMemoFirebase(() => {
    if (!firestore || !open) return null;
    return query(collection(firestore, 'patients'), orderBy('fullName', 'asc'));
  }, [firestore, open]);

  const professionalsQuery = useMemoFirebase(() => {
    if (!firestore || !open) return null;
    return query(collection(firestore, 'professionals'), orderBy('fullName', 'asc'));
  }, [firestore, open]);

  const { data: patients } = useCollection<Patient>(patientsQuery);
  const { data: professionals } = useCollection<Professional>(professionalsQuery);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      patientId: '',
      professionalId: '',
      serviceName: '',
      serviceValue: '',
      sellerProfessionalId: 'none',
      date: new Date(),
      startTime: '08:00',
      endTime: '09:00',
      notes: '',
    },
  });

  const selectedPatientId = useWatch({ control: form.control, name: 'patientId' });
  const selectedDate = useWatch({ control: form.control, name: 'date' });
  const selectedProfessionalId = useWatch({ control: form.control, name: 'professionalId' });

  const [dateInput, setDateInput] = useState('');

  useEffect(() => {
    if (selectedDate) {
      try {
        setDateInput(format(selectedDate, 'dd/MM/yyyy'));
      } catch {
        setDateInput('');
      }
    } else {
      setDateInput('');
    }
  }, [selectedDate]);

  const handleDateInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value.replace(/\D/g, '');
    if (val.length > 8) val = val.slice(0, 8);

    let formatted = val;
    if (val.length > 4) {
      formatted = `${val.slice(0, 2)}/${val.slice(2, 4)}/${val.slice(4)}`;
    } else if (val.length > 2) {
      formatted = `${val.slice(0, 2)}/${val.slice(2)}`;
    }
    setDateInput(formatted);

    if (val.length === 8) {
      const day = parseInt(val.slice(0, 2), 10);
      const month = parseInt(val.slice(2, 4), 10) - 1;
      const year = parseInt(val.slice(4, 8), 10);
      const parsedDate = new Date(year, month, day);
      if (!isNaN(parsedDate.getTime()) && parsedDate.getDate() === day && parsedDate.getMonth() === month && year >= 2020 && year <= 2040) {
        form.setValue('date', parsedDate, { shouldValidate: true });
      }
    }
  };

  useEffect(() => {
    if (open) {
      form.reset({
        patientId: '',
        professionalId: initialData?.professionalId || '',
        serviceName: '',
        serviceValue: '',
        sellerProfessionalId: 'none',
        date: initialData?.date || new Date(),
        startTime: initialData?.startTime || '08:00',
        endTime: initialData?.endTime || '09:00',
        notes: '',
      });
      setQuickFullName('');
      setQuickPhone('');
      setQuickCpf('');
      setQuickPatientType('particular');
      setQuickProvider('');
      setQuickCardNumber('');
      setIsQuickPatientOpen(false);
    } else {
      form.reset();
    }
  }, [open, initialData, form]);

  const filteredProfessionals = useMemo(() => {
    if (!professionals) return [];
    
    // Filter active ones first
    const activeProfessionals = professionals.filter(p => p.status === 'active');
    
    if (!selectedDate) return activeProfessionals;
    
    const dayOfWeek = selectedDate.getDay(); // 0 is Sunday, 1 is Monday, etc.
    
    return activeProfessionals.filter(p => {
      // If no availability is configured yet, keep them (default availability)
      if (!p.availability) return true;
      
      // Keep if active on that day of week
      return p.availability[dayOfWeek]?.active ?? false;
    });
  }, [professionals, selectedDate]);

  const selectedProfessional = useMemo(() => {
    return professionals?.find(p => p.id === selectedProfessionalId);
  }, [professionals, selectedProfessionalId]);

  const availabilityForSelectedDay = useMemo(() => {
    if (!selectedProfessional || !selectedDate) return null;
    const dayOfWeek = selectedDate.getDay();
    return selectedProfessional.availability?.[dayOfWeek] || null;
  }, [selectedProfessional, selectedDate]);

  const timeSlots = useMemo(() => {
    if (!availabilityForSelectedDay || !availabilityForSelectedDay.active) return [];
    const { start, end, interval } = availabilityForSelectedDay;
    if (!start || !end || !interval) return [];

    const slots = [];
    const [startH, startM] = start.split(':').map(Number);
    const [endH, endM] = end.split(':').map(Number);

    let current = new Date();
    current.setHours(startH, startM, 0, 0);

    const limit = new Date();
    limit.setHours(endH, endM, 0, 0);

    while (current.getTime() < limit.getTime()) {
      const timeStr = format(current, 'HH:mm');
      const nextTime = new Date(current.getTime() + interval * 60000);
      const nextTimeStr = format(nextTime, 'HH:mm');
      slots.push({
        start: timeStr,
        end: nextTimeStr,
      });
      current = nextTime;
    }
    return slots;
  }, [availabilityForSelectedDay]);

  const appointmentsQuery = useMemoFirebase(() => {
    if (!firestore || !open) return null;
    return query(collection(firestore, 'appointments'));
  }, [firestore, open]);

  const { data: existingAppointments } = useCollection<Appointment>(appointmentsQuery);

  const onSubmit = async (values: FormValues) => {
    if (!currentUser || !firestore) return;

    try {
      const selectedPatient = patients?.find(p => p.id === values.patientId);
      const selectedProfessional = professionals?.find(p => p.id === values.professionalId);

      const [startH, startM] = values.startTime.split(':').map(Number);
      const [endH, endM] = values.endTime.split(':').map(Number);

      const startTime = setMinutes(setHours(values.date, startH), startM);
      const endTime = setMinutes(setHours(values.date, endH), endM);

      const newStartMs = startTime.getTime();
      const newEndMs = endTime.getTime();

      if (newEndMs <= newStartMs) {
        toast({
          variant: 'destructive',
          title: 'Horário Inválido',
          description: 'O horário de término deve ser posterior ao horário de início.',
        });
        return;
      }

      // Check conflict with existing appointments for the same professional (excluding cancelled ones)
      const hasConflict = existingAppointments?.some(app => {
        if (app.professionalId !== values.professionalId) return false;
        if (app.status === 'cancelled') return false;

        const appStartMs = app.startTime.toDate().getTime();
        const appEndMs = app.endTime.toDate().getTime();

        // Overlap condition: start < appEnd AND end > appStart
        return newStartMs < appEndMs && newEndMs > appStartMs;
      });

      if (hasConflict) {
        toast({
          variant: 'destructive',
          title: 'Conflito de Horário!',
          description: `O(a) profissional ${selectedProfessional?.fullName || ''} já possui um agendamento neste mesmo horário.`,
        });
        return;
      }

      const parsedServiceValue = values.serviceValue
        ? parseFloat(values.serviceValue.replace(',', '.'))
        : undefined;
      const sellerProf =
        values.sellerProfessionalId && values.sellerProfessionalId !== 'none'
          ? professionals?.find((p) => p.id === values.sellerProfessionalId)
          : undefined;

      const appointmentData: Record<string, any> = {
        patientId: values.patientId,
        patientName: selectedPatient?.fullName || 'Paciente',
        patientPhone: selectedPatient?.phone || '',
        professionalId: values.professionalId,
        professionalName: selectedProfessional?.fullName || 'Profissional',
        serviceName: values.serviceName,
        startTime: Timestamp.fromDate(startTime),
        endTime: Timestamp.fromDate(endTime),
        status: 'scheduled',
        notes: values.notes || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: currentUser.uid,
      };

      if (parsedServiceValue !== undefined && !Number.isNaN(parsedServiceValue) && parsedServiceValue > 0) {
        appointmentData.serviceValue = parsedServiceValue;
      }

      if (sellerProf) {
        appointmentData.sellerProfessionalId = sellerProf.id;
        appointmentData.sellerProfessionalName = sellerProf.fullName;
      }

      addDocumentNonBlocking(collection(firestore, 'appointments'), appointmentData);
      
      toast({ title: 'Agendamento Realizado', description: `Consulta marcada para ${selectedPatient?.fullName}.` });
      onOpenChange(false);
    } catch (error) {
      toast({ variant: 'destructive', title: 'Erro ao Agendar' });
    }
  };

  return (
    <>
      {/* Diálogo Secundário: Pré-Cadastro Rápido de Paciente */}
      <Dialog open={isQuickPatientOpen} onOpenChange={setIsQuickPatientOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-primary font-headline">
              <UserPlus className="h-5 w-5" />
              Pré-Cadastro Rápido
            </DialogTitle>
            <DialogDescription>
              Cadastre apenas os dados essenciais para o agendamento imediato.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleQuickPatientSubmit} className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Nome Completo do Paciente <span className="text-destructive">*</span></Label>
              <Input 
                placeholder="Ex: João da Silva" 
                value={quickFullName} 
                onChange={(e) => setQuickFullName(e.target.value)} 
                autoFocus 
                required 
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Telefone / WhatsApp <span className="text-muted-foreground text-xs font-normal">(opcional)</span></Label>
                <Input 
                  placeholder="(11) 99999-9999" 
                  value={quickPhone} 
                  onChange={(e) => setQuickPhone(e.target.value)} 
                />
              </div>
              <div className="space-y-2">
                <Label>CPF <span className="text-muted-foreground text-xs font-normal">(opcional)</span></Label>
                <Input 
                  placeholder="000.000.000-00" 
                  value={quickCpf} 
                  onChange={(e) => setQuickCpf(e.target.value)} 
                />
              </div>
            </div>

            {/* Tipo de Atendimento: Particular ou Convênio */}
            <div className="space-y-3 pt-1 border-t">
              <Label className="font-semibold block">Tipo de Atendimento <span className="text-destructive">*</span></Label>
              <div className="grid grid-cols-2 gap-3">
                <Button
                  type="button"
                  variant={quickPatientType === 'particular' ? 'default' : 'outline'}
                  className={cn("h-10 justify-center font-bold", quickPatientType === 'particular' && "bg-primary text-primary-foreground")}
                  onClick={() => {
                    setQuickPatientType('particular');
                    setQuickProvider('');
                    setQuickCardNumber('');
                  }}
                >
                  Particular
                </Button>
                <Button
                  type="button"
                  variant={quickPatientType === 'insurance' ? 'default' : 'outline'}
                  className={cn("h-10 justify-center font-bold", quickPatientType === 'insurance' && "bg-primary text-primary-foreground")}
                  onClick={() => setQuickPatientType('insurance')}
                >
                  Convênio
                </Button>
              </div>

              {quickPatientType === 'insurance' && (
                <div className="space-y-3 p-3 rounded-lg border bg-muted/30 animate-in fade-in-50 duration-200">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Qual o Convênio? <span className="text-destructive">*</span></Label>
                    <Input 
                      placeholder="Ex: Unimed, Bradesco Saúde, Amil..." 
                      value={quickProvider} 
                      onChange={(e) => setQuickProvider(e.target.value)} 
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Número da Carteirinha <span className="text-muted-foreground text-xs font-normal">(opcional)</span></Label>
                    <Input 
                      placeholder="Ex: 0021.9930.1192-00" 
                      value={quickCardNumber} 
                      onChange={(e) => setQuickCardNumber(e.target.value)} 
                    />
                  </div>
                </div>
              )}
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" onClick={() => setIsQuickPatientOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isCreatingPatient || !quickFullName.trim() || (quickPatientType === 'insurance' && !quickProvider.trim())}>
                {isCreatingPatient && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Cadastrar e Selecionar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Diálogo Principal: Novo Agendamento */}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[540px] max-h-[85vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-5 pb-3 border-b shrink-0 bg-background">
            <DialogTitle className="font-headline flex items-center gap-2 text-primary">
              <CalendarIcon className="h-5 w-5" />
              Novo Agendamento
            </DialogTitle>
            <DialogDescription>Reserve um horário para atendimento na agenda.</DialogDescription>
          </DialogHeader>

          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col flex-1 overflow-hidden min-h-0">
              <ScrollArea className="flex-1 px-6 py-4 overflow-y-auto">
                <div className="space-y-4 pr-1">
                  <FormField
                    control={form.control}
                    name="patientId"
                    render={({ field }) => (
                      <FormItem className="flex flex-col">
                        <div className="flex items-center justify-between mb-1">
                          <FormLabel>Paciente</FormLabel>
                          <Button 
                            type="button" 
                            variant="link" 
                            size="sm" 
                            className="h-auto p-0 text-xs font-semibold text-primary flex items-center gap-1 hover:underline"
                            onClick={() => setIsQuickPatientOpen(true)}
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            + Pré-Cadastro Rápido
                          </Button>
                        </div>
                        <Popover open={patientSearchOpen} onOpenChange={setPatientSearchOpen}>
                          <PopoverTrigger asChild>
                            <FormControl>
                              <Button
                                variant="outline"
                                role="combobox"
                                className={cn("w-full justify-between", !field.value && "text-muted-foreground")}
                              >
                                {field.value ? patients?.find(p => p.id === field.value)?.fullName : "Pesquisar paciente..."}
                                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                              </Button>
                            </FormControl>
                          </PopoverTrigger>
                          <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                            <Command>
                              <CommandInput placeholder="Nome ou CPF..." />
                              <CommandList>
                                <CommandEmpty className="p-3 text-center space-y-2">
                                  <p className="text-xs text-muted-foreground">Nenhum paciente cadastrado encontrado.</p>
                                  <Button 
                                    type="button" 
                                    variant="outline" 
                                    size="sm" 
                                    className="w-full text-xs font-semibold text-primary border-primary/20 hover:bg-primary/5"
                                    onClick={() => { setPatientSearchOpen(false); setIsQuickPatientOpen(true); }}
                                  >
                                    <UserPlus className="h-3.5 w-3.5 mr-1.5" />
                                    Criar Pré-Cadastro Rápido
                                  </Button>
                                </CommandEmpty>
                                <CommandGroup>
                                  {patients?.map((p) => (
                                    <CommandItem
                                      value={p.fullName}
                                      key={p.id}
                                      onSelect={() => { form.setValue("patientId", p.id); setPatientSearchOpen(false); }}
                                    >
                                      <Check className={cn("mr-2 h-4 w-4", p.id === field.value ? "opacity-100" : "opacity-0")} />
                                      <div className="flex flex-col">
                                        <span className="text-sm font-medium">{p.fullName}</span>
                                        <span className="text-[10px] text-muted-foreground">{p.cpf}</span>
                                      </div>
                                    </CommandItem>
                                  ))}
                                </CommandGroup>
                              </CommandList>
                            </Command>
                          </PopoverContent>
                        </Popover>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="professionalId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Profissional / Executor</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl><SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger></FormControl>
                            <SelectContent>
                              {filteredProfessionals.map(p => (
                                <SelectItem key={p.id} value={p.id}>{p.fullName}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="serviceName"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Serviço / Procedimento</FormLabel>
                          <FormControl><Input placeholder="Ex: Consulta, Massagem, RPG..." {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="serviceValue"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Valor do Serviço (R$) <span className="text-muted-foreground font-normal text-xs">(opcional)</span></FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="Ex: 250,00"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="sellerProfessionalId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Vendedor / Fechou a Venda <span className="text-muted-foreground font-normal text-xs">(opcional)</span></FormLabel>
                          <Select onValueChange={field.onChange} value={field.value || 'none'}>
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="Nenhum (sem comissão de venda)" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="none">Nenhum (sem comissão de venda)</SelectItem>
                              {(professionals || [])
                                .filter((p) => p.status === 'active')
                                .map((p) => (
                                  <SelectItem key={p.id} value={p.id}>
                                    {p.fullName}
                                  </SelectItem>
                                ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  {selectedProfessional && selectedDate && selectedProfessional.availability && !availabilityForSelectedDay?.active && (
                    <div className="flex items-start gap-2 p-3 text-xs rounded-lg border border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/30 dark:bg-amber-950/20 dark:text-amber-300">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                      <div>
                        <span className="font-semibold block mb-0.5">Profissional Indisponível</span>
                        <span>Dr(a). {selectedProfessional.fullName.split(' ')[0]} não possui escala de atendimento configurada para este dia da semana ({format(selectedDate, "eeee", { locale: ptBR })}).</span>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-3 items-start">
                    <FormField
                      control={form.control}
                      name="date"
                      render={({ field }) => (
                        <FormItem className="flex flex-col">
                          <FormLabel>Data</FormLabel>
                          <div className="flex gap-1.5">
                            <FormControl>
                              <Input 
                                placeholder="DD/MM/AAAA"
                                value={dateInput}
                                onChange={handleDateInputChange}
                                className="flex-1 text-xs px-2 h-9"
                              />
                            </FormControl>
                            <Popover modal>
                              <PopoverTrigger asChild>
                                <Button variant="outline" size="icon" className="shrink-0 h-9 w-9" title="Selecionar no calendário">
                                  <CalendarIcon className="h-4 w-4 opacity-70" />
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-0" align="start">
                                <Calendar 
                                  mode="single" 
                                  selected={field.value} 
                                  onSelect={(d) => {
                                    if (d) {
                                      field.onChange(d);
                                      setDateInput(format(d, 'dd/MM/yyyy'));
                                    }
                                  }} 
                                  captionLayout="dropdown-buttons"
                                  fromYear={2020}
                                  toYear={2035}
                                  initialFocus 
                                  locale={ptBR} 
                                />
                              </PopoverContent>
                            </Popover>
                          </div>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="startTime"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Início</FormLabel>
                          <FormControl><Input type="time" {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="endTime"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Término</FormLabel>
                          <FormControl><Input type="time" {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  {timeSlots.length > 0 && (
                    <div className="space-y-1.5 border rounded-lg p-2.5 bg-muted/20">
                      <FormLabel className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
                        Horários Disponíveis ({selectedProfessional?.fullName.split(' ')[0]})
                      </FormLabel>
                      <div className="max-h-[130px] overflow-y-auto pr-1 grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                        {timeSlots.map((slot) => {
                          const isSelected = form.watch('startTime') === slot.start && form.watch('endTime') === slot.end;
                          return (
                            <Button
                              key={slot.start}
                              type="button"
                              variant={isSelected ? "default" : "outline"}
                              size="sm"
                              className={cn(
                                "text-xs h-8 font-medium px-2 justify-center", 
                                isSelected && "bg-primary text-primary-foreground font-semibold shadow-sm"
                              )}
                              onClick={() => {
                                form.setValue('startTime', slot.start);
                                form.setValue('endTime', slot.end);
                              }}
                            >
                              <Clock className="h-3 w-3 mr-1 opacity-70 shrink-0" />
                              {slot.start}
                            </Button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <FormField
                    control={form.control}
                    name="notes"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Observações Internas</FormLabel>
                        <FormControl><Textarea rows={2} placeholder="Queixa principal ou recados..." {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </ScrollArea>

              <DialogFooter className="p-4 border-t bg-muted/20 shrink-0 flex flex-row justify-end gap-2">
                <DialogClose asChild><Button type="button" variant="ghost">Cancelar</Button></DialogClose>
                <Button type="submit" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Confirmar Agendamento
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </>
  );
}
