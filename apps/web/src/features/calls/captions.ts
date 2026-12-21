export type Speaker = 'friend' | 'self'
export type Caption = {
  speaker: Speaker
  sequence: number
  revision: number
  language: string
  text: string
  original?: string
  status: 'original' | 'translating' | 'translated' | 'unavailable'
}

export type CaptionRows = Partial<Record<Speaker, Caption>>

export function updateCaption(rows: CaptionRows, next: Caption): CaptionRows {
  const previous = rows[next.speaker]
  if (previous && (previous.sequence > next.sequence ||
    (previous.sequence === next.sequence && previous.revision >= next.revision))) return rows
  return { ...rows, [next.speaker]: next }
}

const samples: Record<string, [question: string, reply: string]> = {
  id: ['Bisa kita mulai sekarang?', 'Bisa, aku sudah siap.'],
  en: ['Can we start now?', 'Yes, I’m ready.'],
  ja: ['今から始めてもいいですか？', 'はい、準備できました。'],
  ko: ['지금 시작해도 될까요?', '네, 준비됐어요.'],
  zh: ['我们现在可以开始吗？', '可以，我准备好了。'],
  es: ['¿Podemos empezar ahora?', 'Sí, ya estoy listo.'],
  fr: ['On peut commencer maintenant ?', 'Oui, tout est prêt.'],
  de: ['Können wir jetzt anfangen?', 'Ja, ich bin bereit.'],
  pt: ['Podemos começar agora?', 'Sim, já estou pronto.'],
  ar: ['هل يمكننا البدء الآن؟', 'نعم، أنا مستعد.'],
  hi: ['क्या हम अब शुरू कर सकते हैं?', 'हाँ, मैं तैयार हूँ।'],
  ms: ['Bolehkah kita mula sekarang?', 'Ya, saya sudah bersedia.'],
}

export function sampleFor(language: string) {
  return samples[language] ?? samples.en!
}
