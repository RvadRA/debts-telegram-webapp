import { GoogleGenAI, Type } from '@google/genai';

export interface ParsedVoiceDebt {
  debtor_name: string;
  amount: number;
  phone: string;
  suggested_action: 'add' | 'repay' | 'unknown';
  note: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

/**
 * Transcribes and extracts structured retail debt intent from a Telegram voice/audio message
 * (Russian or Uzbek speech) using gemini-2.5-flash Structured Output.
 */
export async function parseVoiceDebtWithGemini(
  audioBase64: string,
  mimeType = 'audio/ogg'
): Promise<ParsedVoiceDebt | null> {
  const ai = getGeminiClient();
  const cleanMimeType = (mimeType || 'audio/ogg').split(';')[0].trim() || 'audio/ogg';

  const systemInstruction = `Ты помощник кассира и владельца розничного магазина «1000 мелочей».
Тебе передают голосовое сообщение на русском или узбекском языке (или смеси русского и узбекского) о долгах клиентов или поставщиков.
Извлеки структурированные данные в JSON:
1. debtor_name: имя клиента или поставщика с заглавной буквы (например: "Алишер", "Сардор", "Иван", "Опт База"). Если имя не названо — верни пустую строку "".
2. amount: числовая сумма. Учитывай разговорные сокращения на русском и узбекском:
   - "пятьсот" / "беш юз" = 500
   - "полторы тысячи" / "бир ярим минг" = 1500
   - "две тысячи" / "икки минг" / "2к" = 2000
   - "пять соток" = 500
   - "миллион" / "бир миллион" = 1000000
   - "полмиллиона" / "ярим миллион" = 500000
   Если сумма не названа или равна 0 — верни 0.
3. phone: номер телефона клиента, если он был продиктован в сообщении (только цифры и опционально ведущий "+"). Если не назван — верни пустую строку "".
4. suggested_action:
   - "add", если человек взял товар в долг, записать долг, добавил, насия, олди, қарз олди, должен.
   - "repay", если человек вернул, отдал, оплатил, погасил, принёс деньги, берди, тўлади, қайтарди.
   - "unknown", если из речи непонятно — добавление это или погашение.
5. note: короткая заметка (товар, за что взят долг или срок возврата, например "за цемент", "3 мешка муки", "до пятницы"). Если нет — пустая строка "".`;

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: cleanMimeType,
            data: audioBase64,
          },
        },
        {
          text: 'Расшифруй голосовое сообщение и извлеки debtor_name, amount, phone, suggested_action и note в строгом JSON.',
        },
      ],
    },
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          debtor_name: {
            type: Type.STRING,
            description: 'Имя клиента или поставщика с заглавной буквы',
          },
          amount: {
            type: Type.NUMBER,
            description: 'Числовая сумма долга или платежа',
          },
          phone: {
            type: Type.STRING,
            description: 'Номер телефона клиента (если назван)',
          },
          suggested_action: {
            type: Type.STRING,
            enum: ['add', 'repay', 'unknown'],
            description: 'Действие: add (взял/добавить), repay (отдал/погасил), unknown',
          },
          note: {
            type: Type.STRING,
            description: 'Товар, за что долг или срок возврата (если упомянуто)',
          },
        },
        required: ['debtor_name', 'amount', 'phone', 'suggested_action', 'note'],
      },
    },
  });

  const text = (response.text ?? '').trim();
  if (!text) return null;

  const parsed = JSON.parse(text) as Partial<ParsedVoiceDebt>;
  const name = typeof parsed.debtor_name === 'string' ? parsed.debtor_name.trim() : '';
  const amount = typeof parsed.amount === 'number' && Number.isFinite(parsed.amount) ? parsed.amount : 0;
  const phone = typeof parsed.phone === 'string' ? parsed.phone.replace(/[^\d+]/g, '').trim() : '';
  const action =
    parsed.suggested_action === 'add' || parsed.suggested_action === 'repay'
      ? parsed.suggested_action
      : 'unknown';
  const note = typeof parsed.note === 'string' ? parsed.note.trim() : '';

  return {
    debtor_name: name ? name.charAt(0).toUpperCase() + name.slice(1) : '',
    amount,
    phone,
    suggested_action: action,
    note,
  };
}
