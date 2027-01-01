export interface BindingType {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  priceInfo: string;
  basePrice: number;
  perPagePrice: number;
  promoThreshold: number; // Spesa minima di stampa per singola copia per avere la rilegatura in omaggio (0 = nessuna promo)
  minPages: number;
  maxPages: number;
  imageUrl: string;
}

const DORSATURA_IMAGE_URL = new URL(
  './src/assets/images/dorsatura_spillata_1798795612677.jpg',
  import.meta.url
).href;

export const BINDING_TYPES: BindingType[] = [
  {
    id: "plastic",
    title: "Spirale in Plastica",
    subtitle: "in omaggio da € 15 di stampa per copia",
    description: "L'opzione più versatile e amata dagli studenti. Perché sceglierla: Permette di aggiungere o rimuovere fogli in un secondo momento e ha un’apertura a 180° comodissima per studiare.",
    priceInfo: "da € 2,50",
    basePrice: 2.50,
    perPagePrice: 0.01,
    promoThreshold: 15,
    minPages: 1,
    maxPages: 600,
    imageUrl: "https://www.mondocopia.it/cms/contenuto/c_234/img/spirale-plastica.jpg"
  },
  {
    id: "metal",
    title: "Anelli Metallici",
    subtitle: "in omaggio da € 15 di stampa per copia",
    description: "Stabile, professionale e moderna. Perché sceglierla: Resistente e dal design pulito, è perfetta per presentazioni aziendali, calendari o portfolio che devono durare nel tempo.",
    priceInfo: "da € 4,00",
    basePrice: 4.00,
    perPagePrice: 0.01,
    promoThreshold: 15,
    minPages: 1,
    maxPages: 450,
    imageUrl: "https://transform.octanecdn.com/crop/1400x984/https://octanecdn.com/colorvisionprintingcom/colorvisionprintingcom_335300815.jpg"
  },
  {
    id: "thermal",
    title: "Brossura Flessibile (300g)",
    subtitle: "in omaggio da € 20 di stampa per copia",
    description: "L’effetto \"libro\" con copertina flessibile in cartoncino da 300g. Perché sceglierla: Finitura impeccabile e tenuta ultra-resistente per dispense importanti, manuali, cataloghi e volumi da libreria.",
    priceInfo: "da € 7,00",
    basePrice: 7.00,
    perPagePrice: 0.01,
    promoThreshold: 20,
    minPages: 1,
    maxPages: 500,
    imageUrl: "https://www.agfsolutions.it/wp-content/uploads/2021/08/Rilegatura-brossura-cucita-filo-refe.jpg.webp"
  },
  {
    id: "stitch",
    title: "Opuscolo Spillato",
    subtitle: "in omaggio da € 15 di stampa per copia",
    description: "Sottile e funzionale, trasforma i tuoi fogli in un vero libretto con piega centrale e doppie graffette. Ideale per dispense brevi, cataloghi o programmi.",
    priceInfo: "€ 1,50",
    basePrice: 1.50,
    perPagePrice: 0.00,
    promoThreshold: 15,
    minPages: 1,
    maxPages: 60,
    imageUrl: "https://static.multigrafica.net/front/img/slider/stampa-cataloghi-spillati-slider-01.webp"
  },
  {
    id: "dorsatura",
    title: "Dorsatura Spillata",
    subtitle: "in omaggio da € 15 di stampa per copia",
    description: "Rilegatura elegante e ordinata con dorso telato nastrato e spillatura laterale rinforzata. Ideale per dispense, fascicoli aziendali, manuali e presentazioni che uniscono resistenza e pulizia estetica.",
    priceInfo: "da € 2,50",
    basePrice: 2.50,
    perPagePrice: 0.01,
    promoThreshold: 15,
    minPages: 1,
    maxPages: 250,
    imageUrl: DORSATURA_IMAGE_URL
  },
  {
    id: "staple",
    title: "Doppia Spilla Metallica",
    subtitle: "€ 0,50 per documento",
    description: "Semplice, rapida e resistente con doppia spilla metallica laterale. Perfetta per fascicoli da studio, dispense quotidiane e fogli di consultazione veloce.",
    priceInfo: "€ 0,50",
    basePrice: 0.50,
    perPagePrice: 0.00,
    promoThreshold: 0,
    minPages: 1,
    maxPages: 150,
    imageUrl: "https://printo-s3.dietpixels.net/cloudinary/res/dxivtqnri/image/upload/Document-printing/Side-Staple-Binding/1649412507.jpg?quality=70&format=webp&w=1080"
  },
  {
    id: "none",
    title: "NESSUNA RILEGATURA",
    subtitle: "Solo stampe sciolte",
    description: "Riceverai le tue stampe non rilegate in fogli sciolti suddivisi con cura. Nessun costo aggiuntivo di rilegatura.",
    priceInfo: "€ 0,00",
    basePrice: 0.00,
    perPagePrice: 0.00,
    promoThreshold: 0,
    minPages: 1,
    maxPages: 9999,
    imageUrl: "https://static.multigrafica.net/front/img/slider/stampa-fascicoli-copiativi-slider-01.webp"
  }
];

// Arrotondamento ai 5 centesimi (Listino 2027)
export const round5 = (v: number): number => Math.round(v * 20) / 20;

// Listino Stampe da File 2027 (Categorie 600 dpi e 1200 dpi)
export const PRICING_CONFIG = {
  // STANDARD 600 dpi
  std600: {
    // Carta 80gr
    carta: {
      a4BwTier1Limit: 14,   // Facciate da 1 a 14
      a4BwTier1Rate: 0.10,  // € 0,10 / facciata
      a4BwTier2Rate: 0.07,  // € 0,07 / facciata (dalla 15ª in poi)
      a3BwRate: 0.25,       // € 0,25 / facciata
      a4ColorRate: 0.40,    // € 0,40 / facciata
      a3ColorRate: 1.00,    // € 1,00 / facciata
    },
    // Cartoncino 200g / 300g (solo B/N)
    cartoncino: {
      a4BwRate: 0.50,       // € 0,50 / facciata
      a3BwRate: 1.00,       // € 1,00 / facciata
    },
  },
  // ALTA DEFINIZIONE 1200 dpi
  hd1200: {
    // Carta 100gr
    carta100: {
      a4ColorRate: 0.70,    // € 0,70 / facciata
      a3ColorRate: 1.40,    // € 1,40 / facciata
    },
    // Cartoncino 200g / 300g
    cartoncino: {
      a4ColorRate: 1.50,    // € 1,50 / facciata
      a3ColorRate: 2.70,    // € 2,70 / facciata
    },
  },
  // Servizio Gestione / Ricezione File per ogni fascicolo
  fileServiceFee: 0.30,
};

/**
 * Calcola il costo delle pagine in Bianco e Nero (Listino 2027).
 * Per A4 su Carta 80gr usa la tariffa progressiva: 1-14 facciate € 0,10, dalla 15ª € 0,07.
 */
export const calcBwCost = (pages: number, isA3: boolean, isCartoncino: boolean): number => {
  if (pages <= 0) return 0;
  if (isCartoncino) {
    return pages * (isA3 ? PRICING_CONFIG.std600.cartoncino.a3BwRate : PRICING_CONFIG.std600.cartoncino.a4BwRate);
  }
  if (isA3) {
    return pages * PRICING_CONFIG.std600.carta.a3BwRate;
  }
  const tier1 = Math.min(pages, PRICING_CONFIG.std600.carta.a4BwTier1Limit);
  const tier2 = Math.max(0, pages - PRICING_CONFIG.std600.carta.a4BwTier1Limit);
  return (tier1 * PRICING_CONFIG.std600.carta.a4BwTier1Rate) + (tier2 * PRICING_CONFIG.std600.carta.a4BwTier2Rate);
};

/**
 * Restituisce la tariffa unitaria per facciata a Colori (Listino 2027).
 * Regola obbligatoria: su Cartoncino 200g/300g il colore è sempre Alta Definizione 1200 dpi.
 */
export const getColorUnitRate = (isA3: boolean, isCartoncino: boolean, isHighDef: boolean): number => {
  if (isCartoncino) {
    return isA3 ? PRICING_CONFIG.hd1200.cartoncino.a3ColorRate : PRICING_CONFIG.hd1200.cartoncino.a4ColorRate;
  }
  if (isHighDef) {
    return isA3 ? PRICING_CONFIG.hd1200.carta100.a3ColorRate : PRICING_CONFIG.hd1200.carta100.a4ColorRate;
  }
  return isA3 ? PRICING_CONFIG.std600.carta.a3ColorRate : PRICING_CONFIG.std600.carta.a4ColorRate;
};

export const WA_PHONE = "393917972545";
export const LOGO_URL = "https://sudpen.weebly.com/uploads/5/1/0/3/51034189/editor/logo-2020.png?1761932030";
export const OXFORD_LOGO_URL = "https://www.oxfordcollegemita.it/wp-content/uploads/2021/02/LOGO-OXFORD-round.png";
export const GSHEET_URL = "https://script.google.com/macros/s/AKfycbwF6i92Gzk_auVGtT7s-8zR4AHR5lRc6MZTweA-R7YB4EDXNR9lCHXD1jxmrgCz8zOf/exec";

// Parametri convenzione Oxford
export const SDA_SHIPPING_PRICE = 7.80;
export const CONVENZIONE_OXFORD_DISCOUNT = 0.20; // 20% di sconto su tutti i preventivi
export const CONVENZIONE_OXFORD_FREE_THRESHOLD = 60.00; // Rilegatura e spedizione gratis oltre 60€ scontati
