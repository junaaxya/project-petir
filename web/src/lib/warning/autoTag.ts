const TAG_PATTERN = /\[[^\]]*\]\s*/g;

const RULES: { tag: string; pattern: RegExp }[] = [
  { tag: "[calm, reassuring]", pattern: /\b(pengujian|uji coba|hanya (sebuah )?(uji|tes)|tidak ada bahaya)\b/i },
  { tag: "[warm, reassuring]", pattern: /\b(terima kasih|sudah (aman|berkurang|berakhir|reda)|kembali normal|seperti biasa)\b/i },
  { tag: "[gentle, caring]", pattern: /\b(d[iy]?h?imbau|imbauan|himbauan|sebaiknya|mohon|harap|disarankan|pastikan|hindari|menjauh|berteduh|berlindung|tetap tenang)\b/i },
  { tag: "[calm, clear voice]", pattern: /\b(terdeteksi|diperkirakan|memperkirakan|berpotensi|potensi|kemungkinan|menit|informasi|perhatian)\b/i },
];

export function stripTags(text: string): string {
  return text.replace(TAG_PATTERN, "").replace(/[ \t]{2,}/g, " ").trim();
}

function toneFor(sentence: string): string {
  return RULES.find((rule) => rule.pattern.test(sentence))?.tag ?? "[calm]";
}

// Tags a sentence only when its tone differs from the previous one, so the voice
// shifts at meaningful points instead of re-announcing the same delivery each time.
export function autoTag(text: string): string {
  const paragraphs = stripTags(text).split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean);
  let previous = "";
  return paragraphs
    .map((paragraph, index) => {
      const sentences = paragraph.match(/[^.!?…]+(?:[.!?…]+|$)/g)?.map((s) => s.trim()).filter(Boolean) ?? [paragraph];
      const tagged = sentences.map((sentence) => {
        const tone = toneFor(sentence);
        const out = tone === previous ? sentence : `${tone} ${sentence}`;
        previous = tone;
        return out;
      });
      return `${index > 0 ? "[short pause] " : ""}${tagged.join(" ")}`;
    })
    .join("\n\n");
}
