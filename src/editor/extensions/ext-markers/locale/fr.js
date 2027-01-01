export default {
  name: 'Marqueurs',
  langList: [
    { id: 'nomarker', title: 'Aucun marqueur' },
    { id: 'leftarrow', title: 'Flèche gauche' },
    { id: 'rightarrow', title: 'Flèche droite' },
    { id: 'textmarker', title: 'Marqueur de texte' },
    { id: 'forwardslash', title: 'Barre oblique' },
    { id: 'reverseslash', title: 'Barre oblique inverse' },
    { id: 'verticalslash', title: 'Barre verticale' },
    { id: 'box', title: 'Carré' },
    { id: 'star', title: 'Étoile' },
    { id: 'xmark', title: 'X' },
    { id: 'triangle', title: 'Triangle' },
    { id: 'mcircle', title: 'Cercle' },
    { id: 'leftarrow_o', title: 'Flèche gauche vide' },
    { id: 'rightarrow_o', title: 'Flèche droite vide' },
    { id: 'box_o', title: 'Carré vide' },
    { id: 'star_o', title: 'Étoile vide' },
    { id: 'triangle_o', title: 'Triangle vide' },
    { id: 'mcircle_o', title: 'Cercle vide' }
  ],
  contextTools: [
    {
      title: 'Marqueur de début',
      label: 'd'
    },
    {
      title: 'Choisir le type de marqueur de début'
    },
    {
      title: 'Marqueur du milieu',
      label: 'm'
    },
    {
      title: 'Choisir le type de marqueur du milieu'
    },
    {
      title: 'Marqueur de fin',
      label: 'f'
    },
    {
      title: 'Choisir le type de marqueur de fin'
    }
  ]
}
