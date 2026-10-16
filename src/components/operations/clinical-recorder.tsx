'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import {
  Mic,
  MicOff,
  Square,
  Sparkles,
  Play,
  Pause,
  RotateCcw,
  Copy,
  Check,
  CheckCircle2,
  Wand2,
  FileText,
  Stethoscope,
  Pill,
  Heart,
  Activity,
  AlertCircle,
  Volume2,
  Download,
  FileSignature
} from 'lucide-react';
import type { SummarizeConsultationOutput } from '@/ai/flows/summarize-consultation';

interface ClinicalRecorderProps {
  patientName?: string;
  serviceName?: string;
  professionalName?: string;
  onApplySummary: (summary: SummarizeConsultationOutput) => void;
}

export function ClinicalRecorder({
  patientName = 'Paciente',
  serviceName = 'Consulta Clínica',
  professionalName = '',
  onApplySummary,
}: ClinicalRecorderProps) {
  const { toast } = useToast();

  // Estados de Gravação e Áudio
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);

  // Estados de Transcrição
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isSpeechSupported, setIsSpeechSupported] = useState(true);

  // Estados da IA
  const [isGenerating, setIsGenerating] = useState(false);
  const [summary, setSummary] = useState<SummarizeConsultationOutput | null>(null);
  const [copiedSection, setCopiedSection] = useState<string | null>(null);
  const [appliedCount, setAppliedCount] = useState(0);

  // Refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const recognitionRef = useRef<any>(null);
  const isRecordingRef = useRef(false);

  // Sincroniza ref com estado
  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  // Inicializa suporte a SpeechRecognition
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

      if (!SpeechRecognition) {
        setIsSpeechSupported(false);
      }
    }
  }, []);

  // Timer de gravação
  useEffect(() => {
    if (isRecording && !isPaused) {
      timerIntervalRef.current = setInterval(() => {
        setRecordingTime((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    }

    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, [isRecording, isPaused]);

  // Iniciar Gravação
  const startRecording = async () => {
    try {
      // 1. Obter acesso ao Microfone
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];

      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const url = URL.createObjectURL(audioBlob);
        setAudioUrl(url);
        setAudioBlob(audioBlob);
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start(1000); // Coleta em fatias de 1s

      // 2. Iniciar Reconhecimento de Fala
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

      if (SpeechRecognition) {
        try {
          const recognition = new SpeechRecognition();
          recognitionRef.current = recognition;
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.lang = 'pt-BR';

          recognition.onresult = (event: any) => {
            let currentInterim = '';
            let newFinal = '';

            for (let i = event.resultIndex; i < event.results.length; i++) {
              const transcriptPart = event.results[i][0].transcript;
              if (event.results[i].isFinal) {
                newFinal += transcriptPart + ' ';
              } else {
                currentInterim += transcriptPart;
              }
            }

            if (newFinal) {
              setTranscript((prev) => (prev ? prev + ' ' + newFinal.trim() : newFinal.trim()));
            }
            setInterimTranscript(currentInterim);
          };

          recognition.onerror = (event: any) => {
            console.warn('SpeechRecognition error:', event.error);
          };

          recognition.onend = () => {
            // Auto-reinicia se ainda estiver no modo gravação (SpeechRecognition pode expirar em pausas)
            if (isRecordingRef.current && recognitionRef.current) {
              try {
                recognition.start();
              } catch (_) {}
            }
          };

          recognition.start();
        } catch (speechErr) {
          console.warn('Could not start speech recognition:', speechErr);
        }
      }

      setIsRecording(true);
      setIsPaused(false);
      setRecordingTime(0);

      toast({
        title: 'Gravação Iniciada',
        description: 'Gravando áudio da consulta e transcrevendo em tempo real.',
      });
    } catch (err: any) {
      console.error('Error starting recording:', err);
      toast({
        variant: 'destructive',
        title: 'Permissão de Microfone Negada',
        description: 'Por favor, autorize o uso do microfone no seu navegador para gravar a consulta.',
      });
    }
  };

  // Parar Gravação
  const stopRecording = () => {
    isRecordingRef.current = false;

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (_) {}
      recognitionRef.current = null;
    }

    setIsRecording(false);
    setIsPaused(false);
    setInterimTranscript('');

    toast({
      title: 'Gravação Concluída',
      description: 'Áudio pronto. Você pode revisar a transcrição e gerar o resumo com IA.',
    });
  };

  // Pausar / Retomar Gravação
  const togglePause = () => {
    if (!mediaRecorderRef.current) return;

    if (isPaused) {
      mediaRecorderRef.current.resume();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.start();
        } catch (_) {}
      }
      setIsPaused(false);
    } else {
      mediaRecorderRef.current.pause();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (_) {}
      }
      setIsPaused(true);
    }
  };

  // Limpar gravação e transcrição
  const handleReset = () => {
    stopRecording();
    setTranscript('');
    setInterimTranscript('');
    setAudioUrl(null);
    setAudioBlob(null);
    setRecordingTime(0);
    setSummary(null);
  };

  // Carregar texto de exemplo para teste rápido
  const handleLoadSample = () => {
    const sample = `Médico: Olá ${patientName}, boa tarde. Como posso te ajudar hoje? O que está sentindo?
Paciente: Doutor, estou com uma dor lombar muito forte que começou há cerca de duas semanas. Ela parece que desce pela perna direita quando eu fico muito tempo sentado ou tento carregar peso.
Médico: Entendi. Teve febre, dormência ou formigamento no pé?
Paciente: Febre não, mas sinto um formigamento leve na parte de trás da coxa e pé direito.
Médico: Certo. Vamos aferir sua pressão e seus sinais vitais... Pressão arterial está 120 por 80, temperatura de 36.6 graus, frequência cardíaca 74 batimentos.
Médico: No exame físico, dor à palpação paravertebral lombar L4-L5 e teste de elevação da perna estendida positivo à direita. Hipótese de lombociatalgia aguda a esclarecer, provável hérnia de disco lombar (M54.4).
Médico: Vou prescrever um anti-inflamatório, Cetoprofeno 150mg 1 vez ao dia por 5 dias, e Dipirona 1g de 6 em 6 horas se dor. Solicito ressonância magnética da coluna lombar. Evitar carregar peso e retornar em 10 dias com o exame.`;

    setTranscript(sample);
    toast({
      title: 'Exemplo Carregado',
      description: 'Você pode editar o texto ou clicar em "Gerar Resumo com IA".',
    });
  };

  // Chamar API de Resumo Clínico com IA (Genkit / Gemini)
  const handleGenerateSummary = async () => {
    const textToSummarize = (transcript + ' ' + interimTranscript).trim();
    if (!textToSummarize) {
      toast({
        variant: 'destructive',
        title: 'Transcrição Vazia',
        description: 'Grave a conversa ou digite o texto da consulta para gerar o resumo.',
      });
      return;
    }

    setIsGenerating(true);
    try {
      const response = await fetch('/api/ai/summarize-consultation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: textToSummarize,
          patientName,
          serviceName,
          professionalName,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Erro ao processar resumo com IA.');
      }

      setSummary(result.data);
      toast({
        title: '✨ Resumo Clínico Gerado!',
        description: 'Informações estruturadas pela IA prontas para aplicar ao prontuário.',
      });
    } catch (err: any) {
      console.error('Error generating summary:', err);
      toast({
        variant: 'destructive',
        title: 'Falha na IA',
        description: err?.message || 'Não foi possível gerar o resumo. Tente novamente.',
      });
    } finally {
      setIsGenerating(false);
    }
  };

  // Aplicar Resumo no Formulário Principal da Anamnese
  const handleApplyToForm = () => {
    if (!summary) return;
    onApplySummary(summary);
    setAppliedCount((prev) => prev + 1);
    toast({
      title: '📋 Prontuário Preenchido!',
      description: 'Queixa, HMA, Diagnóstico, Prescrição e Evolução foram preenchidos na anamnese.',
    });
  };

  // Copiar texto para o clipboard
  const handleCopy = (text: string, sectionId: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSection(sectionId);
    setTimeout(() => setCopiedSection(null), 2000);
    toast({ title: 'Copiado para a Área de Transferência' });
  };

  // Formatar tempo (MM:SS)
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <Card className="border-primary/20 shadow-lg bg-gradient-to-br from-card via-card to-primary/[0.03] overflow-hidden">
      <CardHeader className="bg-primary/5 pb-4 border-b border-primary/10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-primary/10 text-primary rounded-xl ring-1 ring-primary/20">
              <Sparkles className="h-6 w-6 text-primary animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <CardTitle className="font-headline text-lg sm:text-xl font-bold flex items-center gap-2">
                  Copiloto Clínico & Gravador IA
                </CardTitle>
                <Badge variant="outline" className="border-primary/30 text-primary text-[10px] uppercase font-bold tracking-wider">
                  Genkit AI
                </Badge>
              </div>
              <CardDescription className="text-xs">
                Grave o atendimento com {patientName}, transcreva o diálogo em texto e gere o resumo médico estruturado.
              </CardDescription>
            </div>
          </div>

          {/* Controles de Gravação Rápidos */}
          <div className="flex items-center gap-2">
            {!isRecording ? (
              <Button
                type="button"
                onClick={startRecording}
                className="bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-md gap-2"
                size="sm"
              >
                <Mic className="h-4 w-4 animate-bounce" />
                Gravar Consulta
              </Button>
            ) : (
              <div className="flex items-center gap-1.5 bg-rose-500/10 p-1 rounded-lg border border-rose-500/20">
                <span className="flex h-3 w-3 relative ml-1">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-rose-500"></span>
                </span>
                <span className="text-xs font-mono font-bold text-rose-600 px-2">
                  {formatTime(recordingTime)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-rose-600 hover:bg-rose-500/20"
                  onClick={togglePause}
                  title={isPaused ? 'Retomar' : 'Pausar'}
                >
                  {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="h-7 text-xs font-bold gap-1"
                  onClick={stopRecording}
                >
                  <Square className="h-3 w-3 fill-current" />
                  Parar
                </Button>
              </div>
            )}

            {(transcript || audioUrl) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs text-muted-foreground hover:text-foreground"
                onClick={handleReset}
                title="Limpar gravação e texto"
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                Limpar
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-4 sm:p-6 space-y-5">
        {/* Visualizador de Status e Player de Áudio (quando disponível) */}
        {audioUrl && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3 bg-muted/40 rounded-xl border">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <div className="p-2 bg-emerald-500/10 text-emerald-600 rounded-lg">
                <Volume2 className="h-4 w-4" />
              </div>
              <div className="text-xs">
                <p className="font-semibold text-foreground">Áudio da Consulta Gravado</p>
                <p className="text-muted-foreground">Duração: {formatTime(recordingTime)}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <audio src={audioUrl} controls className="h-8 max-w-[240px]" />
              <a href={audioUrl} download={`consulta-${patientName.replace(/\s+/g, '_')}.webm`}>
                <Button variant="ghost" size="icon" className="h-8 w-8" title="Baixar Áudio">
                  <Download className="h-3.5 w-3.5" />
                </Button>
              </a>
            </div>
          </div>
        )}

        {/* Caixa de Transcrição */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold flex items-center gap-1.5 uppercase tracking-wider text-muted-foreground">
              <FileText className="h-3.5 w-3.5 text-primary" />
              Transcrição do Diálogo da Consulta
            </label>
            <div className="flex items-center gap-2">
              {!transcript && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 text-[11px] text-primary hover:text-primary/80"
                  onClick={handleLoadSample}
                >
                  ⚡ Carregar Exemplo Clínico
                </Button>
              )}
              {transcript && (
                <span className="text-[11px] text-muted-foreground">
                  {transcript.split(/\s+/).filter(Boolean).length} palavras
                </span>
              )}
            </div>
          </div>

          <div className="relative">
            <Textarea
              value={transcript + (interimTranscript ? ` [${interimTranscript}...]` : '')}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder={
                isRecording
                  ? 'Ouvindo o microfone... Fale com o paciente e a transcrição aparecerá aqui em tempo real.'
                  : 'A transcrição aparecerá aqui durante a gravação. Você também pode digitar, colar anotações ou usar o botão "Carregar Exemplo Clínico".'
              }
              rows={4}
              className="resize-y text-sm font-sans bg-background/80 leading-relaxed pr-8"
            />
            {transcript && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute top-2 right-2 h-6 w-6 text-muted-foreground hover:text-foreground"
                onClick={() => handleCopy(transcript, 'transcript')}
                title="Copiar Transcrição"
              >
                {copiedSection === 'transcript' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
              </Button>
            )}
          </div>

          {isRecording && (
            <div className="flex items-center gap-2 text-xs text-rose-600 animate-pulse pt-1">
              <span className="h-2 w-2 rounded-full bg-rose-600 inline-block"></span>
              <span>Gravando áudio e transcrevendo fala...</span>
            </div>
          )}
        </div>

        {/* Botão de Ação: Gerar Resumo com IA */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1 border-t">
          <p className="text-xs text-muted-foreground">
            A IA analisará a conversa para extrair Queixa, HMA, Diagnóstico, Conduta e Evolução.
          </p>

          <Button
            type="button"
            onClick={handleGenerateSummary}
            disabled={isGenerating || (!transcript && !interimTranscript)}
            className="w-full sm:w-auto bg-primary hover:bg-primary/90 text-primary-foreground font-bold shadow-md gap-2"
          >
            <Wand2 className={`h-4 w-4 ${isGenerating ? 'animate-spin' : ''}`} />
            {isGenerating ? 'Processando com IA...' : '✨ Gerar Resumo com IA'}
          </Button>
        </div>

        {/* Exibição Estruturada do Resumo com IA */}
        {summary && (
          <div className="space-y-4 pt-4 border-t border-primary/10 animate-in fade-in slide-in-from-top-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl">
              <div>
                <h4 className="font-headline font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4" /> Resumo Clínico Estruturado
                </h4>
                <p className="text-xs text-emerald-600/90 dark:text-emerald-300">
                  Revise as seções abaixo e clique para preencher a ficha da consulta automaticamente.
                </p>
              </div>

              <Button
                type="button"
                onClick={handleApplyToForm}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-2 shadow-md w-full sm:w-auto"
              >
                <FileSignature className="h-4 w-4" />
                Preencher Campos da Anamnese
                {appliedCount > 0 && <Badge variant="secondary" className="ml-1 bg-white text-emerald-800 text-[10px]">✓ Aplicado</Badge>}
              </Button>
            </div>

            {/* Tópicos-chave (Tags) */}
            {summary.keyTopics && summary.keyTopics.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-muted-foreground mr-1">Tópicos:</span>
                {summary.keyTopics.map((topic, idx) => (
                  <Badge key={idx} variant="secondary" className="text-xs bg-primary/10 text-primary border-primary/20">
                    {topic}
                  </Badge>
                ))}
              </div>
            )}

            {/* Visualização por Abas do Resumo */}
            <Tabs defaultValue="anamnesis" className="w-full">
              <TabsList className="grid w-full grid-cols-3 bg-muted/60 p-1 rounded-xl">
                <TabsTrigger value="anamnesis" className="text-xs gap-1.5">
                  <Stethoscope className="h-3.5 w-3.5 text-primary" /> Anamnese & Diagnóstico
                </TabsTrigger>
                <TabsTrigger value="evolution" className="text-xs gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-amber-600" /> Evolução SOAP
                </TabsTrigger>
                <TabsTrigger value="patient" className="text-xs gap-1.5">
                  <Heart className="h-3.5 w-3.5 text-rose-600" /> Para o Paciente
                </TabsTrigger>
              </TabsList>

              {/* ABA 1: ANAMNESE E CONDUTA */}
              <TabsContent value="anamnesis" className="space-y-3 pt-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg border bg-card space-y-1">
                    <span className="font-bold text-muted-foreground uppercase text-[10px]">Queixa Principal</span>
                    <p className="font-medium text-foreground">{summary.chiefComplaint}</p>
                  </div>

                  <div className="p-3 rounded-lg border bg-card space-y-1">
                    <span className="font-bold text-muted-foreground uppercase text-[10px]">Hipótese Diagnóstica / CID</span>
                    <p className="font-bold text-emerald-600 dark:text-emerald-400">{summary.diagnosis}</p>
                  </div>
                </div>

                <div className="p-3 rounded-lg border bg-card space-y-1 text-xs">
                  <span className="font-bold text-muted-foreground uppercase text-[10px]">História da Moléstia Atual (HMA)</span>
                  <p className="text-foreground leading-relaxed whitespace-pre-line">{summary.historyOfPresentIllness}</p>
                </div>

                {summary.prescription && (
                  <div className="p-3 rounded-lg border bg-emerald-500/[0.03] border-emerald-500/20 space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-700 dark:text-emerald-400 uppercase text-[10px] flex items-center gap-1">
                        <Pill className="h-3 w-3" /> Conduta Terapêutica / Prescrição
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-5 w-5 text-muted-foreground"
                        onClick={() => handleCopy(summary.prescription || '', 'presc')}
                      >
                        {copiedSection === 'presc' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                      </Button>
                    </div>
                    <p className="text-foreground whitespace-pre-line leading-relaxed">{summary.prescription}</p>
                  </div>
                )}
              </TabsContent>

              {/* ABA 2: EVOLUÇÃO SOAP */}
              <TabsContent value="evolution" className="space-y-3 pt-3">
                <div className="p-3 rounded-lg border bg-card space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-muted-foreground uppercase text-[10px]">Evolução do Prontuário Clínico (SOAP)</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-muted-foreground"
                      onClick={() => handleCopy(summary.evolution, 'evolution')}
                      title="Copiar Evolução"
                    >
                      {copiedSection === 'evolution' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                    </Button>
                  </div>
                  <pre className="font-mono text-xs whitespace-pre-line bg-muted/30 p-3 rounded-lg border leading-relaxed text-foreground">
                    {summary.evolution}
                  </pre>
                </div>
              </TabsContent>

              {/* ABA 3: RESUMO PARA O PACIENTE */}
              <TabsContent value="patient" className="space-y-3 pt-3">
                <div className="p-3 rounded-lg border bg-rose-500/[0.03] border-rose-500/20 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-rose-700 dark:text-rose-400 uppercase text-[10px] flex items-center gap-1">
                      <Heart className="h-3 w-3" /> Orientações e Cuidados para o Paciente
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 text-[11px] gap-1 text-rose-600 border-rose-200 hover:bg-rose-50"
                      onClick={() => handleCopy(summary.patientSummary, 'patientSummary')}
                    >
                      {copiedSection === 'patientSummary' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                      Copiar Mensagem
                    </Button>
                  </div>
                  <p className="text-foreground whitespace-pre-line leading-relaxed bg-background/60 p-3 rounded-lg border">
                    {summary.patientSummary}
                  </p>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
