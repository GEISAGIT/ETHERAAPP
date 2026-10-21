'use client';

import React, { useState } from 'react';
import { useFirebase } from '@/firebase/provider';
import { doc, setDoc, Timestamp } from 'firebase/firestore';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { 
  Sparkles, 
  CheckCircle2, 
  AlertTriangle, 
  Calendar, 
  Users, 
  UserPlus, 
  DollarSign, 
  Package, 
  CheckSquare, 
  Loader2, 
  ArrowRight,
  ShieldAlert
} from 'lucide-react';
import Link from 'next/link';

export function SeedDemoClient() {
  const { firestore, user, isUserLoading } = useFirebase();
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentStep, setCurrentStep] = useState<string>('');
  const [completedSteps, setCompletedSteps] = useState<string[]>([]);
  const [isSuccess, setIsSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const targetProjectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'Não identificado';

  const stepsList = [
    { id: 'specialties', label: 'Especialidades Médicas (Dermatologia, Estética, Nutrição)' },
    { id: 'professionals', label: 'Profissionais de Saúde (2 Médicos com CRM e Agenda)' },
    { id: 'patients', label: 'Pacientes de Exemplo (3 fichas completas com anamnese)' },
    { id: 'appointments', label: 'Agenda & Calendário (4 agendamentos para hoje e amanhã)' },
    { id: 'consultations', label: 'Prontuários Clínicos (Histórico, Exame Físico e Prescrição)' },
    { id: 'supplies', label: 'Estoque & Almoxarifado (Toxina, Ácido Hialurônico, Luvas)' },
    { id: 'finance', label: 'Financeiro & Lançamentos (Receitas, Despesas e Categorias)' },
    { id: 'team', label: 'RH & Kanban de Atividades (Equipe e 3 tarefas)' },
  ];

  const handleSeed = async () => {
    if (!firestore || !user) {
      setErrorMsg('Você precisa estar logado para popular a base de dados.');
      return;
    }

    setIsRunning(true);
    setProgress(5);
    setErrorMsg(null);
    setCompletedSteps([]);
    setIsSuccess(false);

    try {
      const now = Timestamp.fromDate(new Date());
      const authorId = user.uid;
      const authorName = user.displayName || user.email?.split('@')[0] || 'Administrador';

      // 1. Especialidades
      setCurrentStep('Criando Especialidades Médicas...');
      const specs = [
        { id: 'spec-dermato', name: 'Dermatologia Clínica', description: 'Diagnóstico e tratamento de doenças da pele, cabelos e unhas.' },
        { id: 'spec-estetica', name: 'Estética Avançada', description: 'Procedimentos estéticos injetáveis e rejuvenescimento facial.' },
        { id: 'spec-nutricao', name: 'Nutrição Clínica', description: 'Acompanhamento nutricional e planos alimentares personalizados.' },
      ];
      for (const spec of specs) {
        await setDoc(doc(firestore, 'specialties', spec.id), { ...spec, createdAt: now, updatedAt: now });
      }
      setCompletedSteps(prev => [...prev, 'specialties']);
      setProgress(15);

      // 2. Profissionais
      setCurrentStep('Cadastrando Profissionais de Saúde...');
      const availabilityWeek = {
        1: { active: true, start: '08:00', end: '18:00', interval: 30 },
        2: { active: true, start: '08:00', end: '18:00', interval: 30 },
        3: { active: true, start: '08:00', end: '18:00', interval: 30 },
        4: { active: true, start: '08:00', end: '18:00', interval: 30 },
        5: { active: true, start: '08:00', end: '18:00', interval: 30 },
      };

      const profs = [
        {
          id: 'prof-mariana',
          fullName: 'Dra. Mariana Vasconcelos',
          email: 'mariana.vasconcelos@clinicaethera.com',
          phone: '(11) 98765-4321',
          council: 'CRM',
          councilNumber: '184920',
          councilState: 'SP',
          rqe: '84921',
          specialty: 'Dermatologia Clínica',
          status: 'active',
          availability: availabilityWeek,
        },
        {
          id: 'prof-lucas',
          fullName: 'Dr. Lucas Martins',
          email: 'lucas.martins@clinicaethera.com',
          phone: '(11) 97654-3210',
          council: 'CRM',
          councilNumber: '192304',
          councilState: 'SP',
          rqe: '91023',
          specialty: 'Estética Avançada',
          status: 'active',
          availability: availabilityWeek,
        }
      ];
      for (const prof of profs) {
        await setDoc(doc(firestore, 'professionals', prof.id), { ...prof, createdAt: now, updatedAt: now });
      }
      setCompletedSteps(prev => [...prev, 'professionals']);
      setProgress(30);

      // 3. Pacientes
      setCurrentStep('Cadastrando Pacientes com prontuários...');
      const patients = [
        {
          id: 'pat-anapaula',
          fullName: 'Ana Paula Ferreira',
          cpf: '345.892.108-44',
          birthDate: Timestamp.fromDate(new Date(1992, 4, 15)),
          gender: 'female',
          bloodType: 'A+',
          phone: '(11) 99123-4567',
          email: 'anapaula.ferreira@gmail.com',
          address: { zipCode: '01310-100', street: 'Avenida Paulista', number: '1500', complement: 'Apto 82', district: 'Bela Vista', city: 'São Paulo', state: 'SP' },
          allergies: 'Dipirona e Frutos do mar',
          chronicConditions: 'Nenhuma',
          clinicalNotes: 'Paciente busca tratamento para rejuvenescimento facial e controle de melasma.',
          status: 'active',
          createdBy: authorId,
        },
        {
          id: 'pat-carlos',
          fullName: 'Carlos Eduardo Silva',
          cpf: '219.458.730-12',
          birthDate: Timestamp.fromDate(new Date(1985, 9, 28)),
          gender: 'male',
          bloodType: 'O+',
          phone: '(11) 98877-6655',
          email: 'carlos.silva85@outlook.com',
          address: { zipCode: '04538-133', street: 'Rua Joaquim Floriano', number: '466', complement: 'Sala 501', district: 'Itaim Bibi', city: 'São Paulo', state: 'SP' },
          allergies: 'Nenhuma conhecida',
          clinicalNotes: 'Acompanhamento preventivo dermatológico de rotina.',
          status: 'active',
          createdBy: authorId,
        },
        {
          id: 'pat-juliana',
          fullName: 'Juliana Mendes Castro',
          cpf: '412.339.808-95',
          birthDate: Timestamp.fromDate(new Date(1998, 2, 10)),
          gender: 'female',
          bloodType: 'B+',
          phone: '(11) 97412-3399',
          email: 'juliana.mcastro@gmail.com',
          address: { zipCode: '05425-070', street: 'Rua dos Pinheiros', number: '800', district: 'Pinheiros', city: 'São Paulo', state: 'SP' },
          allergies: 'Penicilina',
          status: 'active',
          createdBy: authorId,
        }
      ];
      for (const pat of patients) {
        await setDoc(doc(firestore, 'patients', pat.id), { ...pat, createdAt: now, updatedAt: now });
      }
      setCompletedSteps(prev => [...prev, 'patients']);
      setProgress(45);

      // 4. Agendamentos
      setCurrentStep('Preenchendo a Agenda e Calendário...');
      const today = new Date();
      
      const setHour = (d: Date, h: number, m: number) => {
        const copy = new Date(d);
        copy.setHours(h, m, 0, 0);
        return Timestamp.fromDate(copy);
      };

      const tomorrow = new Date(Date.now() + 86400000);

      const appointments = [
        {
          id: 'app-1',
          patientId: 'pat-anapaula',
          patientName: 'Ana Paula Ferreira',
          patientPhone: '(11) 99123-4567',
          professionalId: 'prof-mariana',
          professionalName: 'Dra. Mariana Vasconcelos',
          serviceName: 'Aplicação de Toxina Botulínica',
          startTime: setHour(today, 9, 0),
          endTime: setHour(today, 9, 45),
          status: 'finished',
          notes: 'Paciente pontual. Procedimento realizado com sucesso.',
          createdBy: authorId,
        },
        {
          id: 'app-2',
          patientId: 'pat-carlos',
          patientName: 'Carlos Eduardo Silva',
          patientPhone: '(11) 98877-6655',
          professionalId: 'prof-lucas',
          professionalName: 'Dr. Lucas Martins',
          serviceName: 'Consulta Dermatológica de Rotina',
          startTime: setHour(today, 11, 30),
          endTime: setHour(today, 12, 15),
          status: 'in_progress',
          notes: 'Em atendimento na sala 1.',
          createdBy: authorId,
        },
        {
          id: 'app-3',
          patientId: 'pat-juliana',
          patientName: 'Juliana Mendes Castro',
          patientPhone: '(11) 97412-3399',
          professionalId: 'prof-mariana',
          professionalName: 'Dra. Mariana Vasconcelos',
          serviceName: 'Preenchimento Labial',
          startTime: setHour(today, 14, 0),
          endTime: setHour(today, 15, 0),
          status: 'confirmed',
          notes: 'Confirmado por WhatsApp.',
          createdBy: authorId,
        },
        {
          id: 'app-4',
          patientId: 'pat-anapaula',
          patientName: 'Ana Paula Ferreira',
          patientPhone: '(11) 99123-4567',
          professionalId: 'prof-lucas',
          professionalName: 'Dr. Lucas Martins',
          serviceName: 'Retorno / Avaliação de Procedimento',
          startTime: setHour(tomorrow, 10, 0),
          endTime: setHour(tomorrow, 10, 30),
          status: 'scheduled',
          notes: 'Revisão pós 15 dias.',
          createdBy: authorId,
        }
      ];
      for (const app of appointments) {
        await setDoc(doc(firestore, 'appointments', app.id), { ...app, createdAt: now, updatedAt: now });
      }
      setCompletedSteps(prev => [...prev, 'appointments']);
      setProgress(60);

      // 5. Consultas / Prontuários
      setCurrentStep('Gerando Prontuários e Anamneses...');
      const consultation = {
        id: 'cons-anapaula',
        patientId: 'pat-anapaula',
        patientName: 'Ana Paula Ferreira',
        appointmentId: 'app-1',
        professionalId: 'prof-mariana',
        professionalName: 'Dra. Mariana Vasconcelos',
        date: setHour(today, 9, 0),
        anamnesis: {
          chiefComplaint: 'Linhas de expressão na região da testa e glabela incomodando ao sorrir.',
          historyOfPresentIllness: 'Refere que há cerca de 1 ano nota piora das rugas dinâmicas frontais. Deseja suavizar sem perder a naturalidade.',
          pastMedicalHistory: 'Sem comorbidades sistêmicas. Alérgica a dipirona.',
          familyHistory: 'Mãe com histórico de melasma.',
          socialHistory: 'Nega tabagismo. Uso diário de protetor solar FPS 50.',
        },
        vitals: {
          bloodPressure: '120/80 mmHg',
          heartRate: '72 bpm',
          temperature: '36.5°C',
          weight: '62 kg',
          height: '1.68 m',
        },
        physicalExam: 'Pele fototipo III, boa elasticidade, rítides dinâmicas em região frontal e periorbital.',
        diagnosis: 'Rítides dinâmicas moderadas (terço superior da face).',
        prescription: 'Aplicação de Toxina Botulínica 50U em terço superior da face. Evitar atividade física intensa por 24h. Não deitar nas primeiras 4 horas. Retorno agendado para 15 dias.',
        productsUsed: [{ id: 'stock-inj-1', name: 'Toxina Botulínica 100U', qty: 0.5, unitPrice: 450 }],
        evolution: 'Procedimento realizado sem intercorrências. Ótima tolerância da paciente, aplicação tranquila.',
        status: 'completed',
        createdAt: now,
        updatedAt: now,
      };
      await setDoc(doc(firestore, 'consultations', consultation.id), consultation);
      setCompletedSteps(prev => [...prev, 'consultations']);
      setProgress(70);

      // 6. Almoxarifado e Estoque
      setCurrentStep('Configurando Estoque e Insumos...');
      await setDoc(doc(firestore, 'storageLocations', 'loc-central'), {
        userId: authorId,
        name: 'Almoxarifado Principal',
        description: 'Armazenamento climatizado central da clínica',
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(firestore, 'storageLocations', 'loc-sala1'), {
        userId: authorId,
        name: 'Sala de Procedimentos 1',
        description: 'Frigobar e armário de insumos rápidos',
        createdAt: now,
        updatedAt: now,
      });

      await setDoc(doc(firestore, 'stockCategories', 'cat-injetaveis'), {
        name: 'Injetáveis',
        subCategories: [
          { id: 'sub-toxinas', name: 'Toxinas', options: [{ id: 'opt-100u', name: '100U' }] },
          { id: 'sub-preenchedores', name: 'Preenchedores', options: [{ id: 'opt-ah', name: 'Ácido Hialurônico' }] }
        ]
      });

      await setDoc(doc(firestore, 'stockCategories', 'cat-descartaveis'), {
        name: 'Descartáveis',
        subCategories: [
          { id: 'sub-luvas', name: 'Luvas', options: [{ id: 'opt-p', name: 'Tamanho P' }] },
          { id: 'sub-seringas', name: 'Seringas e Agulhas', options: [{ id: 'opt-3ml', name: '3ml' }] }
        ]
      });

      const stockItems = [
        {
          id: 'stock-inj-1',
          code: 'INJ-001',
          name: 'Toxina Botulínica 100U',
          category: 'Injetáveis',
          subCategory: 'Toxinas',
          derivation: '100U',
          quantity: 12,
          minQuantity: 4,
          unit: 'Frasco',
          locationId: 'loc-central',
          locationName: 'Almoxarifado Principal',
          batch: 'LT-2024-88',
          supplier: 'Allergan Aesthetics',
          updatedAt: now,
          updatedBy: authorId,
        },
        {
          id: 'stock-inj-2',
          code: 'INJ-002',
          name: 'Ácido Hialurônico 1ml (Ultra)',
          category: 'Injetáveis',
          subCategory: 'Preenchedores',
          derivation: 'Ácido Hialurônico',
          quantity: 8,
          minQuantity: 3,
          unit: 'Seringa 1ml',
          locationId: 'loc-central',
          locationName: 'Almoxarifado Principal',
          batch: 'AH-9912',
          supplier: 'Galderma',
          updatedAt: now,
          updatedBy: authorId,
        },
        {
          id: 'stock-desc-1',
          code: 'MAT-010',
          name: 'Luvas Nitrílicas Sem Pó - Tam P',
          category: 'Descartáveis',
          subCategory: 'Luvas',
          derivation: 'Tamanho P',
          quantity: 25,
          minQuantity: 10,
          unit: 'Caixa 100un',
          locationId: 'loc-sala1',
          locationName: 'Sala de Procedimentos 1',
          batch: 'LV-2024',
          supplier: 'Medix',
          updatedAt: now,
          updatedBy: authorId,
        },
        {
          id: 'stock-desc-2',
          code: 'MAT-015',
          name: 'Seringa Descartável 3ml com Agulha 30G',
          category: 'Descartáveis',
          subCategory: 'Seringas e Agulhas',
          derivation: '3ml',
          quantity: 150,
          minQuantity: 50,
          unit: 'Unidade',
          locationId: 'loc-sala1',
          locationName: 'Sala de Procedimentos 1',
          batch: 'SR-4410',
          supplier: 'BD Medical',
          updatedAt: now,
          updatedBy: authorId,
        }
      ];
      for (const item of stockItems) {
        await setDoc(doc(firestore, 'stock', item.id), item);
      }
      setCompletedSteps(prev => [...prev, 'supplies']);
      setProgress(85);

      // 7. Financeiro (Categorias, Receitas e Despesas)
      setCurrentStep('Lançando Receitas e Despesas no Financeiro...');
      const incomeCats = [
        { id: 'inc-cat-1', name: 'Procedimentos Injetáveis', description: 'Toxina botulínica e preenchedores' },
        { id: 'inc-cat-2', name: 'Consultas Médicas', description: 'Consultas de rotina e avaliações dermatológicas' },
        { id: 'inc-cat-3', name: 'Venda de Cosméticos e Homecare', description: 'Protetor solar e cosmecêuticos' },
      ];
      for (const cat of incomeCats) {
        await setDoc(doc(firestore, 'incomeCategories', cat.id), cat);
      }

      await setDoc(doc(firestore, 'expenseCategoryGroups', 'exp-grp-1'), {
        name: 'Despesas Operacionais',
        categories: [
          { id: 'cat-aluguel', name: 'Aluguel e Condomínio', subCategories: [{ id: 'sub-aluguel', name: 'Aluguel Sala' }] },
          { id: 'cat-software', name: 'Software e Telefonia', subCategories: [{ id: 'sub-soft', name: 'Licenças e Sistema' }] },
          { id: 'cat-insumos', name: 'Compra de Insumos e Injetáveis', subCategories: [{ id: 'sub-toxina', name: 'Toxina e Preenchedores' }] }
        ]
      });

      const dayMs = 86400000;
      const incomes = [
        {
          id: 'inc-1',
          userId: authorId,
          createdByName: authorName,
          date: Timestamp.fromDate(new Date(Date.now() - 2 * dayMs)),
          description: 'Procedimento Toxina Botulínica - Ana Paula Ferreira',
          amount: 1850.00,
          type: 'income',
          category: 'Procedimentos Injetáveis',
          notes: 'Pago via PIX à vista',
        },
        {
          id: 'inc-2',
          userId: authorId,
          createdByName: authorName,
          date: Timestamp.fromDate(new Date(Date.now() - 1 * dayMs)),
          description: 'Consulta Dermatológica - Carlos Eduardo Silva',
          amount: 450.00,
          type: 'income',
          category: 'Consultas Médicas',
          notes: 'Cartão de crédito',
        },
        {
          id: 'inc-3',
          userId: authorId,
          createdByName: authorName,
          date: now,
          description: 'Protocolo Rejuvenescimento Facial Completo',
          amount: 3200.00,
          type: 'income',
          category: 'Procedimentos Injetáveis',
          notes: 'Parcelado 3x',
        },
        {
          id: 'inc-4',
          userId: authorId,
          createdByName: authorName,
          date: now,
          description: 'Kit Homecare Antioxidante + Protetor FPS 50',
          amount: 380.00,
          type: 'income',
          category: 'Venda de Cosméticos e Homecare',
        }
      ];
      for (const inc of incomes) {
        await setDoc(doc(firestore, 'incomes', inc.id), inc);
      }

      const expenses = [
        {
          id: 'exp-1',
          userId: authorId,
          createdByName: authorName,
          date: Timestamp.fromDate(new Date(Date.now() - 3 * dayMs)),
          description: 'Reposição de Insumos e Toxina Botulínica (Allergan)',
          amount: 2450.00,
          type: 'expense',
          category: 'Compra de Insumos e Injetáveis',
          costType: 'variable',
          notes: 'NF-e 88123',
        },
        {
          id: 'exp-2',
          userId: authorId,
          createdByName: authorName,
          date: Timestamp.fromDate(new Date(Date.now() - 4 * dayMs)),
          description: 'Aluguel e Condomínio - Unidade Clínica',
          amount: 3800.00,
          type: 'expense',
          category: 'Aluguel e Condomínio',
          costType: 'fixed',
          notes: 'Boleto quitado',
        },
        {
          id: 'exp-3',
          userId: authorId,
          createdByName: authorName,
          date: Timestamp.fromDate(new Date(Date.now() - 1 * dayMs)),
          description: 'Assinatura Plataforma & Prontuário Digital',
          amount: 290.00,
          type: 'expense',
          category: 'Software e Telefonia',
          costType: 'fixed',
        }
      ];
      for (const exp of expenses) {
        await setDoc(doc(firestore, 'expenses', exp.id), exp);
      }
      setCompletedSteps(prev => [...prev, 'finance']);
      setProgress(95);

      // 8. Equipe RH e Atividades (Kanban)
      setCurrentStep('Cadastrando Equipe e Tarefas Kanban...');
      const employees = [
        {
          id: 'emp-camila',
          userId: authorId,
          fullName: 'Camila Rocha',
          cpf: '445.123.890-55',
          email: 'camila.recepcao@clinicaethera.com',
          phone: '(11) 98111-2233',
          position: 'Recepcionista e Secretária Clínica',
          department: 'Atendimento',
          status: 'active',
          regimeType: 'CLT',
          overtimePolicy: 'time_bank',
          createdAt: Timestamp.fromDate(new Date(2024, 0, 15)),
          updatedAt: now,
        },
        {
          id: 'emp-fernanda',
          userId: authorId,
          fullName: 'Fernanda Alves',
          cpf: '312.984.550-71',
          email: 'fernanda.enfermagem@clinicaethera.com',
          phone: '(11) 97222-3344',
          position: 'Enfermeira Esteta',
          department: 'Clínico',
          status: 'active',
          regimeType: 'CLT',
          overtimePolicy: 'overtime',
          createdAt: Timestamp.fromDate(new Date(2023, 5, 1)),
          updatedAt: now,
        }
      ];
      for (const emp of employees) {
        await setDoc(doc(firestore, 'employees', emp.id), emp);
      }

      const activities = [
        {
          id: 'act-1',
          title: 'Conferir reposição de estoque de toxinas',
          description: 'Checar conferência de lotes e temperatura do frigobar no almoxarifado.',
          status: 'in_progress',
          priority: 'high',
          requesterId: authorId,
          requesterName: authorName,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'act-2',
          title: 'Confirmar consultas de amanhã via WhatsApp',
          description: 'Enviar mensagem de lembrete com horário e endereço para os pacientes agendados.',
          status: 'pending',
          priority: 'medium',
          requesterId: authorId,
          requesterName: authorName,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'act-3',
          title: 'Conciliação e relatórios financeiros do mês',
          description: 'Exportar extratos de receitas e despesas para envio à contabilidade.',
          status: 'completed',
          priority: 'low',
          requesterId: authorId,
          requesterName: authorName,
          createdAt: now,
          updatedAt: now,
        }
      ];
      for (const act of activities) {
        await setDoc(doc(firestore, 'activities', act.id), act);
      }
      setCompletedSteps(prev => [...prev, 'team']);
      setProgress(100);
      setIsSuccess(true);
      setCurrentStep('Concluído com sucesso!');
    } catch (err: any) {
      console.error('Erro ao popular dados de demo:', err);
      setErrorMsg(err.message || 'Falha ao gravar os dados. Verifique suas permissões no Firestore.');
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
            <Sparkles className="h-7 w-7" />
          </div>
          <div>
            <h1 className="font-headline text-3xl font-bold tracking-tight">
              Gerador de Dados de Demonstração
            </h1>
            <p className="text-muted-foreground text-sm">
              Popule este ambiente com uma clínica completa pronta para testes e apresentações.
            </p>
          </div>
        </div>
      </header>

      {/* Alerta de Segurança e Isolamento */}
      <Alert className="border-primary/20 bg-primary/5">
        <ShieldAlert className="h-5 w-5 text-primary" />
        <AlertTitle className="text-primary font-semibold flex items-center gap-2">
          Ambiente Conectado Atual:
          <Badge variant="outline" className="font-mono text-xs font-bold text-primary border-primary/30">
            {targetProjectId}
          </Badge>
        </AlertTitle>
        <AlertDescription className="text-muted-foreground text-xs mt-1">
          Todos os dados serão gravados <strong>exclusivamente</strong> no projeto acima. Seu sistema original em produção não é afetado.
        </AlertDescription>
      </Alert>

      {/* Resumo do que será criado */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border/60 shadow-sm">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Calendar className="h-3.5 w-3.5 text-primary" />
              Atendimento
            </CardDescription>
            <CardTitle className="text-base font-semibold">4 Consultas</CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-xs text-muted-foreground">
            2 Médicos, 3 Especialidades e agenda para hoje e amanhã.
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Users className="h-3.5 w-3.5 text-primary" />
              Pacientes
            </CardDescription>
            <CardTitle className="text-base font-semibold">3 Prontuários</CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-xs text-muted-foreground">
            Fichas completas com anamnese, exame físico e prescrição.
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <DollarSign className="h-3.5 w-3.5 text-primary" />
              Financeiro
            </CardDescription>
            <CardTitle className="text-base font-semibold">7 Lançamentos</CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-xs text-muted-foreground">
            Receitas de procedimentos e despesas para alimentar o Dashboard.
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Package className="h-3.5 w-3.5 text-primary" />
              Suprimentos
            </CardDescription>
            <CardTitle className="text-base font-semibold">4 Insumos</CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-xs text-muted-foreground">
            Almoxarifado com toxinas, ácido hialurônico e descartáveis.
          </CardContent>
        </Card>
      </div>

      {/* Ação Principal */}
      <Card className="border-primary/20 shadow-md">
        <CardHeader>
          <CardTitle className="font-headline text-lg">Executar Carregamento de Dados</CardTitle>
          <CardDescription>
            Clique no botão abaixo para injetar todos os exemplos no banco de dados. O processo leva cerca de 3 segundos.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {errorMsg && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Erro na Execução</AlertTitle>
              <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
            </Alert>
          )}

          {isSuccess && (
            <Alert className="border-emerald-500/30 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <AlertTitle className="font-bold text-emerald-800 dark:text-emerald-300">
                Dados de Demonstração Gravados com Sucesso!
              </AlertTitle>
              <AlertDescription className="text-xs mt-1 space-y-2">
                <p>O banco <strong>{targetProjectId}</strong> agora está pronto com dados realistas.</p>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button asChild size="sm" variant="outline" className="h-8 text-xs bg-background">
                    <Link href="/operations">
                      Ver Calendário & Pacientes <ArrowRight className="h-3.5 w-3.5 ml-1" />
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="outline" className="h-8 text-xs bg-background">
                    <Link href="/supplies">
                      Ver Estoque <ArrowRight className="h-3.5 w-3.5 ml-1" />
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="outline" className="h-8 text-xs bg-background">
                    <Link href="/dashboard">
                      Ver Dashboard Financeiro <ArrowRight className="h-3.5 w-3.5 ml-1" />
                    </Link>
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          )}

          {(isRunning || progress > 0) && (
            <div className="space-y-2">
              <div className="flex justify-between text-xs text-muted-foreground font-medium">
                <span>{currentStep}</span>
                <span>{progress}%</span>
              </div>
              <Progress value={progress} className="h-2" />
            </div>
          )}

          {/* Checklist dos Módulos */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
            {stepsList.map(step => {
              const isDone = completedSteps.includes(step.id);
              return (
                <div 
                  key={step.id} 
                  className={`flex items-center gap-2 p-2 rounded-lg border transition-all ${
                    isDone 
                      ? 'border-emerald-500/40 bg-emerald-500/5 text-emerald-900 dark:text-emerald-200' 
                      : 'border-border/40 text-muted-foreground'
                  }`}
                >
                  {isDone ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                  ) : (
                    <div className="h-4 w-4 rounded-full border border-muted-foreground/30 flex-shrink-0" />
                  )}
                  <span className="truncate">{step.label}</span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-4 border-t">
            <Button variant="ghost" asChild size="sm">
              <Link href="/settings">Voltar para Configurações</Link>
            </Button>

            <Button 
              onClick={handleSeed} 
              disabled={isRunning || isUserLoading} 
              size="lg"
              className="gap-2 font-semibold shadow-md"
            >
              {isRunning ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Carregando exemplos...
                </>
              ) : isSuccess ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Popular Novamente
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Popular Banco de Dados Agora
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
