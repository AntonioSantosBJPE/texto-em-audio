import type { Language } from '../settings';

// Uma vez em que a palavra aparece: o que `extractWords` devolveu, com a frase.
export type WordOccurrence = { sentence: string; term: string; surface: string; start: number };

// Dias e meses, por idioma. O alemão não está: ver `suggestIgnore`.
const CALENDAR: Partial<Record<Language, string>> = {
  en: 'monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december',
  es: 'lunes martes miércoles jueves viernes sábado domingo enero febrero marzo abril mayo junio julio agosto septiembre setiembre octubre noviembre diciembre',
  fr: 'lundi mardi mercredi jeudi vendredi samedi dimanche janvier février mars avril mai juin juillet août septembre octobre novembre décembre',
  it: 'lunedì martedì mercoledì giovedì venerdì sabato domenica gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre',
  'pt-BR':
    'segunda segunda-feira terça terça-feira quarta quarta-feira quinta quinta-feira sexta sexta-feira sábado domingo janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro',
};

// Antes da palavra não há letra nem número, ou há o fim de uma frase, dois-pontos, travessão ou abertura de fala.
const OPENS_SPEECH = /(?:[.!?…:—–―]["”’'»)\]]*|[«“‘¿¡]|(?:^|\s)["'-])$/u;
// O ponto destes não termina a frase: "Mr. Hill".
const TITLE_BEFORE = /(?<![\p{L}])(?:Mr|Mrs|Ms|Dr|Prof|St|Sr|Jr|Sra|\p{Lu})\.$/u;

function startsSentence(sentence: string, start: number): boolean {
  const before = sentence.slice(0, start).trimEnd();
  if (!/[\p{L}\p{N}]/u.test(before)) return true;
  // "So do I." termina a frase, apesar de "I." parecer uma inicial.
  if (TITLE_BEFORE.test(before) && !/(?<![\p{L}])I\.$/u.test(before)) return false;
  return OPENS_SPEECH.test(before);
}

function isCalendarWord(term: string, language: Language): boolean {
  const words = CALENDAR[language]?.split(' ') ?? [];
  const bare = term.replace(/'s$/, '');
  return words.includes(bare) || (language === 'en' && bare.endsWith('days') && words.includes(bare.slice(0, -1)));
}

// D17: `occurrences` são todas as vezes de uma mesma palavra. Sugere Ignorar para o que parece nome próprio: só
// aparece com maiúscula, ao menos uma vez fora do começo de frase. Frase toda em maiúsculas não prova nada. Em alemão
// todo substantivo tem maiúscula, então nunca sugere.
export function suggestIgnore(occurrences: readonly WordOccurrence[], language: Language): boolean {
  const term = occurrences[0]?.term;
  if (term === undefined || language === 'de') return false;
  if (term === 'i' || term.startsWith("i'") || isCalendarWord(term, language)) return false;
  let midSentence = false;
  for (const { sentence, surface, start } of occurrences) {
    if (!/^[\p{Lu}\p{Lt}]/u.test(surface)) return false;
    if (/\p{Ll}/u.test(sentence) && !startsSentence(sentence, start)) midSentence = true;
  }
  return midSentence;
}

// Forma irregular → base. Ficam de fora as que são mais vezes outra palavra ("left", "rose", "lay").
const IRREGULAR_FORMS: Record<string, string> = {
  be: 'am is are was were been being',
  have: 'has had having',
  do: 'does did done doing',
  go: 'goes went gone going',
  say: 'said',
  get: 'got gotten',
  make: 'made',
  know: 'knew known',
  think: 'thought',
  take: 'took taken',
  see: 'saw seen',
  come: 'came',
  find: 'found',
  give: 'gave given',
  tell: 'told',
  feel: 'felt',
  keep: 'kept',
  begin: 'began begun',
  hear: 'heard',
  run: 'ran',
  bring: 'brought',
  write: 'wrote written',
  stand: 'stood',
  buy: 'bought',
  speak: 'spoke spoken',
  eat: 'ate eaten',
  child: 'children',
  man: 'men',
  woman: 'women',
  foot: 'feet',
  tooth: 'teeth',
  mouse: 'mice',
};
const IRREGULAR = new Map(
  Object.entries(IRREGULAR_FORMS).flatMap(([base, forms]) => forms.split(' ').map((form) => [form, base] as const)),
);

// Parecem terminadas mas não são, e a "base" que sobraria é uma palavra comum ("his" → "hi", "news" → "new").
const NOT_A_FORM = new Set(
  'his its this yes always news gas bus plus thus hers ours series species feed seed need weed deed evening morning during'.split(
    ' ',
  ),
);
// Aqui o "'s" é "is", "has" ou "us", não posse.
const CONTRACTED = new Set('it he she that what there here who where how let'.split(' '));

// Consoante, uma vogal, consoante: o passado regular dobraria a última ("star" → "starred"), então "stared" não é dele.
const DOUBLES_FINAL = /^[^aeiou]*[aeiou][^aeiouwxy]$/;

// Bases possíveis de uma terminação regular, da mais provável para a menos.
function regularBases(term: string): string[] {
  if (term.endsWith("'s")) {
    const stem = term.slice(0, -2);
    return CONTRACTED.has(stem) ? [] : [stem];
  }
  if (NOT_A_FORM.has(term)) return [];
  const bases: string[] = [];
  if (term.endsWith('s') && !term.endsWith('ss')) {
    bases.push(term.slice(0, -1));
    if (/(?:s|x|z|ch|sh|o)es$/.test(term)) bases.push(term.slice(0, -2));
    if (term.endsWith('ies')) bases.push(`${term.slice(0, -3)}y`);
    return bases;
  }
  const ending = /(?:ed|ing)$/.exec(term)?.[0];
  if (ending === undefined) return [];
  const stem = term.slice(0, -ending.length);
  // Sem vogal não é radical: "thing", "king", "shed".
  if (stem.length < 2 || !/[aeiouy]/.test(stem)) return [];
  if (ending === 'ed' && stem.endsWith('i')) bases.push(`${stem.slice(0, -1)}y`);
  if (ending === 'ing' && stem.endsWith('y')) bases.push(`${stem.slice(0, -1)}ie`);
  bases.push(`${stem}e`);
  if (!DOUBLES_FINAL.test(stem)) bases.push(stem);
  if (/([^aeiou])\1$/.test(stem)) bases.push(stem.slice(0, -1));
  return bases;
}

// D18: a base para sugerir Agrupar. Irregular da lista vale mesmo sem a base no dicionário; terminação, só se existe.
export function suggestBase(term: string, language: Language, hasTerm: (term: string) => boolean): string | null {
  if (language !== 'en') return null;
  return IRREGULAR.get(term) ?? regularBases(term).find((base) => base.length > 1 && hasTerm(base)) ?? null;
}
