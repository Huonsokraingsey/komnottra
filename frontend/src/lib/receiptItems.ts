import { ReceiptLineItem } from '@/types';

/** Parses a free-text description like "2x Coffee $3, Bread (x1)" into line items. */
export function parseItemsFromDescription(desc: string): ReceiptLineItem[] {
  if (!desc || !desc.trim()) return [];
  const chunks = desc.split(/[,;\n|]+/).map((s) => s.trim()).filter(Boolean);
  const items: ReceiptLineItem[] = [];

  for (const chunk of chunks) {
    let name = chunk;
    let qty = 1;
    let unitPrice: number | null = null;
    let lineTotal: number | null = null;

    const prefixMatch = chunk.match(/^(\d+(?:\.\d+)?)\s*x\s*(.+)$/i);
    const suffixParenMatch = chunk.match(/^(.+?)\s*\(\s*x?\s*(\d+(?:\.\d+)?)(?:\s*[-@:]\s*[\$៛]?\s*(\d+(?:\.\d+)?))?\s*\)$/i);
    const suffixXMatch = chunk.match(/^(.+?)\s+x\s*(\d+(?:\.\d+)?)$/i);

    if (prefixMatch) {
      qty = parseFloat(prefixMatch[1]) || 1;
      name = prefixMatch[2].trim();
    } else if (suffixParenMatch) {
      name = suffixParenMatch[1].trim();
      qty = parseFloat(suffixParenMatch[2]) || 1;
      if (suffixParenMatch[3]) {
        lineTotal = parseFloat(suffixParenMatch[3]);
      }
    } else if (suffixXMatch) {
      name = suffixXMatch[1].trim();
      qty = parseFloat(suffixXMatch[2]) || 1;
    }

    const priceMatch = name.match(/[\$៛]\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*[\$៛]/);
    if (priceMatch) {
      const p = parseFloat(priceMatch[1] || priceMatch[2]);
      if (p && !isNaN(p)) {
        lineTotal = p;
        name = name.replace(/[\$៛]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*[\$៛]/, '').trim();
      }
    }

    if (lineTotal != null && unitPrice == null && qty > 0) {
      unitPrice = parseFloat((lineTotal / qty).toFixed(2));
    } else if (unitPrice != null && lineTotal == null && qty > 0) {
      lineTotal = parseFloat((unitPrice * qty).toFixed(2));
    }

    const cleanName = name.replace(/^[-@:\s]+|[-@:\s]+$/g, '').trim();
    if (cleanName) {
      items.push({
        name: cleanName,
        qty,
        unitPrice,
        total: lineTotal,
      });
    }
  }

  return items;
}
