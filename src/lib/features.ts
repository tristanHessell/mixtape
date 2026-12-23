/**
 * Voice memos are hidden unless VITE_VOICE_MEMOS is "true" when the site is
 * built. While hidden, memos already recorded are kept but not shared.
 */
export function voiceMemosEnabled(): boolean {
  return import.meta.env.VITE_VOICE_MEMOS === 'true';
}
