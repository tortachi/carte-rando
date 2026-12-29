// Synthèse vocale du téléphone. Une voix installée sur l'appareil parle sans réseau.
const synthese = (): SpeechSynthesis | null => (typeof speechSynthesis === 'undefined' ? null : speechSynthesis);

/** Voix française, de préférence installée sur le téléphone. */
function voixFrancaise(): SpeechSynthesisVoice | undefined {
  const voix = (synthese()?.getVoices() ?? []).filter((v) => /^fr/i.test(v.lang));
  return voix.find((v) => v.localService) ?? voix[0];
}

export const voixDisponible = (): boolean => synthese() !== null;

export function dire(texte: string, urgent = false): void {
  const s = synthese();
  if (!s) return;
  // Une alerte passe devant une annonce de refuge.
  if (urgent) s.cancel();
  const phrase = new SpeechSynthesisUtterance(texte);
  phrase.lang = 'fr-FR';
  const voix = voixFrancaise();
  if (voix) phrase.voice = voix;
  s.speak(phrase);
}

/** À appeler depuis un appui : l'iPhone refuse sinon la première phrase. */
export function preparerVoix(): void {
  const s = synthese();
  if (!s) return;
  const silence = new SpeechSynthesisUtterance(' ');
  silence.volume = 0;
  s.speak(silence);
}

export const taire = (): void => synthese()?.cancel();
