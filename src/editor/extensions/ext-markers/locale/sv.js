export default {
  name: 'Markörer',
  langList: [
    { id: 'nomarker', title: 'Ingen markör' },
    { id: 'leftarrow', title: 'Vänsterpil' },
    { id: 'rightarrow', title: 'Högerpil' },
    { id: 'textmarker', title: 'Textmarkör' },
    { id: 'forwardslash', title: 'Snedstreck' },
    { id: 'reverseslash', title: 'Omvänt snedstreck' },
    { id: 'verticalslash', title: 'Lodrätt streck' },
    { id: 'box', title: 'Fyrkant' },
    { id: 'star', title: 'Stjärna' },
    { id: 'xmark', title: 'X' },
    { id: 'triangle', title: 'Triangel' },
    { id: 'mcircle', title: 'Cirkel' },
    { id: 'leftarrow_o', title: 'Öppen vänsterpil' },
    { id: 'rightarrow_o', title: 'Öppen högerpil' },
    { id: 'box_o', title: 'Öppen fyrkant' },
    { id: 'star_o', title: 'Öppen stjärna' },
    { id: 'triangle_o', title: 'Öppen triangel' },
    { id: 'mcircle_o', title: 'Öppen cirkel' }
  ],
  contextTools: [
    {
      title: 'Startmarkör',
      label: 's'
    },
    {
      title: 'Välj typ av startmarkör'
    },
    {
      title: 'Mittmarkör',
      label: 'm'
    },
    {
      title: 'Välj typ av mittmarkör'
    },
    {
      title: 'Slutmarkör',
      label: 'e'
    },
    {
      title: 'Välj typ av slutmarkör'
    }
  ]
}
