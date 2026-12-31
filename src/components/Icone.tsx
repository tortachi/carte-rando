// Icônes au trait, dessinées ici : même allure sur tous les téléphones, à la différence des emojis.
const TRACES = {
  comparer: 'M4 9h15M15 5l4 4-4 4M20 16H5M9 12l-4 4 4 4',
  importer: 'M12 4v11M7.5 11 12 15.5 16.5 11M4.5 19.5h15',
  tracer: 'M5 19l1-4L16.5 4.5l3 3L9 18l-4 1ZM14 7l3 3',
  boussole: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM15.5 8.5l-2 5-5 2 2-5 5-2Z',
  massif: 'M2.5 19 9 6.5l4 7 2.5-4L21.5 19h-19Z',
  sauvegarde: 'M5 4.5h11l3.5 3.5v11.5h-14.5zM8.5 4.5V9h6V4.5M8 19.5V14h8v5.5',
  nuit: 'M19.5 14A8 8 0 0 1 10 4.5a8 8 0 1 0 9.5 9.5Z',
  etapes: 'M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 18h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7',
  carte: 'M3.5 6.5 9 4l6 2.5L20.5 4v13.5L15 20l-6-2.5L3.5 20V6.5ZM9 4v13.5M15 6.5V20',
  chemin: 'M12 21s6.5-6 6.5-11a6.5 6.5 0 0 0-13 0c0 5 6.5 11 6.5 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  fichier: 'M6 3.5h8l4.5 4.5v12.5H6zM14 3.5V8h4.5M9 12.5h6.5M9 16h6.5',
  photo: 'M4 7.5h4l1.5-2.5h5L16 7.5h4v11.5H4zM12 16a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400Z',
  calques: 'M12 4l8.5 4.5L12 13 3.5 8.5 12 4ZM3.5 12.5 12 17l8.5-4.5M3.5 16.5 12 21l8.5-4.5',
  train: 'M7 4h10a2 2 0 0 1 2 2v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a2 2 0 0 1 2-2ZM5 11h14M8.5 14h.01M15.5 14h.01M8 17l-2 3.5M16 17l2 3.5',
  repas: 'M6 3.5V9a2.5 2.5 0 0 0 5 0V3.5M8.5 3.5v17M17 20.5v-17c-2.5 1.5-3 5-3 9h3',
  partage: 'M12 15.5V4M7.5 8 12 3.5 16.5 8M6 12.5H4.5v8h15v-8H18',
  tente: 'M2.5 19.5 12 5l9.5 14.5h-19ZM12 12l-4 7.5M12 12l4 7.5M12 5l-1-1.5M12 5l1-1.5',
  ciseaux: 'M6 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM8 8l12 9M8 16l12-9',
  sac: 'M6 20.5V11a6 6 0 0 1 12 0v9.5H6ZM9.5 5.5V4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M9 20.5V15h6v5.5M9.5 10.5h5',
  panier: 'M3.5 9.5h17l-1.5 10h-14l-1.5-10ZM8 9.5l3-6M16 9.5l-3-6M10 13v3.5M14 13v3.5',
  repere: 'M6 21V4M6 4.5h11.5l-3 4 3 4H6',
  bouclier: 'M12 3.5 5 6v5.5c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-2.5Z',
  voiture: 'M4 16.5v-4l2-5.500h12l2 5.500v4H4ZM4.500 12.500h15M6.500 16.500V19M17.500 16.500V19M7.500 14.500h.01M16.500 14.500h.01',
  alerte: 'M12 4 2.500 20h19L12 4ZM12 10v4.500M12 17.300h.01',
  troupeau: 'M7 9.500a3 3 0 0 1 5-2 3 3 0 0 1 5 2.500 3 3 0 0 1-1 5.500H8a3 3 0 0 1-1-6ZM9 15.500V20M15 15.500V20M7 10.500l-3 .5.5 2.500 2.500.5',
  loupe: 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM15.500 15.500l5 5',
  boucle: 'M19 8a8 8 0 1 0 1 6M19.500 3.500V8.500H14.500',
  mesure: 'M3.500 15.500 15.500 3.500l5 5-12 12-5-5ZM7 12l2 2M10 9l3 3M13 6l2 2',
  crayon: 'M5 19l1-4L16.500 4.500l3 3L9 18l-4 1Z',
} as const;

export type NomIcone = keyof typeof TRACES;

/** Décorative : le texte à côté dit tout. */
export default function Icone({ nom }: { nom: NomIcone }) {
  return <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d={TRACES[nom]} /></svg>;
}
