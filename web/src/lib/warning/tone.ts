// Builds a small 16-bit mono PCM WAV in memory so mock alarm tones can be previewed in the browser without shipping audio files.
export function synthAlarmWav(seconds: number, lowHz: number, highHz: number, sweepHz = 2): string {
  const sampleRate = 16000;
  const length = Math.floor(seconds * sampleRate);
  const buffer = new ArrayBuffer(44 + length * 2);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + length * 2, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, length * 2, true);
  let phase = 0;
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    const freq = lowHz + ((highHz - lowHz) * (1 + Math.sin(2 * Math.PI * sweepHz * t))) / 2;
    phase += (2 * Math.PI * freq) / sampleRate;
    const fade = Math.min(1, t * 20, (seconds - t) * 20);
    view.setInt16(44 + i * 2, Math.sin(phase) * 0.35 * fade * 32767, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(binary)}`;
}
