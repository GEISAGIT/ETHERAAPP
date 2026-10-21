'use client';

import { useState, useMemo } from 'react';
import type { Patient, Consultation } from '@/lib/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Search, UserRound, Calendar, FileText, ChevronRight, AlertCircle, Phone, Fingerprint, Users, History } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';

function formatDateSafe(dateVal: any, formatPattern: string = 'dd/MM/yyyy'): string {
  if (!dateVal) return 'Não informada';
  try {
    if (typeof dateVal.toDate === 'function') {
      return format(dateVal.toDate(), formatPattern, { locale: ptBR });
    }
    if (dateVal.seconds) {
      return format(new Date(dateVal.seconds * 1000), formatPattern, { locale: ptBR });
    }
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return 'Não informada';
    return format(d, formatPattern, { locale: ptBR });
  } catch {
    return 'Não informada';
  }
}

interface PatientClinicalRecordProps {
  patientId: string | null;
  consultations: Consultation[];
  patients?: Patient[];
}

export function PatientClinicalRecord({ patientId, consultations, patients: propPatients }: PatientClinicalRecordProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [localSelectedPatientId, setLocalSelectedPatientId] = useState<string | null>(patientId);
  const firestore = useFirestore();

  const patientsQuery = useMemoFirebase(() => {
    if (!firestore || (propPatients && propPatients.length > 0)) return null;
    return query(collection(firestore, 'patients'), orderBy('fullName', 'asc'));
  }, [firestore, propPatients]);

  const { data: queriedPatients } = useCollection<Patient>(patientsQuery);
  const effectivePatients = (propPatients && propPatients.length > 0) ? propPatients : (queriedPatients || []);

  const selectedPatient = useMemo(() => {
    return effectivePatients.find(p => p.id === (localSelectedPatientId || patientId));
  }, [effectivePatients, localSelectedPatientId, patientId]);

  const patientHistory = useMemo(() => {
    const id = localSelectedPatientId || patientId;
    if (!id) return [];
    return consultations
      .filter(c => c.patientId === id)
      .sort((a, b) => {
        const timeA = a.date?.toMillis ? a.date.toMillis() : (a.date?.seconds ? a.date.seconds * 1000 : (a.date ? new Date(a.date as any).getTime() : 0));
        const timeB = b.date?.toMillis ? b.date.toMillis() : (b.date?.seconds ? b.date.seconds * 1000 : (b.date ? new Date(b.date as any).getTime() : 0));
        return timeB - timeA;
      });
  }, [consultations, localSelectedPatientId, patientId]);

  const filteredPatients = useMemo(() => {
    if (!searchTerm.trim()) return effectivePatients;
    const term = searchTerm.toLowerCase();
    return effectivePatients.filter(p => 
      (p.fullName || '').toLowerCase().includes(term) || 
      (p.cpf || '').includes(term)
    );
  }, [effectivePatients, searchTerm]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
      {/* Coluna 1: Lista de Pacientes / Pesquisa */}
      <div className="space-y-4">
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input 
            placeholder="Buscar paciente por nome ou CPF..." 
            className="pl-8" 
            value={searchTerm} 
            onChange={(e) => setSearchTerm(e.target.value)} 
          />
        </div>
        <Card className="max-h-[600px] overflow-hidden flex flex-col">
          <CardHeader className="bg-muted/30 py-3">
            <CardTitle className="text-sm uppercase tracking-widest font-bold">Prontuários</CardTitle>
          </CardHeader>
          <CardContent className="p-0 flex-1 overflow-y-auto">
            <div className="divide-y">
              {filteredPatients.map(p => (
                <button
                  key={p.id}
                  onClick={() => setLocalSelectedPatientId(p.id)}
                  className={cn(
                    "w-full text-left p-4 hover:bg-muted/50 transition-colors flex items-center justify-between group",
                    (localSelectedPatientId || patientId) === p.id && "bg-primary/5 border-l-4 border-l-primary"
                  )}
                >
                  <div className="flex flex-col">
                    <span className="font-bold text-sm">{p.fullName}</span>
                    <span className="text-[10px] text-muted-foreground font-mono">CPF: {p.cpf}</span>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Coluna 2 e 3: Ficha Clínica e Evolução */}
      <div className="lg:col-span-2 space-y-6">
        {selectedPatient ? (
          <>
            {/* Header Ficha */}
            <div className="bg-card border rounded-2xl p-6 shadow-sm flex flex-col md:flex-row gap-6 items-start md:items-center">
              <div className="h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center border-2 border-primary/20 shrink-0">
                <UserRound className="h-10 w-10 text-primary" />
              </div>
              <div className="flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-2xl font-bold font-headline">{selectedPatient.fullName}</h2>
                  <Badge variant="outline" className="text-[10px] uppercase">{selectedPatient.gender === 'male' ? 'Masc' : 'Fem'}</Badge>
                  <Badge variant="outline" className="text-[10px] bg-red-500/10 text-red-600 border-red-200">Tipo: {selectedPatient.bloodType || 'N/A'}</Badge>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-xs">
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <Fingerprint className="h-3.5 w-3.5" /> {selectedPatient.cpf}
                  </div>
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <Calendar className="h-3.5 w-3.5" /> {formatDateSafe(selectedPatient.birthDate, 'dd/MM/yyyy')}
                  </div>
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <Phone className="h-3.5 w-3.5" /> {selectedPatient.phone || 'Não informado'}
                  </div>
                </div>
              </div>
            </div>

            {/* Informações Críticas */}
            {selectedPatient.allergies && (
              <div className="bg-red-50 border border-red-200 p-4 rounded-xl flex gap-3 animate-pulse">
                <AlertCircle className="h-5 w-5 text-red-600 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-red-800 uppercase tracking-wider">Alergias Detectadas</p>
                  <p className="text-sm font-medium text-red-900">{selectedPatient.allergies}</p>
                </div>
              </div>
            )}

            {/* Linha do Tempo de Evolução */}
            <div className="space-y-4">
              <h3 className="font-bold text-sm uppercase tracking-widest text-primary flex items-center gap-2">
                <History className="h-4 w-4" /> Evolução Clínica Cronológica & Histórico Prontuário
              </h3>
              
              <div className="space-y-6 relative before:absolute before:inset-0 before:ml-5 before:-translate-x-px before:h-full before:w-0.5 before:bg-gradient-to-b before:from-primary/20 before:via-primary/20 before:to-transparent">
                {patientHistory.length === 0 ? (
                  <div className="text-center py-10 text-muted-foreground italic">Nenhuma evolução registrada para este paciente.</div>
                ) : (
                  patientHistory.map((cons, idx) => (
                    <div key={cons.id} className="relative flex items-start gap-6 group">
                      <div className="absolute left-0 mt-1 h-10 w-10 rounded-full border-2 border-primary/20 bg-background flex items-center justify-center shrink-0 group-hover:border-primary group-hover:scale-110 transition-all z-10">
                        <FileText className="h-5 w-5 text-primary" />
                      </div>
                      <Card className="ml-12 flex-1 hover:shadow-md transition-all border-primary/10 overflow-hidden">
                        <CardHeader className="py-3 px-4 bg-muted/30 flex flex-row items-center justify-between border-b">
                          <div>
                            <CardTitle className="text-sm font-bold">{formatDateSafe(cons.date, "dd 'de' MMMM 'de' yyyy 'às' HH:mm")}</CardTitle>
                            <CardDescription className="text-xs">Atendimento com Dr(a). {cons.professionalName || 'Médico Responsável'}</CardDescription>
                          </div>
                          {cons.diagnosis && (
                            <Badge variant="outline" className="text-xs font-semibold bg-primary/5 text-primary border-primary/20">
                              {cons.diagnosis}
                            </Badge>
                          )}
                        </CardHeader>
                        <CardContent className="p-4 space-y-4">
                          {/* Sinais vitais se houver */}
                          {cons.vitals && (cons.vitals.bloodPressure || cons.vitals.heartRate || cons.vitals.weight) && (
                            <div className="flex flex-wrap items-center gap-3 p-2.5 rounded-lg bg-primary/5 border text-xs">
                              {cons.vitals.bloodPressure && <span><strong>PA:</strong> {cons.vitals.bloodPressure}</span>}
                              {cons.vitals.heartRate && <span><strong>FC:</strong> {cons.vitals.heartRate} bpm</span>}
                              {cons.vitals.temperature && <span><strong>Temp:</strong> {cons.vitals.temperature} °C</span>}
                              {cons.vitals.weight && <span><strong>Peso:</strong> {cons.vitals.weight} Kg</span>}
                            </div>
                          )}

                          <div className="space-y-1">
                            <p className="text-[10px] font-bold uppercase text-primary tracking-wider">Evolução do Dia:</p>
                            <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-line">{cons.evolution}</p>
                          </div>
                          
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-dashed">
                            {cons.prescription && (
                              <div className="bg-emerald-50/50 dark:bg-emerald-950/20 p-2.5 rounded-lg border border-emerald-200/50">
                                <p className="text-[10px] font-bold uppercase text-emerald-700">Prescrição Médica:</p>
                                <p className="text-xs font-mono whitespace-pre-line text-emerald-950 dark:text-emerald-300 mt-1">{cons.prescription}</p>
                              </div>
                            )}

                            {cons.labExamsRequested && (
                              <div className="bg-blue-50/50 dark:bg-blue-950/20 p-2.5 rounded-lg border border-blue-200/50">
                                <p className="text-[10px] font-bold uppercase text-blue-700">Exames Solicitados:</p>
                                <p className="text-xs font-mono whitespace-pre-line text-blue-950 dark:text-blue-300 mt-1">{cons.labExamsRequested}</p>
                              </div>
                            )}

                            {cons.reportsAndCertificates && (
                              <div className="bg-amber-50/50 dark:bg-amber-950/20 p-2.5 rounded-lg border border-amber-200/50">
                                <p className="text-[10px] font-bold uppercase text-amber-700">Atestados / Laudos:</p>
                                <p className="text-xs whitespace-pre-line text-amber-950 dark:text-amber-300 mt-1">{cons.reportsAndCertificates}</p>
                              </div>
                            )}

                            {cons.referrals && (
                              <div className="bg-purple-50/50 dark:bg-purple-950/20 p-2.5 rounded-lg border border-purple-200/50">
                                <p className="text-[10px] font-bold uppercase text-purple-700">Encaminhamentos:</p>
                                <p className="text-xs whitespace-pre-line text-purple-950 dark:text-purple-300 mt-1">{cons.referrals}</p>
                              </div>
                            )}
                          </div>

                          {cons.productsUsed && cons.productsUsed.length > 0 && (
                            <div className="pt-2 border-t text-xs">
                              <p className="text-[10px] font-bold uppercase text-cyan-700 mb-1">Insumos Utilizados:</p>
                              <div className="flex flex-wrap gap-1.5">
                                {cons.productsUsed.map((prod: any, pIdx: number) => (
                                  <Badge key={pIdx} variant="secondary" className="text-[10px] bg-cyan-50 text-cyan-800 border-cyan-200">
                                    {prod.name} ({prod.qty}x)
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="flex h-[500px] items-center justify-center border-2 border-dashed rounded-3xl bg-muted/5">
            <div className="text-center space-y-2 opacity-40">
              <Users className="h-16 w-16 mx-auto mb-4" />
              <p className="text-xl font-bold">Selecione um paciente</p>
              <p className="text-sm">Consulte o histórico clínico e evolução do prontuário.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
