'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { 
  Form, 
  FormControl, 
  FormDescription,
  FormField, 
  FormItem, 
  FormLabel, 
  FormMessage 
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  ClipboardList, 
  Save, 
  X, 
  Stethoscope, 
  Pill, 
  Activity, 
  Users,
  Loader2,
  CheckCircle2,
  FileText,
  FlaskConical,
  Share2,
  Package,
  DollarSign,
  Image as ImageIcon,
  Paperclip,
  Plus,
  Trash2,
  Heart,
  Thermometer,
  Weight,
  Gauge
} from 'lucide-react';
import { useFirestore, useUser } from '@/firebase';
import { collection, doc, serverTimestamp, Timestamp, addDoc, updateDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type { Appointment, Consultation } from '@/lib/types';
import { syncPayoutsForAppointment } from '@/lib/payout-utils';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ClinicalRecorder } from './clinical-recorder';
import type { SummarizeConsultationOutput } from '@/ai/flows/summarize-consultation';

const anamnesisSchema = z.object({
  chiefComplaint: z.string().optional(),
  historyOfPresentIllness: z.string().optional(),
  pastMedicalHistory: z.string().optional(),
  familyHistory: z.string().optional(),
  socialHistory: z.string().optional(),
  // Sinais Vitais
  bloodPressure: z.string().optional(),
  heartRate: z.string().optional(),
  temperature: z.string().optional(),
  weight: z.string().optional(),
  height: z.string().optional(),
  physicalExam: z.string().optional(),
  diagnosis: z.string().optional(),
  prescription: z.string().optional(),
  labExamsRequested: z.string().optional(),
  reportsAndCertificates: z.string().optional(),
  referrals: z.string().optional(),
  evolution: z.string().optional(),
});

type AnamnesisValues = z.infer<typeof anamnesisSchema>;

interface AnamnesisFormProps {
  appointment: Appointment;
  onComplete: () => void;
  onCancel: () => void;
}

export function AnamnesisForm({ appointment, onComplete, onCancel }: AnamnesisFormProps) {
  const [activeTab, setActiveTab] = useState('clinical');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [productsUsed, setProductsUsed] = useState<{ id: string; name: string; qty: number; unitPrice: number }[]>([]);
  const [newProductName, setNewProductName] = useState('');
  const [newProductQty, setNewProductQty] = useState('1');
  const [newProductPrice, setNewProductPrice] = useState('');

  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const form = useForm<AnamnesisValues>({
    resolver: zodResolver(anamnesisSchema),
    defaultValues: {
      chiefComplaint: appointment.notes || '',
      historyOfPresentIllness: '',
      pastMedicalHistory: '',
      familyHistory: '',
      socialHistory: '',
      bloodPressure: '120/80',
      heartRate: '75',
      temperature: '36.5',
      weight: '',
      height: '',
      physicalExam: '',
      diagnosis: '',
      prescription: '',
      labExamsRequested: '',
      reportsAndCertificates: '',
      referrals: '',
      evolution: '',
    },
  });

  const handleAddProduct = () => {
    if (!newProductName.trim()) return;
    const qty = parseInt(newProductQty) || 1;
    const price = parseFloat(newProductPrice.replace(',', '.')) || 0;
    setProductsUsed(prev => [...prev, {
      id: Date.now().toString(),
      name: newProductName.trim(),
      qty,
      unitPrice: price,
    }]);
    setNewProductName('');
    setNewProductQty('1');
    setNewProductPrice('');
  };

  const handleRemoveProduct = (id: string) => {
    setProductsUsed(prev => prev.filter(p => p.id !== id));
  };

  const onSubmit = async (values: AnamnesisValues) => {
    if (!firestore) {
      toast({ variant: 'destructive', title: 'Erro de Conexão', description: 'Banco de dados não disponível.' });
      return;
    }
    setIsSubmitting(true);

    try {
      const consultationData = {
        patientId: appointment.patientId || '',
        patientName: appointment.patientName || 'Paciente',
        appointmentId: appointment.id || '',
        professionalId: appointment.professionalId || '',
        professionalName: appointment.professionalName || '',
        date: Timestamp.now(),
        anamnesis: {
          chiefComplaint: values.chiefComplaint?.trim() || appointment.notes || 'Atendimento ambulatorial',
          historyOfPresentIllness: values.historyOfPresentIllness?.trim() || 'Sem queixas adicionais registradas.',
          pastMedicalHistory: values.pastMedicalHistory || '',
          familyHistory: values.familyHistory || '',
          socialHistory: values.socialHistory || '',
        },
        vitals: {
          bloodPressure: values.bloodPressure || '',
          heartRate: values.heartRate || '',
          temperature: values.temperature || '',
          weight: values.weight || '',
          height: values.height || '',
        },
        physicalExam: values.physicalExam || '',
        diagnosis: values.diagnosis?.trim() || 'Consulta / Avaliação Clínica',
        prescription: values.prescription || '',
        labExamsRequested: values.labExamsRequested || '',
        reportsAndCertificates: values.reportsAndCertificates || '',
        referrals: values.referrals || '',
        productsUsed: productsUsed || [],
        evolution: values.evolution?.trim() || 'Atendimento realizado e finalizado com sucesso.',
        status: 'completed',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      console.log('Salvando atendimento clínico no Firestore...', consultationData);
      const docRef = await addDoc(collection(firestore, 'consultations'), consultationData);
      console.log('Consulta registrada com sucesso! ID:', docRef.id);

      // Finaliza o agendamento se for um agendamento real e vincula o repasse do profissional
      if (appointment.id && !appointment.id.startsWith('walkin-')) {
        try {
          await updateDoc(doc(firestore, 'appointments', appointment.id), {
            status: 'finished',
            updatedAt: serverTimestamp()
          });
          if (user) {
            await syncPayoutsForAppointment({
              firestore,
              appointment: { ...appointment, status: 'finished' },
              currentUser: user,
            });
          }
        } catch (appErr) {
          console.warn('Agendamento não atualizado:', appErr);
        }
      }

      toast({ 
        title: 'Atendimento Concluído com Sucesso!', 
        description: 'Prontuário, prescrições e evolução registrados no histórico.' 
      });
      onComplete();
    } catch (e: any) {
      console.error('Error saving consultation:', e);
      toast({ 
        variant: 'destructive', 
        title: 'Erro ao Salvar Consulta', 
        description: e?.message || 'Ocorreu um problema ao registrar o atendimento.' 
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const onInvalid = (errors: any) => {
    console.warn('Validação do formulário:', errors);
    toast({
      variant: 'destructive',
      title: 'Atenção aos dados',
      description: 'Por favor, revise os dados antes de finalizar.',
    });
  };

  const handleApplySummary = (summaryData: SummarizeConsultationOutput) => {
    if (summaryData.chiefComplaint) {
      form.setValue('chiefComplaint', summaryData.chiefComplaint, { shouldValidate: true, shouldDirty: true });
    }
    if (summaryData.historyOfPresentIllness) {
      form.setValue('historyOfPresentIllness', summaryData.historyOfPresentIllness, { shouldValidate: true, shouldDirty: true });
    }
    if (summaryData.diagnosis) {
      form.setValue('diagnosis', summaryData.diagnosis, { shouldValidate: true, shouldDirty: true });
    }
    if (summaryData.evolution) {
      form.setValue('evolution', summaryData.evolution, { shouldValidate: true, shouldDirty: true });
    }
    if (summaryData.prescription) {
      form.setValue('prescription', summaryData.prescription, { shouldValidate: true, shouldDirty: true });
    }
    if (summaryData.labExamsRequested) {
      form.setValue('labExamsRequested', summaryData.labExamsRequested, { shouldValidate: true, shouldDirty: true });
    }
    if (summaryData.physicalExam) {
      form.setValue('physicalExam', summaryData.physicalExam, { shouldValidate: true, shouldDirty: true });
    }
    if (summaryData.vitalSigns) {
      if (summaryData.vitalSigns.bloodPressure) form.setValue('bloodPressure', summaryData.vitalSigns.bloodPressure);
      if (summaryData.vitalSigns.heartRate) form.setValue('heartRate', summaryData.vitalSigns.heartRate);
      if (summaryData.vitalSigns.temperature) form.setValue('temperature', summaryData.vitalSigns.temperature);
      if (summaryData.vitalSigns.weight) form.setValue('weight', summaryData.vitalSigns.weight);
      if (summaryData.vitalSigns.height) form.setValue('height', summaryData.vitalSigns.height);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in zoom-in-95">
      {/* Header Estação Médica */}
      <Card className="border-primary/20 shadow-md bg-card overflow-hidden">
        <div className="bg-primary/5 p-6 border-b border-primary/10 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-primary text-primary-foreground rounded-2xl shadow-sm">
              <Stethoscope className="h-7 w-7" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-headline text-2xl font-bold">{appointment.patientName}</h2>
                <Badge variant="secondary" className="text-xs uppercase bg-emerald-500/10 text-emerald-600 border-emerald-200">
                  Em Atendimento
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-3">
                <span>Procedimento: <strong>{appointment.serviceName}</strong></span>
                <span>•</span>
                <span>Médico: <strong>Dr(a). {appointment.professionalName}</strong></span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onCancel} disabled={isSubmitting}>
              <X className="h-4 w-4 mr-1.5" /> Pausar / Sair
            </Button>
            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold" onClick={form.handleSubmit(onSubmit, onInvalid)} disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Finalizar Atendimento
            </Button>
          </div>
        </div>
      </Card>

      {/* Copiloto Clínico com Gravador & IA */}
      <ClinicalRecorder
        patientName={appointment.patientName}
        serviceName={appointment.serviceName}
        professionalName={appointment.professionalName}
        onApplySummary={handleApplySummary}
      />

      {/* Formulário Principal em Tabs Médicas */}
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-6">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="flex flex-wrap w-full bg-muted/40 p-1.5 h-auto rounded-xl gap-1">
              <TabsTrigger value="clinical" className="gap-2 text-xs font-semibold py-2 flex-1 min-w-[120px]">
                <ClipboardList className="h-4 w-4 text-primary" /> Anamnese & Evolução
              </TabsTrigger>
              <TabsTrigger value="prescriptions" className="gap-2 text-xs font-semibold py-2 flex-1 min-w-[120px]">
                <Pill className="h-4 w-4 text-emerald-600" /> Prescrições
              </TabsTrigger>
              <TabsTrigger value="exams" className="gap-2 text-xs font-semibold py-2 flex-1 min-w-[120px]">
                <FlaskConical className="h-4 w-4 text-blue-600" /> Pedido de Exames
              </TabsTrigger>
              <TabsTrigger value="reports" className="gap-2 text-xs font-semibold py-2 flex-1 min-w-[120px]">
                <FileText className="h-4 w-4 text-amber-600" /> Laudos & Atestados
              </TabsTrigger>
              <TabsTrigger value="referrals" className="gap-2 text-xs font-semibold py-2 flex-1 min-w-[120px]">
                <Share2 className="h-4 w-4 text-purple-600" /> Encaminhamentos
              </TabsTrigger>
              <TabsTrigger value="products" className="gap-2 text-xs font-semibold py-2 flex-1 min-w-[120px]">
                <Package className="h-4 w-4 text-cyan-600" /> Insumos Utilizados ({productsUsed.length})
              </TabsTrigger>
            </TabsList>

            {/* TAB 1: ANAMNESE, EXAME E EVOLUÇÃO */}
            <TabsContent value="clinical" className="space-y-6 pt-4">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Activity className="h-4 w-4 text-primary" /> Sinais Vitais & Medições Básicas
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <FormField control={form.control} name="bloodPressure" render={({ field }) => (
                    <FormItem><FormLabel className="text-xs">Pressão (PA)</FormLabel><FormControl><Input placeholder="120/80" className="h-9 text-xs" {...field} /></FormControl></FormItem>
                  )} />
                  <FormField control={form.control} name="heartRate" render={({ field }) => (
                    <FormItem><FormLabel className="text-xs">Freq. Cardíaca (bpm)</FormLabel><FormControl><Input placeholder="75" className="h-9 text-xs" {...field} /></FormControl></FormItem>
                  )} />
                  <FormField control={form.control} name="temperature" render={({ field }) => (
                    <FormItem><FormLabel className="text-xs">Temp (°C)</FormLabel><FormControl><Input placeholder="36.5" className="h-9 text-xs" {...field} /></FormControl></FormItem>
                  )} />
                  <FormField control={form.control} name="weight" render={({ field }) => (
                    <FormItem><FormLabel className="text-xs">Peso (Kg)</FormLabel><FormControl><Input placeholder="70.5" className="h-9 text-xs" {...field} /></FormControl></FormItem>
                  )} />
                  <FormField control={form.control} name="height" render={({ field }) => (
                    <FormItem><FormLabel className="text-xs">Altura (m)</FormLabel><FormControl><Input placeholder="1.75" className="h-9 text-xs" {...field} /></FormControl></FormItem>
                  )} />
                </CardContent>
              </Card>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base font-bold flex items-center gap-2">
                      <ClipboardList className="h-4 w-4 text-primary" /> História Clínica
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <FormField control={form.control} name="chiefComplaint" render={({ field }) => (
                      <FormItem><FormLabel className="text-xs">Queixa Principal *</FormLabel><FormControl><Input placeholder="Motivo da consulta..." {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={form.control} name="historyOfPresentIllness" render={({ field }) => (
                      <FormItem><FormLabel className="text-xs">HMA (História da Moléstia Atual) *</FormLabel><FormControl><Textarea rows={4} placeholder="Início dos sintomas, evolução, fatores de melhora/piora..." {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={form.control} name="pastMedicalHistory" render={({ field }) => (
                      <FormItem><FormLabel className="text-xs">Antecedentes Pessoais / Alergias</FormLabel><FormControl><Textarea rows={2} placeholder="Cirurgias prévias, doenças crônicas, medicações em uso..." {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base font-bold flex items-center gap-2">
                      <Stethoscope className="h-4 w-4 text-primary" /> Exame Físico & Diagnóstico
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <FormField control={form.control} name="physicalExam" render={({ field }) => (
                      <FormItem><FormLabel className="text-xs">Exame Físico Específico</FormLabel><FormControl><Textarea rows={4} placeholder="Inspeção, palpação, ausculta, estado geral..." {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={form.control} name="diagnosis" render={({ field }) => (
                      <FormItem><FormLabel className="text-xs">Diagnóstico / Hipótese / CID-10 *</FormLabel><FormControl><Input placeholder="Ex: J00 - Nasofaringite aguda, Hipertensão..." {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                  </CardContent>
                </Card>
              </div>

              {/* Evolução Clínica */}
              <Card className="border-primary/20 bg-muted/10">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base font-bold text-primary flex items-center gap-2">
                    <FileText className="h-5 w-5" /> Evolução do Prontuário Médico *
                  </CardTitle>
                  <CardDescription>Resumo conclusivo da consulta que constará no prontuário oficial do paciente.</CardDescription>
                </CardHeader>
                <CardContent>
                  <FormField control={form.control} name="evolution" render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <Textarea 
                          rows={4} 
                          className="bg-background border-primary/30" 
                          placeholder="Digite a evolução clínica do atendimento..." 
                          {...field} 
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </CardContent>
              </Card>
            </TabsContent>

            {/* TAB 2: PRESCRIÇÃO MÉDICA */}
            <TabsContent value="prescriptions" className="space-y-4 pt-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-emerald-600">
                    <Pill className="h-5 w-5" /> Prescrição Médica & Receituário
                  </CardTitle>
                  <CardDescription>Emita os medicamentos e posologia recomendados para o paciente.</CardDescription>
                </CardHeader>
                <CardContent>
                  <FormField control={form.control} name="prescription" render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <Textarea 
                          rows={8} 
                          className="font-mono text-sm leading-relaxed" 
                          placeholder="1. Paracetamol 750mg ----------- Tomar 1 comprimido de 8/8h em caso de dor ou febre&#10;2. Amoxicilina 500mg ---------- Tomar 1 cápsula de 8/8h por 7 dias." 
                          {...field} 
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </CardContent>
              </Card>
            </TabsContent>

            {/* TAB 3: PEDIDO DE EXAMES */}
            <TabsContent value="exams" className="space-y-4 pt-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-blue-600">
                    <FlaskConical className="h-5 w-5" /> Solicitação de Exames Complementares
                  </CardTitle>
                  <CardDescription>Solicite exames laboratoriais, de imagem ou ultrassonografia.</CardDescription>
                </CardHeader>
                <CardContent>
                  <FormField control={form.control} name="labExamsRequested" render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <Textarea 
                          rows={6} 
                          className="font-mono text-sm" 
                          placeholder="Solicito:&#10;- Hemograma Completo&#10;- Glicemia de Jejum&#10;- Ultrassonografia Abdominal Total" 
                          {...field} 
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </CardContent>
              </Card>
            </TabsContent>

            {/* TAB 4: LAUDOS E ATESTADOS */}
            <TabsContent value="reports" className="space-y-4 pt-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-amber-600">
                    <FileText className="h-5 w-5" /> Atestados & Laudos Médicos
                  </CardTitle>
                  <CardDescription>Emita atestados de comparecimento, afastamento ou parecer técnico.</CardDescription>
                </CardHeader>
                <CardContent>
                  <FormField control={form.control} name="reportsAndCertificates" render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <Textarea 
                          rows={6} 
                          placeholder="Atesto para os devidos fins que o(a) paciente necessita de 02 (dois) dias de repouso por motivo de saúde." 
                          {...field} 
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </CardContent>
              </Card>
            </TabsContent>

            {/* TAB 5: ENCAMINHAMENTOS */}
            <TabsContent value="referrals" className="space-y-4 pt-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-purple-600">
                    <Share2 className="h-5 w-5" /> Encaminhamentos Especiais
                  </CardTitle>
                  <CardDescription>Encaminhe o paciente para outras especialidades ou fisioterapia.</CardDescription>
                </CardHeader>
                <CardContent>
                  <FormField control={form.control} name="referrals" render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <Textarea 
                          rows={6} 
                          placeholder="Encaminho paciente ao Cardiologista para avaliação de risco cirúrgico." 
                          {...field} 
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </CardContent>
              </Card>
            </TabsContent>

            {/* TAB 6: INSUMOS E PRODUTOS UTILIZADOS */}
            <TabsContent value="products" className="space-y-4 pt-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-cyan-600">
                    <Package className="h-5 w-5" /> Produtos & Insumos Utilizados no Procedimento
                  </CardTitle>
                  <CardDescription>Lance os materiais consumidos para controle de estoque e cobrança.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-muted/30 p-3 rounded-lg border">
                    <div className="md:col-span-2 space-y-1">
                      <FormLabel className="text-xs">Nome do Produto / Insumo</FormLabel>
                      <Input 
                        placeholder="Ex: Luva estéril, Seringa 5ml, Fio de sutura..." 
                        value={newProductName} 
                        onChange={(e) => setNewProductName(e.target.value)} 
                      />
                    </div>
                    <div className="space-y-1">
                      <FormLabel className="text-xs">Quantidade</FormLabel>
                      <Input 
                        type="number" 
                        value={newProductQty} 
                        onChange={(e) => setNewProductQty(e.target.value)} 
                      />
                    </div>
                    <div className="flex items-end">
                      <Button type="button" onClick={handleAddProduct} className="w-full bg-cyan-600 hover:bg-cyan-700 text-white font-bold">
                        <Plus className="h-4 w-4 mr-1" /> Adicionar
                      </Button>
                    </div>
                  </div>

                  <div className="border rounded-lg overflow-hidden">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/50 border-b">
                        <tr>
                          <th className="text-left py-2 px-3 text-xs font-bold uppercase">Item</th>
                          <th className="text-center py-2 px-3 text-xs font-bold uppercase">Qtd</th>
                          <th className="text-right py-2 px-3 text-xs font-bold uppercase">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {productsUsed.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="text-center py-6 text-muted-foreground text-xs italic">
                              Nenhum insumo adicionado a esta consulta.
                            </td>
                          </tr>
                        ) : (
                          productsUsed.map((prod) => (
                            <tr key={prod.id}>
                              <td className="py-2.5 px-3 font-medium">{prod.name}</td>
                              <td className="py-2.5 px-3 text-center">{prod.qty}</td>
                              <td className="py-2.5 px-3 text-right">
                                <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => handleRemoveProduct(prod.id)}>
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>

          {/* Footer Fixo de Ações */}
          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button type="button" variant="ghost" onClick={onCancel} disabled={isSubmitting}>Descartar</Button>
            <Button type="submit" className="h-12 px-8 bg-emerald-600 hover:bg-emerald-700 text-white font-bold" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Finalizar Atendimento Médico
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}
