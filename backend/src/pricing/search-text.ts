// Arama eşleştirmesi: büyük/küçük harf ve Türkçe karakter duyarsız ("ATA PORTFÖY" ↔ "ata portfoy").

export function normalize(text: string): string {
  const lower = text.trim().toLocaleLowerCase('tr').replaceAll('ı', 'i');
  return lower.normalize('NFD').replace(/\p{M}/gu, '');
}

/** Sorgunun her kelimesi metindeki bir kelimenin başıyla eşleşiyorsa true ("hava türk" ↔ "Türk Hava Yolları"). */
export function matches(text: string, query: string): boolean {
  const words = normalize(text).split(/[^\p{L}\p{N}]+/u);
  return normalize(query).split(/\s+/).every((q) => words.some((w) => w.startsWith(q)));
}
