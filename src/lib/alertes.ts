// Alerte sonore et vibration.
import { noterDans } from './erreurs';

let audio: AudioContext | null = null;

/** À appeler depuis un appui : les navigateurs refusent le son sans geste de l'utilisateur. */
export function preparerSon(): void {
  audio ??= typeof AudioContext === 'undefined' ? null : new AudioContext();
  void audio?.resume().catch(noterDans('son'));
}

export function alerter({ son, vibration }: { son: boolean; vibration: boolean }): void {
  // L'iPhone n'offre pas la vibration aux pages web.
  if (vibration) navigator.vibrate?.([400, 150, 400, 150, 400]);
  if (!son || !audio) return;
  // Un appel ou une mise en veille suspend le son : on le relance.
  if (audio.state !== 'running') void audio.resume().catch(noterDans('son'));
  for (let i = 0; i < 3; i++) {
    const note = audio.createOscillator();
    const volume = audio.createGain();
    note.frequency.value = 880;
    volume.gain.value = 0.4;
    note.connect(volume).connect(audio.destination);
    note.start(audio.currentTime + i * 0.5);
    note.stop(audio.currentTime + i * 0.5 + 0.3);
  }
}
