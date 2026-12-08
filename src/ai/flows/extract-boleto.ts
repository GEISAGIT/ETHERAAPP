import { z } from 'genkit';
import { googleAI } from '@genkit-ai/google-genai';
import { ai } from '../genkit';

export const ExtractBoletoInputSchema = z.object({
  fileBase64: z.string().describe('Conteúdo do arquivo PDF ou imagem codificado em Base64 (sem o prefixo data:...).'),
  mimeType: z.string().describe('MIME type do arquivo, ex: application/pdf, image/jpeg, image/png, image/webp.'),
  contractName: z.string().optional().describe('Nome do contrato para contexto auxiliar.'),
});

export const ExtractBoletoOutputSchema = z.object({
  amount: z.number().optional().describe('Valor total do boleto em reais (ex: 139.90). Retorne apenas número positivo.'),
  dueDate: z.string().optional().describe('Data de vencimento do boleto no formato YYYY-MM-DD (ex: 2026-12-15).'),
  digitableLine: z.string().optional().describe('Linha digitável ou código de barras numérico do boleto.'),
  beneficiary: z.string().optional().describe('Nome do beneficiário/cedente/fornecedor.'),
  notes: z.string().optional().describe('Observação curta se houver informação relevante (ex: mês de referência, desconto ou multa).'),
});

export type ExtractBoletoInput = z.infer<typeof ExtractBoletoInputSchema>;
export type ExtractBoletoOutput = z.infer<typeof ExtractBoletoOutputSchema>;

export const extractBoletoFlow = ai.defineFlow(
  {
    name: 'extractBoletoFlow',
    inputSchema: ExtractBoletoInputSchema,
    outputSchema: ExtractBoletoOutputSchema,
  },
  async (input) => {
    const dataUri = `data:${input.mimeType};base64,${input.fileBase64}`;

    const instruction = `Você é um especialista financeiro brasileiro em leitura de boletos bancários e contas de consumo (água, luz, internet, condomínio, aluguel, faturas).
Analise o documento anexado${input.contractName ? ` referente ao contrato "${input.contractName}"` : ''} e extraia com precisão:
1. amount: Valor total a pagar (em reais, número decimal com ponto, ex: 1250.50). Priorize "Valor Cobrado", "Valor do Documento" ou "Total a Pagar". Se não encontrar com certeza, omita.
2. dueDate: Data de vencimento no formato ISO YYYY-MM-DD (ex: 2026-12-10). Atenção: datas brasileiras são DD/MM/AAAA — converta corretamente para YYYY-MM-DD!
3. digitableLine: A linha digitável completa (47 ou 48 dígitos, pode manter pontuação/espaços como aparece no boleto).
4. beneficiary: Nome do beneficiário/cedente/empresa emissora.
5. notes: Resumo muito curto (máximo 120 caracteres) apenas se houver competência/referência, desconto até o vencimento ou informação útil.

Não invente valores. Se algum campo não estiver legível no arquivo, deixe-o ausente.`;

    const response = await ai.generate({
      model: googleAI.model('gemini-2.5-flash'),
      prompt: [
        { text: instruction },
        { media: { url: dataUri, contentType: input.mimeType } },
      ],
      output: {
        schema: ExtractBoletoOutputSchema,
      },
    });

    if (!response.output) {
      throw new Error('Não foi possível extrair os dados do boleto.');
    }

    return response.output;
  }
);
