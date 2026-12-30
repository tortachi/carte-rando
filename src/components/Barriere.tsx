// Une erreur d'affichage ne doit pas laisser un écran blanc en pleine montagne.
import { Component, type ReactNode } from 'react';
import { noter } from '../lib/erreurs';
import { demanderSansRando } from '../lib/relance';
import JournalErreurs from './JournalErreurs';

export default class Barriere extends Component<{ children: ReactNode }, { erreur: boolean }> {
  override state = { erreur: false };

  static getDerivedStateFromError() {
    return { erreur: true };
  }

  override componentDidCatch(erreur: unknown) {
    noter('affichage', erreur);
  }

  override render() {
    if (!this.state.erreur) return this.props.children;
    return (
      <div className="panne" role="alert">
        <h1>L’affichage s’est arrêté</h1>
        <p>Vos randos et vos cartes sont toujours sur le téléphone.</p>
        <button type="button" className="btn main" onClick={() => location.reload()}>Relancer l’appli</button>
        <p>Si la panne revient, c’est sans doute la rando ouverte qui la cause :</p>
        <button type="button" className="btn" onClick={() => { demanderSansRando(); location.reload(); }}>Revenir à mes randos</button>
        <p>Urgence : <a href="tel:112">appeler le 112</a></p>
        <JournalErreurs />
      </div>
    );
  }
}
