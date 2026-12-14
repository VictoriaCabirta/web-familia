// Categorías para clasificar las fotos. CLIP entiende mejor el inglés, así que cada
// categoría se describe con varias frases en inglés y se usa la media de todas.
// Para añadir una, basta con una entrada nueva; `dentroDe` la agrupa además en otra más general.

export interface Categoria {
  nombre: string;
  frases: string[];
  dentroDe?: string;
}

export const CATEGORIAS: Categoria[] = [
  { nombre: 'paisaje', frases: ['a photo of a landscape', 'a scenic view of nature', 'a photo of mountains', 'a photo of a forest'] },
  { nombre: 'playa', frases: ['a photo of a beach', 'a photo of the sea'], dentroDe: 'paisaje' },
  { nombre: 'nieve', frases: ['a photo of snow', 'a snowy landscape'], dentroDe: 'paisaje' },
  { nombre: 'ciudad', frases: ['a photo of a city street', 'a photo of buildings', 'a photo of a monument'] },
  { nombre: 'perro', frases: ['a photo of a dog', 'a photo of a puppy'], dentroDe: 'animales' },
  { nombre: 'gato', frases: ['a photo of a cat', 'a photo of a kitten'], dentroDe: 'animales' },
  {
    nombre: 'otros animales',
    frases: ['a photo of a bird', 'a photo of a horse', 'a photo of farm animals', 'a photo of a wild animal', 'a photo of a bear'],
    dentroDe: 'animales',
  },
  { nombre: 'grupo de gente', frases: ['a group photo of several people', 'a photo of a family gathering', 'a crowd of people'] },
  { nombre: 'retrato', frases: ['a portrait photo of one person', 'a selfie of a person', 'a close-up of a person'] },
  { nombre: 'deporte', frases: ['people playing a sport', 'a photo of a sports game', 'a person doing sport outdoors'] },
  { nombre: 'interior', frases: ['a photo of a living room', 'a photo of a bedroom', 'a photo of a kitchen', 'a room inside a house'] },
  { nombre: 'bebé', frases: ['a photo of a baby', 'a photo of a newborn'] },
  { nombre: 'comida', frases: ['a photo of food', 'a photo of a meal on a table', 'a photo of a dessert'] },
  { nombre: 'celebración', frases: ['a photo of a birthday party', 'a cake with candles', 'a photo of a wedding', 'christmas decorations'] },
  { nombre: 'dibujo o gráfico', frases: ['a simple drawing', 'a diagram', 'a flat graphic illustration', 'a map'] },
  {
    nombre: 'captura o documento',
    frases: ['a screenshot of a phone screen', 'a photo of a printed document', 'a photo of a receipt'],
  },
];
