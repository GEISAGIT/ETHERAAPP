import { NextRequest, NextResponse } from 'next/server';
import { extractBoletoFlow } from '@/ai/flows/extract-boleto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const MAX_BASE64_LENGTH = 14 * 1024 * 1024; // ~10MB binary

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { fileBase64, mimeType, contractName } = body ?? {};

    if (!fileBase64 || typeof fileBase64 !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Arquivo do boleto não enviado.' },
        { status: 400 }
      );
    }

    if (fileBase64.length > MAX_BASE64_LENGTH) {
      return NextResponse.json(
        { success: false, error: 'Arquivo muito grande para leitura automática (máx. 10 MB).' },
        { status: 400 }
      );
    }

    const normalizedMime = typeof mimeType === 'string' ? mimeType.toLowerCase() : '';
    if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
      return NextResponse.json(
        { success: false, error: 'Formato não suportado para leitura automática. Use PDF, PNG, JPG ou WEBP.' },
        { status: 400 }
      );
    }

    const result = await extractBoletoFlow({
      fileBase64,
      mimeType: normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime,
      contractName: typeof contractName === 'string' ? contractName : undefined,
    });

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    console.error('Error in extract-boleto route:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Não foi possível ler o boleto automaticamente. Você pode preencher o valor e o vencimento manualmente.',
      },
      { status: 200 }
    );
  }
}
