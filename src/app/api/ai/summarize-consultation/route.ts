import { NextRequest, NextResponse } from 'next/server';
import { summarizeConsultationFlow, generateFallbackSummary } from '@/ai/flows/summarize-consultation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { transcript, patientName, serviceName, professionalName } = body;

    if (!transcript || typeof transcript !== 'string' || transcript.trim().length === 0) {
      return NextResponse.json(
        { error: 'A transcrição da consulta é obrigatória para gerar o resumo.' },
        { status: 400 }
      );
    }

    try {
      const summary = await summarizeConsultationFlow({
        transcript: transcript.trim(),
        patientName,
        serviceName,
        professionalName,
      });

      return NextResponse.json({
        success: true,
        data: summary,
      });
    } catch (aiError) {
      console.warn('Genkit execution error, applying fallback:', aiError);
      const fallback = generateFallbackSummary({
        transcript: transcript.trim(),
        patientName,
        serviceName,
        professionalName,
      });

      return NextResponse.json({
        success: true,
        data: fallback,
        fallbackApplied: true,
      });
    }
  } catch (error: any) {
    console.error('Error in summarize-consultation route:', error);
    return NextResponse.json(
      { error: error?.message || 'Erro interno ao processar resumo com IA.' },
      { status: 500 }
    );
  }
}
