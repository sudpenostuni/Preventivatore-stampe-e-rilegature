import React, { useState, useRef, useEffect } from 'react';
import { Analytics } from "@vercel/analytics/react";
import { jsPDF } from 'jspdf';
import { 
  Trash2, Loader2, FileScan, 
  Plus, Minus, ArrowRight, ArrowDown, ArrowUp, 
  CheckCircle2, X, Download, BookOpen, ChevronLeft, ChevronRight,
  Gift, Check, Truck, Store, Tag, Sparkles, ShoppingCart, FileUp, FileText,
  Phone, User, Mail, Paperclip
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  BINDING_TYPES, 
  PRICING_CONFIG, 
  round5,
  calcBwCost,
  getColorUnitRate,
  WA_PHONE, 
  LOGO_URL, 
  OXFORD_LOGO_URL,
  GSHEET_URL, 
  SDA_SHIPPING_PRICE,
  CONVENZIONE_OXFORD_DISCOUNT,
  CONVENZIONE_OXFORD_FREE_THRESHOLD,
  BindingType 
} from './data';
import { savePreventivoToFirestore, PreventivoItem } from './firebase';

const fmt = (v: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(v);
const safeNum = (v: any) => parseInt(v?.toString() || '0') || 0;

type PrintFormat = 'A4' | 'A3';
type PaperType = 'carta' | 'cartoncino';
type PrintQuality = '600' | '1200';

interface PrintJob {
  id: string;
  name: string;
  bwPages: number;
  colorPages: number;
  cps: number;
  bindingId: string;
  fileName?: string;
  file?: File;
  isBwOnly: boolean;
  format: PrintFormat;
  paperType: PaperType;
  quality: PrintQuality;
  twoUp: boolean;
}

const createDefaultJob = (overrides: Partial<PrintJob> & { id: string; name: string; bindingId: string }): PrintJob => ({
  bwPages: 0,
  colorPages: 0,
  cps: 1,
  isBwOnly: false,
  format: 'A4',
  paperType: 'carta',
  quality: '600',
  twoUp: false,
  ...overrides,
});

const slideVariants = {
  initial: (direction: 'up' | 'down') => ({
    y: direction === 'up' ? 80 : -80,
    opacity: 0,
    scale: 0.98,
  }),
  animate: {
    y: 0,
    opacity: 1,
    scale: 1,
    transition: {
      y: { type: "spring", stiffness: 320, damping: 28 },
      opacity: { duration: 0.25 },
      scale: { duration: 0.25 }
    }
  },
  exit: (direction: 'up' | 'down') => ({
    y: direction === 'up' ? -80 : 80,
    opacity: 0,
    scale: 0.98,
    transition: {
      y: { type: "spring", stiffness: 320, damping: 28 },
      opacity: { duration: 0.2 },
      scale: { duration: 0.2 }
    }
  })
};

const NumIn = ({ v, onChange, min = 0 }: { v: number, onChange: (v: number | '') => void, min?: number }) => (
  <div className="flex items-center border border-gray-200 rounded-xl overflow-hidden h-11 bg-gray-50 shadow-inner">
    <button 
      type="button"
      onClick={() => onChange(Math.max(min, safeNum(v) - 1))} 
      className="w-11 h-full flex justify-center items-center active:bg-gray-200 border-r border-gray-200 text-gray-500 hover:text-gray-800 transition-colors"
      aria-label="Diminuisci"
    >
      <Minus size={15} />
    </button>
    <input 
      type="number" 
      value={v} 
      onChange={e => onChange(e.target.value === '' ? '' : Math.max(min, parseInt(e.target.value)))} 
      className="w-full text-center font-bold bg-transparent focus:outline-none text-sm text-gray-900" 
    />
    <button 
      type="button"
      onClick={() => onChange(safeNum(v) + 1)} 
      className="w-11 h-full flex justify-center items-center active:bg-gray-200 border-l border-gray-200 text-gray-500 hover:text-gray-800 transition-colors"
      aria-label="Aumenta"
    >
      <Plus size={15} />
    </button>
  </div>
);

const App: React.FC = () => {
  // Rilevamento marker convenzione Oxford da pathname, search o hash
  const [isOxford, setIsOxford] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const path = window.location.pathname.toLowerCase();
    const search = window.location.search.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    const stored = sessionStorage.getItem('oxford_convenzione') === 'true';

    // Se l'utente richiede esplicitamente la modalità standard
    if (search.includes('standard') || search.includes('reset') || search.includes('sudpen')) {
      sessionStorage.removeItem('oxford_convenzione');
      setIsOxford(false);
      return;
    }

    const hasOxfordMarker = path.includes('/oxford') || search.includes('oxford') || hash.includes('oxford');
    if (hasOxfordMarker) {
      sessionStorage.setItem('oxford_convenzione', 'true');
      setIsOxford(true);
    } else if (stored && path.includes('oxford')) {
      setIsOxford(true);
    } else {
      setIsOxford(false);
    }
  }, []);

  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const [customer, setCustomer] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const [confirmedOrderId, setConfirmedOrderId] = useState<string | null>(null);
  const [emailSentInfo, setEmailSentInfo] = useState<{ sent: boolean; attachmentsCount: number } | null>(null);
  const [confirmError, setConfirmError] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<'ritiro' | 'spedizione_sda'>('ritiro');
  const [shippingAddress, setShippingAddress] = useState('');
  const [isStarted, setIsStarted] = useState(false);
  const [currentStep, setCurrentStep] = useState(1);
  const [direction, setDirection] = useState<'up' | 'down'>('up');
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [selectedBindingDetail, setSelectedBindingDetail] = useState<BindingType | null>(null);
  const [activeEditingJobId, setActiveEditingJobId] = useState<string | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isBatchUploading, setIsBatchUploading] = useState(false);
  const [batchUploadProgress, setBatchUploadProgress] = useState<{ current: number; total: number; fileName: string } | null>(null);
  const [showSavedToast, setShowSavedToast] = useState(false);

  const carouselRef = useRef<HTMLDivElement>(null);
  const detailsRef = useRef<HTMLDivElement>(null);

  // Aggiornamento centralizzato opzioni fascicolo con regole automatiche Listino 2027
  const updateJobOptions = (id: string, patch: Partial<PrintJob>) => {
    setJobs(prev => prev.map(j => {
      if (j.id !== id) return j;
      const next: PrintJob = { ...j, ...patch };

      // Se si attiva Tutto B&N, disattiva automaticamente Alta Definizione 1200 dpi
      if (patch.isBwOnly === true) {
        next.quality = '600';
      }

      // Se si seleziona manualmente Alta Definizione 1200 dpi, disattiva Tutto B&N
      if (patch.quality === '1200' && next.isBwOnly) {
        next.isBwOnly = false;
      }

      // Regola obbligatoria: Cartoncino 200g/300g + pagine a colori (con Tutto B&N disattivo) -> forza 1200 dpi
      const hasColorPages = safeNum(next.colorPages) > 0;
      if (next.paperType === 'cartoncino' && hasColorPages && !next.isBwOnly) {
        next.quality = '1200';
      }

      return next;
    }));
  };

  // Calcolo totale dinamico Listino 2027 (600 dpi / 1200 dpi, A4/A3, Carta/Cartoncino, 2 su 1, Servizio File € 0,30) + Convenzione Oxford
  const calculateTotals = () => {
    let totalPrintGross = 0;
    let totalFileServiceGross = 0;
    let totalBindGross = 0;

    const preliminaryDetails = jobs.map(j => {
      const isJobBw = !!j.isBwOnly;
      const isA3 = (j.format || 'A4') === 'A3';
      const isCartoncino = (j.paperType || 'carta') === 'cartoncino';
      const twoUp = !!j.twoUp;

      const originalB = safeNum(j.bwPages);
      const originalC = safeNum(j.colorPages);

      let b = isJobBw ? (originalB + originalC) : originalB;
      let c = isJobBw ? 0 : originalC;

      // 2 Pagine su 1: dimezza le facciate arrotondando per eccesso
      if (twoUp) {
        b = Math.ceil(b / 2);
        c = Math.ceil(c / 2);
      }

      const totalPages = b + c;
      const copies = Math.max(1, safeNum(j.cps || 1));

      // Qualità effettiva (1200 dpi forzato su Cartoncino con pagine a colori se Tutto B&N è disattivo)
      const forcedHdForCartoncino = isCartoncino && c > 0 && !isJobBw;
      const effectiveQuality: PrintQuality = isJobBw
        ? '600'
        : (forcedHdForCartoncino ? '1200' : (j.quality || '600'));
      const isHighDef = effectiveQuality === '1200';

      const formatLabel = isA3 ? 'A3' : 'A4';
      const qualityLabel = isHighDef ? 'Alta Definizione 1200 dpi' : 'Standard 600 dpi';
      const paperLabel = isCartoncino
        ? 'Cartoncino 200g / 300g'
        : (isHighDef ? 'Carta 100gr' : 'Carta 80gr');

      const colUnit = getColorUnitRate(isA3, isCartoncino, isHighDef);

      // Costo stampa singola copia (usato per verifica soglia omaggio rilegatura)
      const singleCopyBwRaw = calcBwCost(b, isA3, isCartoncino);
      const singleCopyColorRaw = c * colUnit;
      const singleCopyPrintCost = round5(singleCopyBwRaw + singleCopyColorRaw);

      // Costo stampa totale fascicolo (A4 B/N progressivo applicato su pagineBN * copie)
      const totalBwRaw = calcBwCost(b * copies, isA3, isCartoncino);
      const totalColorRaw = (c * copies) * colUnit;
      const jobPrintCost = round5(totalBwRaw + totalColorRaw);

      // Servizio gestione / ricezione file: € 0,30 per ogni fascicolo
      const fileServiceFee = PRICING_CONFIG.fileServiceFee;

      // Rilegatura + regola A3 (raddoppia ×2 esclusa Doppia Spilla Metallica e Nessuna)
      const binding = BINDING_TYPES.find(bt => bt.id === j.bindingId) || BINDING_TYPES[0];
      const a3BindMultiplier = (isA3 && binding.id !== 'staple' && binding.id !== 'none') ? 2 : 1;
      const unitBindPrice = round5((binding.basePrice + (totalPages * binding.perPagePrice)) * a3BindMultiplier);
      const jobBindCost = round5((binding.basePrice + (totalPages * binding.perPagePrice)) * copies * a3BindMultiplier);

      totalPrintGross += jobPrintCost;
      totalFileServiceGross += fileServiceFee;
      totalBindGross += jobBindCost;

      return {
        job: j,
        binding,
        b,
        c,
        originalB,
        originalC,
        isJobBw,
        isA3,
        isCartoncino,
        isHighDef,
        forcedHdForCartoncino,
        effectiveQuality,
        twoUp,
        formatLabel,
        qualityLabel,
        paperLabel,
        totalPages,
        copies,
        colUnit,
        singleCopyBwCost: round5(singleCopyBwRaw),
        singleCopyColorCost: round5(singleCopyColorRaw),
        singleCopyPrintCost,
        totalBwCost: round5(totalBwRaw),
        totalColorCost: round5(totalColorRaw),
        jobPrintCost,
        fileServiceFee,
        a3BindMultiplier,
        unitBindPrice,
        jobBindCost
      };
    });

    const totalPrintGrossRounded = round5(totalPrintGross);
    const totalFileServiceGrossRounded = round5(totalFileServiceGross);
    const totalBindGrossRounded = round5(totalBindGross);
    const grossEstimateBeforeDiscounts = round5(totalPrintGrossRounded + totalFileServiceGrossRounded + totalBindGrossRounded);

    // --- LOGICA CONVENZIONE OXFORD ---
    if (isOxford) {
      const discount20Rate = CONVENZIONE_OXFORD_DISCOUNT;
      const discountedTotalBeforeThreshold = round5(grossEstimateBeforeDiscounts * (1 - discount20Rate));

      // Soglia su totale già scontato: ordini superiori ai 60 euro
      const isOver60 = discountedTotalBeforeThreshold >= CONVENZIONE_OXFORD_FREE_THRESHOLD;
      const freeBindingsInConvention = isOver60;
      const freeShippingInConvention = isOver60;

      let actualShippingCost = 0;
      if (deliveryMethod === 'spedizione_sda') {
        actualShippingCost = freeShippingInConvention ? 0 : SDA_SHIPPING_PRICE;
      }

      const jobDetails = preliminaryDetails.map(d => {
        const bindCost = freeBindingsInConvention ? 0 : d.jobBindCost;
        const jobGross = round5(d.jobPrintCost + d.fileServiceFee + bindCost);
        const jobDiscount = round5(jobGross * discount20Rate);
        const jobFinalCost = round5(Math.max(0, jobGross - jobDiscount));

        return {
          ...d,
          totalPrintCost: d.jobPrintCost,
          totalBindCost: bindCost,
          isOmaggio: freeBindingsInConvention && d.binding.id !== 'none',
          freeBindingsCount: freeBindingsInConvention ? d.copies : 0,
          allOmaggio: freeBindingsInConvention,
          missingForPromo: 0,
          discount: freeBindingsInConvention ? d.jobBindCost : 0,
          jobFinalCost
        };
      });

      const effectiveGross = round5(totalPrintGrossRounded + totalFileServiceGrossRounded + (freeBindingsInConvention ? 0 : totalBindGrossRounded));
      const totalConventionDiscount = round5(effectiveGross * discount20Rate);
      const netTotal = round5(Math.max(0, (effectiveGross - totalConventionDiscount) + actualShippingCost));
      const missingForOver60 = isOver60 ? 0 : Math.max(0, round5(CONVENZIONE_OXFORD_FREE_THRESHOLD - discountedTotalBeforeThreshold));

      return {
        grossTotal: grossEstimateBeforeDiscounts,
        totalPrintGross: totalPrintGrossRounded,
        totalFileServiceCost: totalFileServiceGrossRounded,
        totalBindGross: totalBindGrossRounded,
        totalDiscounts: round5((freeBindingsInConvention ? totalBindGrossRounded : 0) + totalConventionDiscount),
        netTotal,
        totalCopies: jobs.reduce((acc, j) => acc + Math.max(1, safeNum(j.cps || 1)), 0),
        shippingCost: actualShippingCost,
        isOver60,
        missingForOver60,
        freeBindingsInConvention,
        freeShippingInConvention,
        totalConventionDiscount,
        jobDetails
      };
    }

    // --- LOGICA STANDARD 2027 (Omaggio rilegatura su singola copia) ---
    let grossTotal = 0;
    let totalDiscounts = 0;
    let netTotal = 0;

    const jobDetails = preliminaryDetails.map(d => {
      const binding = d.binding;
      const hasPromo = binding.id !== 'none' && binding.promoThreshold > 0;
      const isOmaggio = hasPromo && d.singleCopyPrintCost >= binding.promoThreshold;
      const discount = isOmaggio ? d.jobBindCost : 0;
      const missingForPromo = (hasPromo && !isOmaggio)
        ? Math.max(0, round5(binding.promoThreshold - d.singleCopyPrintCost))
        : 0;
      const jobFinalCost = round5(Math.max(0, d.jobPrintCost + d.fileServiceFee + d.jobBindCost - discount));

      grossTotal = round5(grossTotal + d.jobPrintCost + d.fileServiceFee + d.jobBindCost);
      totalDiscounts = round5(totalDiscounts + discount);
      netTotal = round5(netTotal + jobFinalCost);

      return {
        ...d,
        totalPrintCost: d.jobPrintCost,
        totalBindCost: round5(d.jobBindCost - discount),
        isOmaggio,
        freeBindingsCount: isOmaggio ? d.copies : 0,
        allOmaggio: isOmaggio,
        missingForPromo,
        discount,
        jobFinalCost
      };
    });

    const standardShippingCost = deliveryMethod === 'spedizione_sda' ? SDA_SHIPPING_PRICE : 0;
    netTotal = round5(netTotal + standardShippingCost);

    return {
      grossTotal,
      totalPrintGross: totalPrintGrossRounded,
      totalFileServiceCost: totalFileServiceGrossRounded,
      totalBindGross: totalBindGrossRounded,
      totalDiscounts,
      netTotal,
      totalCopies: jobs.reduce((acc, j) => acc + Math.max(1, safeNum(j.cps || 1)), 0),
      shippingCost: standardShippingCost,
      isOver60: false,
      missingForOver60: 0,
      freeBindingsInConvention: false,
      freeShippingInConvention: false,
      totalConventionDiscount: 0,
      jobDetails
    };
  };

  const calculated = calculateTotals();

  // Scroll automatico sui cambi di step
  useEffect(() => {
    if (isStarted) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [isStarted, currentStep]);

  // Telemetria di apertura
  useEffect(() => {
    const logOpening = async () => {
      if (!GSHEET_URL) return;
      try {
        const payload = {
          azione: "APERTURA",
          cliente: isOxford ? "VISITATORE CONVENZIONE OXFORD" : "VISITATORE STANDARD",
          categoria: isOxford ? "CONVENZIONE OXFORD" : "STAMPE E RILEGATURE",
          totale: "0.00",
          copie: 0,
          dettagli: `Accesso ${isOxford ? 'Convenzione Oxford College' : 'Preventivo Standard 2027'}`,
          dispositivo: typeof navigator !== 'undefined' ? navigator.userAgent : '',
          risoluzione: typeof window !== 'undefined' ? `${window.screen.width}x${window.screen.height}` : '',
          lingua: typeof navigator !== 'undefined' ? navigator.language : 'it'
        };
        await fetch(GSHEET_URL, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload)
        });
      } catch (e) {
        console.warn("Telemetry ignore:", e);
      }
    };
    logOpening();
  }, [isOxford]);

  const handleSelectBindingFromCarousel = (bindingId: string) => {
    setJobs(prev => {
      // 1. Se stiamo modificando un fascicolo specifico selezionato dall'utente
      if (activeEditingJobId) {
        const found = prev.some(j => j.id === activeEditingJobId);
        if (found) {
          return prev.map(j => j.id === activeEditingJobId ? { ...j, bindingId } : j);
        }
      }

      // 2. Se c'è già esattamente 1 fascicolo esistente, aggiorniamo la rilegatura di quello
      if (prev.length === 1) {
        return [{ ...prev[0], bindingId }];
      }

      // 3. Se l'ultimo fascicolo ha ancora 0 pagine (non ancora configurato), aggiorniamo la sua rilegatura
      if (prev.length > 1 && prev[prev.length - 1].bwPages === 0 && prev[prev.length - 1].colorPages === 0) {
        return prev.map((j, idx) => idx === prev.length - 1 ? { ...j, bindingId } : j);
      }

      // 4. Se non ci sono fascicoli o tutti sono già compilati, creiamo il nuovo fascicolo con la rilegatura scelta
      const newJob = createDefaultJob({
        id: Date.now().toString(),
        name: `Fascicolo #${prev.length + 1}`,
        bindingId
      });
      return [...prev, newJob];
    });

    setActiveEditingJobId(null);
    setDirection('up');
    setIsStarted(true);
    setCurrentStep(1);

    setTimeout(() => {
      detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  // Rilegatura consigliata automatica in base al numero di pagine
  const getRecommendedBinding = (totalPages: number): string => {
    if (totalPages <= 1) return 'none'; // Fogli sciolti per pagina singola
    if (totalPages < 30) {
      // Sotto le 30 pagine: Doppia Spilla Metallica o Opuscolo spillato
      return totalPages <= 15 ? 'staple' : 'stitch';
    }
    // Da 30 pagine in poi: Spirale in plastica (la più versatile e adatta ad ogni uso)
    return 'plastic';
  };

  // Funzione universale di analisi singola del PDF
  const analyzeSinglePdf = async (file: File): Promise<{ bw: number; col: number }> => {
    const pdfjsLib = (window as any).pdfjsLib;
    if (!pdfjsLib) {
      console.warn("PDF.js not loaded, fallback standard");
      return { bw: 1, col: 0 };
    }
    try {
      const url = URL.createObjectURL(file);
      const doc = await pdfjsLib.getDocument(url).promise;
      let bw = 0, col = 0;
      for (let i = 1; i <= doc.numPages; i++) {
        const p = await doc.getPage(i);
        const vp = p.getViewport({ scale: 0.15 });
        const cvs = document.createElement('canvas');
        const ctx = cvs.getContext('2d');
        if (!ctx) continue;
        cvs.width = vp.width; cvs.height = vp.height;
        await p.render({ canvasContext: ctx, viewport: vp }).promise;
        const d = ctx.getImageData(0, 0, cvs.width, cvs.height).data;
        let isC = false;
        for (let j = 0; j < d.length; j += 40) {
          if (Math.abs(d[j] - d[j+1]) > 20 || Math.abs(d[j+1] - d[j+2]) > 20) { isC = true; break; }
        }
        isC ? col++ : bw++;
        p.cleanup();
      }
      URL.revokeObjectURL(url);
      return { bw, col };
    } catch (err) {
      console.error("Errore analisi file PDF:", err);
      return { bw: 1, col: 0 };
    }
  };

  // Caricamento cumulativo / rapido con apertura diretta carrello e rilegature consigliate
  const handleBatchUpload = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    const fileArray = Array.from(files).filter(f => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    
    if (fileArray.length === 0) return;

    setIsBatchUploading(true);
    const newJobs: PrintJob[] = [];
    const timestamp = Date.now();

    for (let idx = 0; idx < fileArray.length; idx++) {
      const file = fileArray[idx];
      setBatchUploadProgress({
        current: idx + 1,
        total: fileArray.length,
        fileName: file.name
      });

      const counts = await analyzeSinglePdf(file);
      const totalPages = counts.bw + counts.col;
      const recommendedBinding = getRecommendedBinding(totalPages);

      newJobs.push(createDefaultJob({
        id: `${timestamp}-${idx}`,
        name: file.name.replace(/\.[^/.]+$/, ""),
        fileName: file.name,
        file,
        bwPages: counts.bw,
        colorPages: counts.col,
        cps: 1,
        bindingId: recommendedBinding
      }));
    }

    setJobs(prev => {
      // Rimuoviamo eventuali job vuoti non configurati (con 0 pagine e nessun file)
      const validPrev = prev.filter(j => j.bwPages > 0 || j.colorPages > 0 || !!j.fileName);
      return [...validPrev, ...newJobs];
    });

    setIsBatchUploading(false);
    setBatchUploadProgress(null);
    setIsStarted(true);
    setIsCartOpen(true);
  };

  const analyzePdf = async (id: string, file: File) => {
    setAnalyzingId(id);
    try {
      const counts = await analyzeSinglePdf(file);
      const totalPages = counts.bw + counts.col;
      setJobs(prev => prev.map(j => {
        if (j.id === id) {
          const recBinding = getRecommendedBinding(totalPages);
          const nextQuality: PrintQuality =
            j.paperType === 'cartoncino' && counts.col > 0 && !j.isBwOnly
              ? '1200'
              : j.quality;
          return {
            ...j,
            bwPages: counts.bw,
            colorPages: counts.col,
            fileName: file.name,
            file,
            name: file.name.replace(/\.[^/.]+$/, ""),
            bindingId: (!j.bindingId || j.bindingId === 'plastic') ? recBinding : j.bindingId,
            quality: nextQuality
          };
        }
        return j;
      }));
    } finally {
      setAnalyzingId(null);
    }
  };

  const saveToBackend = async (
    overrideCustomer?: string,
    overridePhone?: string,
    sendEmail: boolean = false
  ): Promise<string | null> => {
    if (jobs.length === 0) return null;

    const finalClient = (overrideCustomer ?? customer).trim().toUpperCase() || (isOxford ? 'CLIENTE CONVENZIONE OXFORD' : 'CLIENTE WEB');
    const finalPhone = (overridePhone ?? customerPhone).trim();

    let createdId: string | null = null;

    const items: PreventivoItem[] = calculated.jobDetails.map(d => ({
      id: d.job.id,
      name: d.job.name,
      rilegatura: d.binding.title,
      rilegaturaId: d.binding.id,
      rilegaturaPrezzo: d.unitBindPrice,
      isOmaggio: !!d.isOmaggio,
      bwPages: d.b,
      colorPages: d.c,
      cps: d.copies,
      format: d.job.format || 'A4',
      paperLabel: d.paperLabel,
      qualityLabel: d.qualityLabel,
      isBwOnly: !!d.isJobBw,
      twoUp: !!d.twoUp,
      fileServiceFee: d.fileServiceFee,
      costoStampa: d.jobPrintCost,
      costoRilegatura: d.totalBindCost,
      scontoRilegatura: d.discount,
      costoSubtotale: d.jobFinalCost
    }));

    try {
      createdId = await savePreventivoToFirestore({
        cliente: finalClient,
        telefono: finalPhone,
        indirizzoSpedizione: deliveryMethod === 'spedizione_sda' ? shippingAddress.trim() : undefined,
        totale: calculated.netTotal,
        totaleLordo: calculated.grossTotal,
        totaleScontoRilegature: calculated.totalDiscounts,
        scontoConvenzione: calculated.totalConventionDiscount,
        isConvenzione: isOxford,
        ...(isOxford ? { convenzioneNome: 'Oxford College Mita' } : {}),
        tipoConsegna: deliveryMethod,
        costoSpedizione: calculated.shippingCost,
        copieTotali: calculated.totalCopies,
        items,
        stato: 'nuovo'
      });
    } catch (err) {
      console.error("Errore salvataggio Firestore:", err);
    }

    if (sendEmail) {
      try {
        const buildFormData = () => {
          const fd = new FormData();
          const orderPayload = {
            orderId: createdId || `ORD-${Date.now()}`,
            cliente: finalClient,
            telefono: finalPhone,
            indirizzoSpedizione: deliveryMethod === 'spedizione_sda' ? shippingAddress.trim() : undefined,
            totale: calculated.netTotal,
            totaleLordo: calculated.grossTotal,
            totaleScontoRilegature: calculated.totalDiscounts,
            scontoConvenzione: calculated.totalConventionDiscount,
            isConvenzione: isOxford,
            tipoConsegna: deliveryMethod,
            costoSpedizione: calculated.shippingCost,
            copieTotali: calculated.totalCopies,
            items: calculated.jobDetails.map(d => ({
              id: d.job.id,
              name: d.job.name,
              fileName: d.job.fileName,
              rilegatura: d.binding.title,
              rilegaturaId: d.binding.id,
              isOmaggio: !!d.isOmaggio,
              bwPages: d.b,
              colorPages: d.c,
              isBwOnly: !!d.isJobBw,
              twoUp: !!d.twoUp,
              format: d.formatLabel,
              paperLabel: d.paperLabel,
              qualityLabel: d.qualityLabel,
              fileServiceFee: d.fileServiceFee,
              cps: d.copies,
              costoSubtotale: d.jobFinalCost
            }))
          };

          fd.append('orderData', JSON.stringify(orderPayload));

          let count = 0;
          for (const job of jobs) {
            if (job.file) {
              fd.append('files', job.file, job.fileName || job.file.name);
              count++;
            }
          }
          return { fd, count };
        };

        // Pre-warm della sessione proxy per evitare che una 302 di rinnovo cookie trasformi la POST in GET
        await fetch('/api/health', {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store'
        }).catch(() => null);

        let { fd, count: filesCount } = buildFormData();
        let emailRes = await fetch('/api/send-order-email', {
          method: 'POST',
          credentials: 'include',
          body: fd
        });

        let contentType = emailRes.headers.get('content-type') || '';

        // Se il proxy ha intercettato la richiesta con un redirect 302 (status 409 o risposta HTML),
        // ora la cache auth è calda e ripetiamo immediatamente la POST.
        if (emailRes.status === 409 || !contentType.includes('application/json')) {
          const retryData = buildFormData();
          filesCount = retryData.count;
          emailRes = await fetch('/api/send-order-email', {
            method: 'POST',
            credentials: 'include',
            body: retryData.fd
          });
          contentType = emailRes.headers.get('content-type') || '';
        }

        if (emailRes.ok && contentType.includes('application/json')) {
          const emailJson = await emailRes.json();
          setEmailSentInfo({
            sent: true,
            attachmentsCount: emailJson.attachmentsCount ?? filesCount
          });
        } else {
          setEmailSentInfo({ sent: false, attachmentsCount: 0 });
        }
      } catch (emailErr) {
        console.warn('Avviso invio email:', emailErr);
        setEmailSentInfo({ sent: false, attachmentsCount: 0 });
      }
    }

    if (GSHEET_URL) {
      try {
        const dettagliLavori = calculated.jobDetails.map((d, idx) => {
          const promoInfo = d.isOmaggio ? " [RILEGATURA OMAGGIO]" : "";
          const opts = [
            d.formatLabel,
            d.qualityLabel,
            d.paperLabel,
            d.isJobBw ? "Tutto B&N" : null,
            d.twoUp ? "2 pag. su 1" : null
          ].filter(Boolean).join(', ');
          return `#${idx + 1} ${d.job.name} (${opts}): ${d.copies} copie | ${d.binding.title}${promoInfo} | B&N: ${d.b} | Colore: ${d.c} | File: ${fmt(d.fileServiceFee)} | Subtotale: ${fmt(d.jobFinalCost)}`;
        }).join('; ');

        const payload = {
          azione: "PREVENTIVO",
          cliente: finalClient,
          telefono: finalPhone,
          categoria: isOxford ? 'CONVENZIONE OXFORD' : 'STAMPE E RILEGATURE',
          totale: calculated.netTotal.toFixed(2),
          sconto: calculated.totalDiscounts.toFixed(2),
          copie: calculated.totalCopies,
          consegna: deliveryMethod === 'spedizione_sda' ? `Spedizione SDA (${fmt(calculated.shippingCost)})` : 'Ritiro in sede',
          dettagli: `${dettagliLavori} | Consegna: ${deliveryMethod === 'spedizione_sda' ? 'SDA' : 'Ritiro'}${isOxford ? ' [CONVENZIONE 20%]' : ''}`,
          dispositivo: typeof navigator !== 'undefined' ? navigator.userAgent : '',
          risoluzione: typeof window !== 'undefined' ? `${window.screen.width}x${window.screen.height}` : '',
          lingua: typeof navigator !== 'undefined' ? navigator.language : 'it'
        };

        await fetch(GSHEET_URL, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload)
        });
      } catch (e) {
        console.warn("Spreadsheet log notice:", e);
      }
    }

    return createdId;
  };

  const generateReceiptCanvas = (): HTMLCanvasElement | null => {
    saveToBackend();

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const width = 760;
    const headerHeight = 330;
    const itemHeight = 195;
    const footerHeight = 420;
    const height = headerHeight + (calculated.jobDetails.length * itemHeight) + footerHeight;

    canvas.width = width;
    canvas.height = height;

    // Sfondo carta
    ctx.fillStyle = '#FAF9F6';
    ctx.fillRect(0, 0, width, height);

    // Bordi
    ctx.strokeStyle = isOxford ? '#0F172A' : '#E2E8F0';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, width - 10, height - 10);
    ctx.strokeStyle = '#D1D5DB';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, width - 36, height - 36);

    // Logo & Header
    ctx.beginPath();
    ctx.arc(width / 2, 85, 38, 0, 2 * Math.PI);
    ctx.fillStyle = isOxford ? '#0C2340' : '#0F172A';
    ctx.fill();

    ctx.font = 'bold 30px sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isOxford ? 'OC' : 'SP', width / 2, 86);

    ctx.font = 'bold 26px sans-serif';
    ctx.fillStyle = '#0F172A';
    ctx.fillText(isOxford ? 'OXFORD COLLEGE MITA' : 'SUDPEN', width / 2, 160);

    ctx.font = 'bold 13px sans-serif';
    ctx.fillStyle = isOxford ? '#059669' : '#64748B';
    ctx.fillText(
      isOxford ? 'CONVENZIONE RISERVATA • LISTINO 2027 • SCONTO 20%' : 'CENTRO STAMPE E RILEGATURE DIGITALI • LISTINO 2027', 
      width / 2, 
      188
    );

    ctx.beginPath();
    ctx.setLineDash([6, 5]);
    ctx.moveTo(35, 215);
    ctx.lineTo(width - 35, 215);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);

    // Info preventivo
    ctx.textAlign = 'left';
    ctx.font = 'bold 14px monospace';
    ctx.fillStyle = '#475569';
    const currentDate = new Date().toLocaleString('it-IT', { 
      day: '2-digit', month: '2-digit', year: 'numeric', 
      hour: '2-digit', minute: '2-digit' 
    });
    ctx.fillText(`DATA: ${currentDate}`, 45, 250);
    ctx.fillText(`PREVENTIVO N.: ${isOxford ? 'OX' : 'ST'}-${Math.floor(100000 + Math.random() * 900000)}`, 45, 275);

    ctx.textAlign = 'right';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillStyle = '#0F172A';
    ctx.fillText(customer ? `CLIENTE: ${customer.toUpperCase()}${customerPhone ? ` (${customerPhone})` : ''}` : (isOxford ? 'CLIENTE CONVENZIONE' : 'PREVENTIVO ONLINE'), width - 45, 250);
    ctx.font = 'italic 12px monospace';
    ctx.fillStyle = '#64748B';
    ctx.fillText('Riepilogo preventivo non fiscale', width - 45, 275);

    // Linea solida
    ctx.beginPath();
    ctx.moveTo(35, 305);
    ctx.lineTo(width - 35, 305);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Elenco articoli
    let curY = 345;
    calculated.jobDetails.forEach((d, idx) => {
      ctx.textAlign = 'left';
      ctx.font = 'bold 17px sans-serif';
      ctx.fillStyle = '#1E3A8A';
      ctx.fillText(`#${idx + 1} ${d.job.name.toUpperCase()}`, 45, curY);

      ctx.textAlign = 'right';
      ctx.font = 'bold 19px sans-serif';
      ctx.fillStyle = '#0F172A';
      ctx.fillText(fmt(d.jobFinalCost), width - 45, curY);

      // Riga opzioni stampa
      ctx.textAlign = 'left';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillStyle = '#475569';
      const extraFlags = [
        d.isJobBw ? 'Tutto B&N' : null,
        d.twoUp ? '2 pagine su 1' : null
      ].filter(Boolean).join(' • ');
      ctx.fillText(
        `• ${d.formatLabel}  |  ${d.qualityLabel}  |  ${d.paperLabel}${extraFlags ? `  |  ${extraFlags}` : ''}`,
        55,
        curY + 28
      );

      // Riga rilegatura
      ctx.font = '13px sans-serif';
      ctx.fillStyle = '#334155';
      const a3Tag = d.a3BindMultiplier === 2 ? ' [A3 ×2]' : '';
      const promoText = d.isOmaggio ? ` (IN OMAGGIO -${fmt(d.discount)})` : '';
      ctx.fillText(
        `• Rilegatura: ${d.binding.title.toUpperCase()}${a3Tag}${promoText} (${fmt(d.unitBindPrice)} cad.)`,
        55,
        curY + 54
      );

      // Riga copie e pagine
      ctx.fillText(
        `• Copie: x${d.copies}  |  Facciate B&N: ${d.b} (${fmt(d.totalBwCost)})  |  Facciate Colore: ${d.c} (${fmt(d.totalColorCost)})`,
        55,
        curY + 80
      );

      // Riga dettaglio importi + servizio gestione file
      ctx.font = 'italic 12px sans-serif';
      ctx.fillStyle = '#64748B';
      ctx.fillText(
        `Stampe: ${fmt(d.totalPrintCost)}  |  Rilegatura: ${fmt(d.totalBindCost)}  |  Servizio gestione file: ${fmt(d.fileServiceFee)}`,
        55,
        curY + 106
      );

      if (idx < calculated.jobDetails.length - 1) {
        ctx.beginPath();
        ctx.setLineDash([4, 4]);
        ctx.moveTo(45, curY + 145);
        ctx.lineTo(width - 45, curY + 145);
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      curY += itemHeight;
    });

    curY += 10;
    ctx.beginPath();
    ctx.moveTo(35, curY);
    ctx.lineTo(width - 35, curY);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    curY += 34;
    ctx.textAlign = 'left';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillStyle = '#334155';
    ctx.fillText(`COPIE TOTALI: ${calculated.totalCopies}  •  FASCICOLI: ${jobs.length}`, 45, curY);

    curY += 24;
    ctx.fillText(`SERVIZIO GESTIONE FILE: ${fmt(calculated.totalFileServiceCost)} (${jobs.length} × € 0,30)`, 45, curY);

    // Consegna
    curY += 24;
    const consegnaLabel = deliveryMethod === 'spedizione_sda'
      ? `CONSEGNA: Spedizione Corriere Espresso SDA (${calculated.shippingCost === 0 ? 'GRATIS!' : fmt(calculated.shippingCost)})`
      : 'CONSEGNA: Ritiro in sede Ostuni (Gratuito)';
    ctx.fillText(consegnaLabel, 45, curY);

    if (isOxford) {
      curY += 24;
      ctx.fillStyle = '#059669';
      ctx.fillText(`CONVENZIONE OXFORD (-20%): -${fmt(calculated.totalConventionDiscount)}`, 45, curY);
      if (calculated.isOver60) {
        curY += 22;
        ctx.fillText(`PREMIO OLTRE 60 €: Rilegatura & Spedizione SDA GRATUITE!`, 45, curY);
      }
    } else if (calculated.totalDiscounts > 0) {
      curY += 24;
      ctx.fillStyle = '#059669';
      ctx.fillText(`SCONTI RILEGATURE OMAGGIO: -${fmt(calculated.totalDiscounts)}`, 45, curY);
    }

    ctx.textAlign = 'right';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillStyle = '#059669';
    ctx.fillText(`TOTALE: ${fmt(calculated.netTotal)}`, width - 45, curY);

    // Box WhatsApp
    curY += 55;
    ctx.fillStyle = '#ECFDF5';
    ctx.fillRect(35, curY - 15, width - 70, 52);
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(35, curY - 15, width - 70, 52);

    ctx.textAlign = 'center';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = '#065F46';
    ctx.fillText('PER INFO E INVIO FILE (WHATSAPP): 391 7972545', width / 2, curY + 18);

    // Footer
    curY += 85;
    ctx.beginPath();
    ctx.setLineDash([6, 4]);
    ctx.moveTo(100, curY);
    ctx.lineTo(width - 100, curY);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);

    curY += 35;
    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = '#1E3A8A';
    ctx.fillText(isOxford ? 'GRAZIE PER AVER SCELTO LA NOSTRA CONVENZIONE!' : 'GRAZIE PER AVER SCELTO SUDPEN!', width / 2, curY);

    ctx.font = 'italic 13px sans-serif';
    ctx.fillStyle = '#64748B';
    ctx.fillText('Invia questo preventivo su WhatsApp per confermare la lavorazione e allegare i PDF.', width / 2, curY + 26);

    return canvas;
  };

  const saveReceiptPng = () => {
    const canvas = generateReceiptCanvas();
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${isOxford ? 'OXFORD_COLLEGE' : 'SUDPEN'}_PREVENTIVO_${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();

    setShowSavedToast(true);
    setTimeout(() => setShowSavedToast(false), 4000);
  };

  const saveReceiptPdf = () => {
    const canvas = generateReceiptCanvas();
    if (!canvas) return;
    try {
      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'px',
        format: [canvas.width, canvas.height]
      });
      pdf.addImage(imgData, 'JPEG', 0, 0, canvas.width, canvas.height);
      pdf.save(`${isOxford ? 'OXFORD_COLLEGE' : 'SUDPEN'}_PREVENTIVO_${Date.now()}.pdf`);

      setShowSavedToast(true);
      setTimeout(() => setShowSavedToast(false), 4000);
    } catch (error) {
      console.error('Failed to generate PDF:', error);
    }
  };

  const getWhatsAppMessage = () => {
    let msg = isOxford 
      ? `Ciao, vorrei confermare questo preventivo in *CONVENZIONE OXFORD COLLEGE MITA* (Listino 2027):\n\n`
      : `Ciao SUDPEN, vorrei confermare questo preventivo per stampe e rilegature (Listino 2027):\n\n`;

    if (customer.trim()) {
      msg += `👤 *Cliente:* ${customer.trim()}\n`;
    }
    if (customerPhone.trim()) {
      msg += `📱 *Cellulare per conferma:* ${customerPhone.trim()}\n`;
    }
    if (customer.trim() || customerPhone.trim()) {
      msg += `\n`;
    }

    calculated.jobDetails.forEach((d, idx) => {
      const a3BindInfo = d.a3BindMultiplier === 2 ? ' (A3 ×2)' : '';
      const promoInfo = d.isOmaggio ? ` 🎁 *(IN OMAGGIO -${fmt(d.discount)})*` : '';
      const activeOpts = [
        d.isJobBw ? 'Tutto B&N' : null,
        d.twoUp ? '2 pagine su 1' : null
      ].filter(Boolean);

      msg += `📄 *DOCUMENTO #${idx + 1}: ${d.job.name.toUpperCase()}*\n`;
      msg += `• Formato: *${d.formatLabel}* | Qualità: *${d.qualityLabel}*\n`;
      msg += `• Supporto: *${d.paperLabel}*\n`;
      if (activeOpts.length > 0) {
        msg += `• Opzioni attive: *${activeOpts.join(', ')}*\n`;
      }
      msg += `• Copie: *x${d.copies}* | Pagine B&N: *${d.b}* (${fmt(d.totalBwCost)}) | Pagine Colore: *${d.c}* (${fmt(d.totalColorCost)})\n`;
      msg += `• Costo stampe: *${fmt(d.jobPrintCost)}*\n`;
      msg += `• Rilegatura: *${d.binding.title}*${a3BindInfo}${promoInfo} (${fmt(d.totalBindCost)})\n`;
      msg += `• Servizio gestione file: *+${fmt(d.fileServiceFee)}*\n`;
      msg += `• Subtotale fascicolo: *${fmt(d.jobFinalCost)}*\n\n`;
    });

    msg += `📦 *Modalità Consegna:* ${deliveryMethod === 'spedizione_sda' ? 'Spedizione Corriere Espresso SDA' : 'Ritiro in sede Ostuni'}\n`;
    if (deliveryMethod === 'spedizione_sda') {
      msg += `• Spedizione SDA: *${calculated.shippingCost === 0 ? 'GRATUITA (Promo > 60€)' : fmt(calculated.shippingCost)}*\n`;
      if (shippingAddress.trim()) {
        msg += `• Indirizzo: ${shippingAddress.trim()}\n`;
      }
    }

    if (isOxford) {
      msg += `\n🏷️ *Sconto Convenzione Oxford 20%:* -${fmt(calculated.totalConventionDiscount)}\n`;
      if (calculated.isOver60) {
        msg += `🎉 *Soglia 60€ superata:* Rilegatura e Spedizione SDA GRATUITE!\n`;
      }
    } else if (calculated.totalDiscounts > 0) {
      msg += `🎁 *Sconti Rilegature Omaggio applicati:* -${fmt(calculated.totalDiscounts)}\n`;
    }

    msg += `💰 *TOTALE DA PAGARE: ${fmt(calculated.netTotal)}* (IVA inclusa)\n\nVi invio a breve i file PDF da stampare. Grazie!`;
    return `https://api.whatsapp.com/send?phone=${WA_PHONE}&text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="max-w-md mx-auto min-h-screen flex flex-col p-4 sm:p-6 space-y-6">
      
      {/* HEADER SUPERIORE PERSISTENTE CON TASTO CARRELLO (SEMPRE ACCESSIBILE) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md -mx-4 sm:-mx-6 -mt-4 sm:-mt-6 px-4 sm:px-6 py-3 border-b border-slate-200/80 flex items-center justify-between shadow-xs mb-1">
        <div 
          onClick={() => {
            setIsStarted(false);
            setIsCartOpen(false);
          }}
          className="flex items-center gap-2 cursor-pointer select-none group"
        >
          <img 
            src={isOxford ? OXFORD_LOGO_URL : LOGO_URL} 
            alt="Logo" 
            className="h-8 w-auto object-contain transition-transform group-hover:scale-105" 
          />
          <div className="flex flex-col text-left">
            <span className="text-[11px] font-black uppercase text-slate-900 leading-tight tracking-wider">
              {isOxford ? 'Oxford College' : 'Sudpen Ostuni'}
            </span>
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
              {isOxford ? 'Convenzione Mita' : 'Stampe & Rilegature'}
            </span>
          </div>
        </div>

        {/* Tasto Carrello con Badge Articoli e Totale Spesa */}
        <button
          type="button"
          onClick={() => setIsCartOpen(true)}
          aria-label="Apri Carrello"
          className={`flex items-center gap-2 px-3 py-1.5 rounded-full border transition-all active:scale-95 cursor-pointer ${
            jobs.length > 0
              ? isOxford
                ? 'bg-amber-50 border-amber-300 text-amber-950 hover:bg-amber-100 shadow-xs'
                : 'bg-emerald-50 border-emerald-300 text-emerald-950 hover:bg-emerald-100 shadow-xs'
              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
          }`}
        >
          <div className="relative flex items-center justify-center">
            <ShoppingCart size={17} className={jobs.length > 0 ? (isOxford ? 'text-amber-700' : 'text-emerald-700') : 'text-slate-500'} />
            {jobs.length > 0 && (
              <span className={`absolute -top-2 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full text-[9px] font-black flex items-center justify-center text-white ${
                isOxford ? 'bg-amber-600 ring-2 ring-white' : 'bg-emerald-600 ring-2 ring-white'
              }`}>
                {jobs.length}
              </span>
            )}
          </div>
          <div className="flex flex-col text-left pl-1">
            <span className="text-[10px] font-black uppercase tracking-wider leading-none">
              Carrello
            </span>
            {jobs.length > 0 && (
              <span className="text-[10px] font-extrabold text-slate-800 leading-none pt-0.5">
                {fmt(calculated.netTotal)}
              </span>
            )}
          </div>
        </button>
      </header>

      {/* MODALE / DRAWER PAGINA RIASSUNTIVA (CARRELLO) */}
      <AnimatePresence>
        {isCartOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4"
            onClick={() => setIsCartOpen(false)}
          >
            <motion.div
              initial={{ y: "100%", opacity: 0.8 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "100%", opacity: 0.8 }}
              transition={{ type: "spring", damping: 26, stiffness: 280 }}
              className="bg-white w-full max-w-lg rounded-t-[32px] sm:rounded-[32px] overflow-hidden shadow-2xl flex flex-col max-h-[92vh]"
              onClick={e => e.stopPropagation()}
            >
              {/* Header Carrello */}
              <div className="p-4 sm:p-5 bg-slate-900 text-white flex justify-between items-center shrink-0 border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-white ${isOxford ? 'bg-amber-600' : 'bg-emerald-600'}`}>
                    <ShoppingCart size={18} />
                  </div>
                  <div>
                    <h3 className="font-black text-sm uppercase tracking-wide">
                      Carrello Preventivo
                    </h3>
                    <p className="text-white/60 text-[10px] font-bold uppercase tracking-wider">
                      {jobs.length === 0 
                        ? 'Nessun fascicolo aggiunto' 
                        : `${jobs.length} ${jobs.length === 1 ? 'fascicolo' : 'fascicoli'} • ${calculated.totalCopies} ${calculated.totalCopies === 1 ? 'copia totale' : 'copie totali'}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCartOpen(false)}
                  className="text-white/70 hover:text-white p-2 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label="Chiudi Carrello"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Corpo Scorrevole Carrello */}
              <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1 bg-yellow-50/40">
                {jobs.length === 0 ? (
                  /* Stato Carrello Vuoto */
                  <div className="py-12 text-center space-y-4">
                    <div className="w-16 h-16 mx-auto rounded-3xl bg-yellow-100/70 flex items-center justify-center text-amber-600">
                      <ShoppingCart size={32} />
                    </div>
                    <div className="space-y-1">
                      <h4 className="font-black text-slate-800 uppercase text-sm">Il tuo carrello è vuoto</h4>
                      <p className="text-slate-500 text-xs max-w-xs mx-auto">
                        Inizia scegliendo una rilegatura per configurare il tuo documento e vedere il preventivo.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCartOpen(false);
                        setIsStarted(false);
                      }}
                      className={`px-5 py-3 ${isOxford ? 'bg-amber-600 hover:bg-amber-500' : 'bg-emerald-600 hover:bg-emerald-500'} text-white font-black text-xs uppercase rounded-xl shadow cursor-pointer`}
                    >
                      Sfoglia Rilegature & Inizia
                    </button>
                  </div>
                ) : (
                  /* Articoli nel Carrello */
                  <>
                    {/* Lista Fascicoli nel Carrello */}
                    <div className="space-y-3">
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                          Fascicoli Configurati ({jobs.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setIsCartOpen(false);
                            setIsStarted(true);
                            setCurrentStep(1);
                            const newJob = createDefaultJob({
                              id: Date.now().toString(),
                              name: `Fascicolo #${jobs.length + 1}`,
                              bindingId: 'plastic'
                            });
                            setJobs(prev => [...prev, newJob]);
                          }}
                          className="text-[10px] font-black uppercase text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
                        >
                          <Plus size={12} /> Aggiungi Altro Fascicolo
                        </button>
                      </div>

                      {calculated.jobDetails.map((d, idx) => (
                        <div 
                          key={d.job.id} 
                          className="bg-yellow-50/70 border border-yellow-200 rounded-2xl p-4 space-y-3 shadow-xs hover:border-yellow-300 transition-colors"
                        >
                          <div className="flex justify-between items-start gap-2">
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-black text-slate-900 text-xs uppercase truncate">
                                  #{idx + 1} {d.job.name}
                                </span>
                                {d.job.fileName && (
                                  <span className="text-[9px] bg-yellow-100/80 text-slate-700 px-1.5 py-0.5 rounded font-mono truncate max-w-[110px]">
                                    {d.job.fileName}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                <span className="text-[10px] text-slate-500 font-bold uppercase">Rilegatura:</span>
                                <select
                                  value={d.job.bindingId}
                                  onChange={e => {
                                    const newBid = e.target.value;
                                    updateJobOptions(d.job.id, { bindingId: newBid });
                                  }}
                                  className="text-[11px] font-black text-slate-800 bg-white hover:bg-yellow-50 border border-yellow-300 rounded-lg px-2 py-0.5 focus:outline-none cursor-pointer"
                                >
                                  {BINDING_TYPES.map(bt => (
                                    <option key={bt.id} value={bt.id}>
                                      {bt.title} {bt.id === 'none' ? '(Fogli sciolti)' : `(${bt.priceInfo})`}
                                    </option>
                                  ))}
                                </select>
                                {d.a3BindMultiplier === 2 && (
                                  <span className="text-[9px] font-black uppercase bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.5 rounded-md">
                                    A3 ×2
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Tasto Rimuovi */}
                            <button
                              type="button"
                              onClick={() => {
                                setJobs(prev => prev.filter(j => j.id !== d.job.id));
                              }}
                              className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                              title="Elimina dal carrello"
                              aria-label="Elimina fascicolo"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>

                          {/* Opzioni Stampa 2027 modificabili nel Carrello */}
                          <div className="bg-white/80 border border-yellow-200/90 rounded-xl p-2.5 space-y-2 text-[10px]">
                            <div className="grid grid-cols-2 gap-2">
                              {/* Formato A4 / A3 */}
                              <div className="space-y-1">
                                <span className="font-black uppercase text-slate-500 text-[9px] block">Formato</span>
                                <div className="grid grid-cols-2 gap-1">
                                  {(['A4', 'A3'] as PrintFormat[]).map(f => (
                                    <button
                                      key={f}
                                      type="button"
                                      onClick={() => updateJobOptions(d.job.id, { format: f })}
                                      className={`py-1 rounded-lg font-black uppercase transition-colors cursor-pointer ${
                                        d.formatLabel === f
                                          ? 'bg-slate-900 text-white'
                                          : 'bg-yellow-50 text-slate-600 border border-yellow-200 hover:bg-yellow-100'
                                      }`}
                                    >
                                      {f}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* Qualità 600 / 1200 dpi */}
                              <div className="space-y-1">
                                <span className="font-black uppercase text-slate-500 text-[9px] block">Qualità</span>
                                <div className="grid grid-cols-2 gap-1">
                                  <button
                                    type="button"
                                    disabled={d.forcedHdForCartoncino}
                                    onClick={() => updateJobOptions(d.job.id, { quality: '600' })}
                                    className={`py-1 rounded-lg font-black uppercase transition-colors ${
                                      !d.isHighDef
                                        ? 'bg-slate-900 text-white cursor-pointer'
                                        : d.forcedHdForCartoncino
                                          ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                                          : 'bg-yellow-50 text-slate-600 border border-yellow-200 hover:bg-yellow-100 cursor-pointer'
                                    }`}
                                    title={d.forcedHdForCartoncino ? 'Colori su cartoncino disponibili solo in 1200 dpi' : 'Standard 600 dpi'}
                                  >
                                    600 dpi
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateJobOptions(d.job.id, { quality: '1200' })}
                                    className={`py-1 rounded-lg font-black uppercase transition-colors cursor-pointer ${
                                      d.isHighDef
                                        ? 'bg-amber-600 text-white'
                                        : 'bg-yellow-50 text-slate-600 border border-yellow-200 hover:bg-yellow-100'
                                    }`}
                                  >
                                    1200 dpi
                                  </button>
                                </div>
                              </div>
                            </div>

                            {/* Supporto Carta / Cartoncino */}
                            <div className="space-y-1">
                              <span className="font-black uppercase text-slate-500 text-[9px] block">Supporto</span>
                              <div className="grid grid-cols-2 gap-1">
                                <button
                                  type="button"
                                  onClick={() => updateJobOptions(d.job.id, { paperType: 'carta' })}
                                  className={`py-1 px-2 rounded-lg font-black uppercase transition-colors cursor-pointer truncate ${
                                    !d.isCartoncino
                                      ? 'bg-slate-900 text-white'
                                      : 'bg-yellow-50 text-slate-600 border border-yellow-200 hover:bg-yellow-100'
                                  }`}
                                >
                                  {d.isHighDef && !d.isCartoncino ? 'Carta 100gr' : 'Carta 80gr'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateJobOptions(d.job.id, { paperType: 'cartoncino' })}
                                  className={`py-1 px-2 rounded-lg font-black uppercase transition-colors cursor-pointer truncate ${
                                    d.isCartoncino
                                      ? 'bg-slate-900 text-white'
                                      : 'bg-yellow-50 text-slate-600 border border-yellow-200 hover:bg-yellow-100'
                                  }`}
                                >
                                  Cartoncino 200/300g
                                </button>
                              </div>
                              {d.forcedHdForCartoncino && (
                                <p className="text-[9px] text-amber-800 font-bold pt-0.5">
                                  Colori su cartoncino: Alta Definizione 1200 dpi attiva automaticamente.
                                </p>
                              )}
                            </div>

                            {/* Toggle 2 Pagine su 1 */}
                            <div className="flex items-center justify-between pt-1 border-t border-yellow-100">
                              <div>
                                <span className="font-black uppercase text-slate-700 text-[9px] block">2 Pagine su 1</span>
                                <span className="text-[9px] text-slate-500">
                                  {d.twoUp ? `Facciate dimezzate: ${d.originalB + d.originalC} → ${d.totalPages}` : 'Dimezza le facciate (arrotondato per eccesso)'}
                                </span>
                              </div>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={d.twoUp}
                                onClick={() => updateJobOptions(d.job.id, { twoUp: !d.twoUp })}
                                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${d.twoUp ? 'bg-emerald-600' : 'bg-slate-300'}`}
                                title="Attiva/Disattiva 2 pagine su 1"
                              >
                                <span
                                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${d.twoUp ? 'translate-x-4' : 'translate-x-0'}`}
                                />
                              </button>
                            </div>
                          </div>

                          {/* Dettagli Pagine, Costi & Switch Tutto Bianco e Nero */}
                          <div className="flex items-center justify-between gap-3 text-[11px] bg-yellow-100/60 p-2.5 rounded-xl border border-yellow-200/80">
                            <div className="min-w-0 flex-1">
                              <span className="text-slate-500 block text-[9px] font-black uppercase">Pagine B&N</span>
                              <span className="font-bold text-slate-800 text-xs">{d.b} pag</span>
                              <span className="text-[10px] text-slate-600 block">{fmt(d.totalBwCost)}</span>
                            </div>

                            <div className="min-w-0 flex-1">
                              <span className="text-slate-500 block text-[9px] font-black uppercase">Pagine Colore</span>
                              <span className="font-bold text-slate-800 text-xs">{d.c} pag</span>
                              <span className="text-[10px] text-slate-600 block">
                                {d.isJobBw && (d.originalC || 0) > 0 ? (
                                  <span className="text-slate-400 line-through">era {d.originalC} col.</span>
                                ) : (
                                  fmt(d.totalColorCost)
                                )}
                              </span>
                            </div>

                            {/* Toggle Tutto B&N posizionato sul lato destro del box */}
                            <div className="flex flex-col items-end justify-center shrink-0 pl-3 border-l border-yellow-300/80">
                              <span className="text-[9px] font-black uppercase tracking-wider text-slate-700 mb-1">
                                Tutto B&N
                              </span>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={d.isJobBw}
                                onClick={() => updateJobOptions(d.job.id, { isBwOnly: !d.isJobBw })}
                                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${d.isJobBw ? 'bg-slate-900' : 'bg-slate-300'}`}
                                title="Attiva/Disattiva tutto in bianco e nero"
                              >
                                <span
                                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${d.isJobBw ? 'translate-x-5' : 'translate-x-0'}`}
                                />
                              </button>
                            </div>
                          </div>

                          {/* Dettaglio Servizio gestione file */}
                          <div className="flex items-center justify-between text-[10px] text-slate-600 px-1">
                            <span className="font-semibold">Servizio gestione file:</span>
                            <span className="font-bold text-slate-800">+{fmt(d.fileServiceFee)}</span>
                          </div>

                          {/* Banner Omaggio / Soglia Singola Copia per Fascicolo */}
                          {d.isOmaggio && (
                            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase flex items-center justify-between">
                              <span className="flex items-center gap-1">
                                <Gift size={12} className="text-emerald-600" />
                                Rilegatura in Omaggio!
                              </span>
                              <span className="font-black">-{fmt(d.discount)}</span>
                            </div>
                          )}
                          {!d.isOmaggio && d.missingForPromo > 0 && !isOxford && (
                            <div className="bg-emerald-50/70 border border-emerald-200/70 text-emerald-800 px-2.5 py-1 rounded-lg text-[10px] font-medium flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1 shrink-0 font-bold">
                                <Gift size={11} className="text-emerald-600" />
                                Omaggio ({fmt(d.binding.promoThreshold)}/copia):
                              </span>
                              <span className="text-right">mancano <strong>{fmt(d.missingForPromo)}</strong> / copia</span>
                            </div>
                          )}

                          {/* Controlli Copie e Subtotale Fascicolo */}
                          <div className="flex items-center justify-between pt-1 border-t border-yellow-200/70">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-black uppercase text-slate-500">Copie:</span>
                              <div className="flex items-center border border-yellow-300 rounded-lg overflow-hidden bg-white h-7">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setJobs(prev => prev.map(j => j.id === d.job.id ? { ...j, cps: Math.max(1, (j.cps || 1) - 1) } : j));
                                  }}
                                  className="w-7 h-full flex items-center justify-center text-slate-600 hover:bg-yellow-100 active:bg-yellow-200 cursor-pointer"
                                  aria-label="Diminuisci copie"
                                >
                                  <Minus size={12} />
                                </button>
                                <span className="w-8 text-center text-xs font-black text-slate-900">
                                  {d.copies}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setJobs(prev => prev.map(j => j.id === d.job.id ? { ...j, cps: (j.cps || 1) + 1 } : j));
                                  }}
                                  className="w-7 h-full flex items-center justify-center text-slate-600 hover:bg-yellow-100 active:bg-yellow-200 cursor-pointer"
                                  aria-label="Aumenta copie"
                                >
                                  <Plus size={12} />
                                </button>
                              </div>
                            </div>

                            <div className="text-right">
                              <span className="text-[10px] font-black uppercase text-slate-500 block">Subtotale</span>
                              <span className="font-black text-sm text-slate-900">
                                {fmt(d.jobFinalCost)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Riepilogo Spesa & Sconti nel Carrello */}
                    <div className="bg-yellow-50/90 rounded-2xl p-4 border border-yellow-200 space-y-2 text-xs">
                      <div className="flex justify-between items-center text-slate-600">
                        <span>Totale Stampe:</span>
                        <span className="font-bold text-slate-800">
                          {fmt(calculated.totalPrintGross)}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-slate-600">
                        <span>Servizio Gestione File ({jobs.length} × € 0,30):</span>
                        <span className="font-bold text-slate-800">
                          {fmt(calculated.totalFileServiceCost)}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-slate-600">
                        <span>Totale Rilegature:</span>
                        <span className="font-bold text-slate-800">
                          {fmt(calculated.totalBindGross)}
                        </span>
                      </div>
                      {deliveryMethod === 'spedizione_sda' && (
                        <div className="flex justify-between items-center text-slate-600">
                          <span>Spedizione SDA:</span>
                          <span className={`font-bold ${calculated.shippingCost === 0 ? 'text-emerald-700 font-black' : 'text-slate-800'}`}>
                            {calculated.shippingCost === 0 ? 'GRATIS (> 60€)' : fmt(calculated.shippingCost)}
                          </span>
                        </div>
                      )}
                      {isOxford ? (
                        <div className="flex justify-between items-center text-emerald-700 font-bold">
                          <span>Sconto Convenzione Oxford (20%):</span>
                          <span>-{fmt(calculated.totalConventionDiscount)}</span>
                        </div>
                      ) : (
                        calculated.totalDiscounts > 0 && (
                          <div className="flex justify-between items-center text-emerald-700 font-bold">
                            <span>Sconti Rilegature Omaggio:</span>
                            <span>-{fmt(calculated.totalDiscounts)}</span>
                          </div>
                        )
                      )}

                      <div className="pt-2 border-t border-yellow-200 flex justify-between items-center">
                        <div>
                          <span className="font-black uppercase text-slate-900 text-xs block">Totale Carrello:</span>
                          <span className="text-[10px] text-slate-500 font-medium">IVA inclusa • Arrotondato ai 5 cent</span>
                        </div>
                        <span className="text-2xl font-black text-emerald-700">
                          {fmt(calculated.netTotal)}
                        </span>
                      </div>
                    </div>

                    {/* BOX CONSEGNA: Spostato sul fondo del modale (sotto il totale) */}
                    <div className="bg-yellow-50/90 rounded-2xl p-3.5 border border-yellow-200 space-y-2.5">
                      <div className="flex items-center justify-between text-xs flex-wrap gap-2">
                        <span className="font-bold text-slate-700 uppercase text-[10px] tracking-wider flex items-center gap-1.5">
                          <Truck size={13} className="text-slate-500" />
                          Modalità di Consegna:
                        </span>
                        <div className="flex gap-1.5 w-full sm:w-auto">
                          <button
                            type="button"
                            onClick={() => setDeliveryMethod('spedizione_sda')}
                            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-xl text-[10px] font-black uppercase transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                              deliveryMethod === 'spedizione_sda' 
                                ? (isOxford ? 'bg-amber-600 text-white shadow-xs' : 'bg-emerald-600 text-white shadow-xs')
                                : 'bg-white text-slate-600 border border-yellow-200 hover:bg-yellow-100/60'
                            }`}
                          >
                            <Truck size={12} />
                            Spedizione SDA {calculated.shippingCost === 0 ? '(Gratis)' : `(${fmt(SDA_SHIPPING_PRICE)})`}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeliveryMethod('ritiro')}
                            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-xl text-[10px] font-black uppercase transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                              deliveryMethod === 'ritiro' 
                                ? (isOxford ? 'bg-amber-600 text-white shadow-xs' : 'bg-emerald-600 text-white shadow-xs')
                                : 'bg-white text-slate-600 border border-yellow-200 hover:bg-yellow-100/60'
                            }`}
                          >
                            <Store size={12} />
                            Ritiro Ostuni (Gratis)
                          </button>
                        </div>
                      </div>

                      {deliveryMethod === 'spedizione_sda' && (
                        <div className="pt-1">
                          <input 
                            type="text" 
                            value={shippingAddress}
                            onChange={e => setShippingAddress(e.target.value)}
                            placeholder="Indirizzo e CAP per la spedizione SDA (facoltativo)"
                            className="w-full h-9 px-3 bg-white border border-yellow-200 rounded-xl text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-amber-400"
                          />
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Footer Azioni Carrello (Fuso con Riepilogo Stampe e Rilegature) */}
              {jobs.length > 0 && (
                <div className="p-4 sm:p-5 bg-yellow-50/80 border-t border-yellow-200 space-y-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmedOrderId(null);
                      setEmailSentInfo(null);
                      setConfirmError('');
                      setIsConfirmModalOpen(true);
                    }}
                    className={`w-full h-13 ${isOxford ? 'bg-amber-600 hover:bg-amber-500' : 'bg-emerald-600 hover:bg-emerald-500'} text-white font-black text-xs sm:text-sm uppercase rounded-2xl flex items-center justify-center gap-2 shadow-lg transition-transform active:scale-[0.98] cursor-pointer`}
                  >
                    <Mail size={16} />
                    Conferma Ordine & Invia File <ArrowRight size={16} />
                  </button>

                  <div className="grid grid-cols-3 gap-1.5">
                    <a
                      onClick={() => saveToBackend()}
                      href={getWhatsAppMessage()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-10 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-black text-[10px] uppercase rounded-xl flex items-center justify-center gap-1 cursor-pointer transition-colors"
                    >
                      <svg className="w-3.5 h-3.5 fill-current text-emerald-600 shrink-0" viewBox="0 0 24 24">
                        <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.514 2.266 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.724-1.455L0 24zm6.59-4.846c1.6.95 3.188 1.449 4.825 1.451 5.436 0 9.86-4.42 9.864-9.864.002-2.637-1.03-5.114-2.906-6.99C16.546 1.866 14.072 1.83 11.43 1.83c-5.44 0-9.866 4.418-9.87 9.864 0 1.902.504 3.75 1.464 5.362l-.993 3.628 3.717-.975zm11.167-7.464c-.309-.155-1.829-.902-2.107-1.002-.278-.1-.48-.15-.68.15-.2.3-.775.976-.95 1.176-.175.2-.351.225-.66.07-.309-.155-1.305-.48-2.485-1.534-.918-.818-1.538-1.829-1.718-2.137-.18-.31-.02-.477.135-.632.14-.139.31-.35.465-.525.155-.175.206-.3.309-.5.103-.2.051-.375-.025-.525-.077-.15-1.002-2.414-1.378-3.32-.367-.88-.74-.76-.102-.76-.2-.05-.401-.05-.575.125-.175.175-.68.665-.68 1.62s.696 1.874.794 2.005c.1.13 1.369 2.091 3.316 2.93.463.2.824.32 1.107.41.466.147.89.126 1.226.076.375-.056 1.143-.467 1.302-.917.16-.45.16-.837.113-.917-.047-.08-.175-.13-.484-.285z" />
                      </svg>
                      WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        saveReceiptPdf();
                      }}
                      className="h-10 bg-slate-800 hover:bg-slate-700 text-white font-black text-[10px] uppercase rounded-xl flex items-center justify-center gap-1 cursor-pointer shadow-xs"
                    >
                      <Download size={12} /> PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        saveReceiptPng();
                      }}
                      className="h-10 bg-white hover:bg-yellow-100/70 text-slate-800 font-black text-[10px] uppercase rounded-xl border border-yellow-200 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Download size={12} /> PNG
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setIsCartOpen(false);
                      setIsStarted(true);
                      setCurrentStep(1);
                    }}
                    className="w-full h-9 bg-white hover:bg-yellow-100/60 text-slate-600 font-bold text-[10px] uppercase rounded-xl border border-yellow-200 transition-colors cursor-pointer"
                  >
                    Modifica Pagine e Copie
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODALE CONFERMA ORDINE CON NOME, CELLULARE, FIREBASE E INVIO EMAIL CON FILE ALLEGATI */}
      <AnimatePresence>
        {isConfirmModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
            onClick={() => {
              if (!isSavingOrder) setIsConfirmModalOpen(false);
            }}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              onClick={e => e.stopPropagation()}
              className="bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl border border-slate-100 flex flex-col max-h-[90vh]"
            >
              {/* Header Modale */}
              <div className="p-5 bg-slate-900 text-white flex justify-between items-center shrink-0">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-2xl flex items-center justify-center text-white ${isOxford ? 'bg-amber-600' : 'bg-emerald-600'} shadow-md`}>
                    <CheckCircle2 size={20} />
                  </div>
                  <div>
                    <h3 className="font-black text-sm uppercase tracking-wide">
                      Conferma il tuo Ordine
                    </h3>
                    <p className="text-white/60 text-[11px] font-medium">
                      Inserisci i tuoi dati per inviare ordine e file
                    </p>
                  </div>
                </div>
                {!isSavingOrder && (
                  <button
                    type="button"
                    onClick={() => setIsConfirmModalOpen(false)}
                    className="text-white/60 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                )}
              </div>

              {/* Corpo Modale */}
              <div className="p-6 space-y-4 overflow-y-auto">
                {confirmedOrderId ? (
                  /* Stato Successo con ID Firebase e Conferma Email */
                  <div className="text-center py-4 space-y-3">
                    <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shadow-inner">
                      <Check size={32} strokeWidth={3} />
                    </div>
                    <div className="space-y-1.5">
                      <h4 className="font-black text-slate-900 text-lg uppercase">
                        Ordine Inviato con Successo!
                      </h4>
                      <p className="text-slate-600 text-xs">
                        Grazie <strong>{customer}</strong>, il tuo ordine è stato registrato su Firebase e inviato via email al reparto stampe.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                        <span className="px-3 py-1 bg-slate-100 border border-slate-200 rounded-lg text-[11px] font-mono font-bold text-slate-700">
                          ID: {confirmedOrderId.slice(0, 10).toUpperCase()}
                        </span>
                        {emailSentInfo?.sent && (
                          <span className="px-3 py-1 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                            <Mail size={12} /> Email inviata ({emailSentInfo.attachmentsCount} PDF allegat{emailSentInfo.attachmentsCount === 1 ? 'o' : 'i'})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 space-y-2">
                      <a
                        href={getWhatsAppMessage()}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          setIsConfirmModalOpen(false);
                          setIsCartOpen(false);
                        }}
                        className={`w-full h-12 ${isOxford ? 'bg-amber-600 hover:bg-amber-500' : 'bg-emerald-600 hover:bg-emerald-500'} text-white font-bold text-sm uppercase rounded-xl flex items-center justify-center gap-2 shadow-md cursor-pointer`}
                      >
                        Invia Riepilogo anche su WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          setIsConfirmModalOpen(false);
                        }}
                        className="w-full py-2.5 text-slate-500 hover:text-slate-800 text-xs font-bold uppercase cursor-pointer"
                      >
                        Chiudi
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Form Inserimento Dati */
                  <>
                    {/* Riepilogo Veloce Spesa */}
                    <div className="bg-yellow-50/90 rounded-2xl p-3 border border-yellow-200 flex justify-between items-center text-xs">
                      <div>
                        <span className="font-bold text-slate-500 uppercase text-[10px] block">Riepilogo:</span>
                        <span className="font-black text-slate-800">
                          {jobs.length} {jobs.length === 1 ? 'documento' : 'documenti'} • {deliveryMethod === 'spedizione_sda' ? 'Spedizione SDA' : 'Ritiro Ostuni'}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-slate-500 uppercase text-[10px] block">Totale:</span>
                        <span className="font-black text-base text-emerald-700">
                          {fmt(calculated.netTotal)}
                        </span>
                      </div>
                    </div>

                    {/* Stato File PDF Allegati all'Ordine */}
                    <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black uppercase text-emerald-900 flex items-center gap-1.5">
                          <Paperclip size={13} className="text-emerald-700" />
                          File PDF Allegati all'Email ({jobs.filter(j => !!j.file).length}/{jobs.length})
                        </span>
                      </div>
                      <div className="space-y-1.5 max-h-28 overflow-y-auto">
                        {jobs.map((j, i) => (
                          <div key={j.id} className="flex items-center justify-between gap-2 text-[11px] bg-white/90 px-2.5 py-1.5 rounded-xl border border-emerald-100">
                            <span className="font-bold text-slate-700 truncate">
                              #{i + 1} {j.fileName || j.name}
                            </span>
                            {j.file ? (
                              <span className="text-[10px] font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md shrink-0">
                                PDF Allegato ✓
                              </span>
                            ) : (
                              <label className="text-[10px] font-black text-amber-700 bg-amber-100 hover:bg-amber-200 px-2 py-0.5 rounded-md shrink-0 cursor-pointer transition-colors">
                                + Allega PDF
                                <input
                                  type="file"
                                  accept=".pdf,application/pdf"
                                  className="hidden"
                                  onChange={e => {
                                    const f = e.target.files?.[0];
                                    if (f) {
                                      setJobs(prev => prev.map(item => item.id === j.id ? { ...item, file: f, fileName: f.name } : item));
                                    }
                                  }}
                                />
                              </label>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Campi Input */}
                    <div className="space-y-3">
                      <div>
                        <label className="block text-[11px] font-black uppercase text-slate-700 mb-1">
                          Nome e Cognome <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            required
                            value={customer}
                            onChange={e => {
                              setCustomer(e.target.value);
                              if (confirmError) setConfirmError('');
                            }}
                            placeholder="Es. Mario Rossi"
                            className="w-full h-12 pl-10 pr-3 bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-800 focus:ring-1 focus:ring-slate-800"
                          />
                          <User size={18} className="absolute left-3 top-3.5 text-slate-400 pointer-events-none" />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-black uppercase text-slate-700 mb-1">
                          Numero di Cellulare <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative">
                          <input
                            type="tel"
                            required
                            value={customerPhone}
                            onChange={e => {
                              setCustomerPhone(e.target.value);
                              if (confirmError) setConfirmError('');
                            }}
                            placeholder="Es. 333 1234567"
                            className="w-full h-12 pl-10 pr-3 bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-800 focus:ring-1 focus:ring-slate-800"
                          />
                          <Phone size={18} className="absolute left-3 top-3.5 text-slate-400 pointer-events-none" />
                        </div>
                        <p className="text-[10px] text-slate-400 font-medium mt-1">
                          Utilizzeremo il tuo cellulare per inviarti conferma e notifica di ordine pronto.
                        </p>
                      </div>

                      {confirmError && (
                        <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-semibold">
                          {confirmError}
                        </div>
                      )}
                    </div>

                    {/* Bottone Invia / Conferma */}
                    <div className="pt-2">
                      <button
                        type="button"
                        disabled={isSavingOrder}
                        onClick={async () => {
                          if (!customer.trim()) {
                            setConfirmError('Inserisci il tuo nome e cognome');
                            return;
                          }
                          if (!customerPhone.trim() || customerPhone.trim().length < 6) {
                            setConfirmError('Inserisci un numero di cellulare valido');
                            return;
                          }
                          setConfirmError('');
                          setIsSavingOrder(true);
                          try {
                            const newId = await saveToBackend(customer, customerPhone, true);
                            setIsSavingOrder(false);
                            setConfirmedOrderId(newId || 'CONF-OK');
                          } catch (err) {
                            setIsSavingOrder(false);
                            setConfirmError('Errore durante l\'invio dell\'ordine. Riprova.');
                          }
                        }}
                        className={`w-full h-13 ${isOxford ? 'bg-amber-600 hover:bg-amber-500' : 'bg-emerald-600 hover:bg-emerald-500'} text-white font-black text-xs sm:text-sm uppercase rounded-2xl flex items-center justify-center gap-2 shadow-lg transition-transform active:scale-[0.98] cursor-pointer disabled:opacity-50`}
                      >
                        {isSavingOrder ? (
                          <>
                            <Loader2 size={18} className="animate-spin" /> Invio Ordine e File PDF in corso...
                          </>
                        ) : (
                          <>
                            Conferma Ordine & Invia File <ArrowRight size={16} />
                          </>
                        )}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Overlay elaborazione Batch PDF con calcolo rilegature consigliate */}
      <AnimatePresence>
        {isBatchUploading && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-white rounded-3xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl border border-slate-150"
            >
              <div className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center text-white ${isOxford ? 'bg-amber-600' : 'bg-emerald-600'} shadow-lg shadow-emerald-900/15`}>
                <Loader2 size={28} className="animate-spin" />
              </div>
              <div className="space-y-1">
                <h4 className="font-black text-slate-900 uppercase text-sm">
                  Analisi PDF & Pagine in Corso
                </h4>
                <p className="text-slate-500 text-xs font-medium">
                  {batchUploadProgress 
                    ? `Elaborazione file ${batchUploadProgress.current} di ${batchUploadProgress.total}...`
                    : 'Lettura dei file e calcolo delle pagine...'}
                </p>
                {batchUploadProgress?.fileName && (
                  <p className="text-[11px] font-mono font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg truncate max-w-xs mx-auto border border-slate-200">
                    {batchUploadProgress.fileName}
                  </p>
                )}
              </div>
              <div className="text-[10px] text-emerald-700 font-extrabold uppercase tracking-wider bg-emerald-50 py-1.5 px-3 rounded-full inline-block border border-emerald-200">
                ✨ Applicazione rilegature consigliate...
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modale dettagli tecnici singola rilegatura */}
      <AnimatePresence>
        {selectedBindingDetail && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-4"
            onClick={() => setSelectedBindingDetail(null)}
          >
            <motion.div 
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
              onClick={e => e.stopPropagation()}
            >
              <div className="relative w-full aspect-video bg-gray-900 overflow-hidden shrink-0">
                <img 
                  src={selectedBindingDetail.imageUrl} 
                  alt={selectedBindingDetail.title} 
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <button 
                  onClick={() => setSelectedBindingDetail(null)}
                  className="absolute top-3 right-3 bg-black/40 hover:bg-black/60 text-white p-2 rounded-full backdrop-blur-md transition-colors z-10 cursor-pointer"
                  aria-label="Chiudi"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-6 space-y-4 overflow-y-auto">
                <div>
                  <h3 className="text-xl font-black text-gray-900 uppercase">
                    {selectedBindingDetail.title}
                  </h3>
                  <p className="text-emerald-700 text-xs font-black uppercase tracking-wide mt-1">
                    {isOxford 
                      ? 'Gratuita per ordini oltre 60 € già scontati' 
                      : selectedBindingDetail.subtitle}
                  </p>
                </div>

                <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-150 space-y-2 text-xs">
                  <div className="flex justify-between items-center text-slate-700">
                    <span className="font-bold">Tariffa base (A4):</span>
                    <span className="font-black text-brandBlue">{selectedBindingDetail.priceInfo}</span>
                  </div>
                  {selectedBindingDetail.basePrice > 0 && selectedBindingDetail.id !== 'staple' && (
                    <div className="flex justify-between items-center text-slate-700">
                      <span className="font-bold">Formato A3:</span>
                      <span className="font-bold text-slate-800">Tariffa rilegatura ×2</span>
                    </div>
                  )}
                  {isOxford ? (
                    <div className="flex justify-between items-center text-emerald-800 bg-emerald-100/60 p-2.5 rounded-xl border border-emerald-200">
                      <span className="font-bold flex items-center gap-1.5">
                        <Gift size={15} /> Promo Oxford:
                      </span>
                      <span className="font-black">GRATIS sopra 60 €</span>
                    </div>
                  ) : (
                    selectedBindingDetail.promoThreshold > 0 && (
                      <div className="flex justify-between items-center text-emerald-800 bg-emerald-100/60 p-2 rounded-xl border border-emerald-200">
                        <span className="font-bold flex items-center gap-1">
                          <Gift size={14} /> Soglia Omaggio:
                        </span>
                        <span className="font-black">Da {fmt(selectedBindingDetail.promoThreshold)} / copia</span>
                      </div>
                    )
                  )}
                  <div className="flex justify-between items-center text-slate-700">
                    <span className="font-bold">Range consentito:</span>
                    <span className="font-bold">{selectedBindingDetail.minPages} - {selectedBindingDetail.maxPages} facciate</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Descrizione & Utilizzo</span>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    {selectedBindingDetail.description}
                  </p>
                </div>
              </div>

              <div className="p-4 bg-gray-50 border-t border-gray-100 shrink-0">
                <button 
                  onClick={() => {
                    handleSelectBindingFromCarousel(selectedBindingDetail.id);
                    setSelectedBindingDetail(null);
                  }}
                  className="w-full h-12 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/20 active:scale-[0.98] transition-transform cursor-pointer"
                >
                  Seleziona & Configura <ArrowRight size={16} />
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* SCHERMATA INIZIALE CON CAROSELLO RILEGATURE */}
      <AnimatePresence mode="wait" custom={direction} initial={false}>
        {!isStarted && (
          <motion.div
            key="screen-bindings-carousel"
            custom={direction}
            variants={slideVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="space-y-6"
          >
            {/* Header Brand Esclusivo */}
            <div className={`bg-white rounded-4xl p-7 sm:p-8 card-shadow flex flex-col items-center animate-slide border ${isOxford ? 'border-amber-200 shadow-xl shadow-amber-900/5' : 'border-gray-100'} text-center relative overflow-hidden`}>
              
              {isOxford && (
                <div className="w-full mb-3 flex items-center justify-center gap-1.5 bg-gradient-to-r from-amber-500 to-amber-600 text-white text-[10px] font-black uppercase tracking-widest py-1 px-4 rounded-full shadow-sm">
                  <Sparkles size={13} />
                  Convenzione Esclusiva Attiva • Oxford College Mita
                </div>
              )}

              {/* Logo Esclusivo Oxford se convenzione, altrimenti SUDPEN */}
              <div className="my-2 flex justify-center">
                <img 
                  src={isOxford ? OXFORD_LOGO_URL : LOGO_URL} 
                  className={isOxford ? "h-32 w-auto object-contain drop-shadow-md" : "h-28 w-auto mb-2"} 
                  alt={isOxford ? "Oxford College Mita" : "Sudpen"} 
                />
              </div>

              <div className="space-y-1.5 mt-2">
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-gray-900 uppercase">
                  {isOxford ? 'Oxford College Mita' : 'Stampe & Rilegature'}
                </h1>
                <p className="text-gray-500 text-xs sm:text-sm font-medium max-w-xs mx-auto">
                  {isOxford 
                    ? 'Preventivatore convenzionato per studenti e docenti Oxford College.'
                    : 'Calcola il preventivo in tempo reale con analisi PDF automatica e rilegature in omaggio.'}
                </p>
              </div>

              {/* Promo Banner Oxford (se attivo) */}
              {isOxford && (
                <div className="w-full mt-5 p-4 bg-gradient-to-br from-amber-50 to-orange-50/80 border border-amber-300/80 rounded-3xl text-left space-y-2">
                  <div className="flex items-center gap-2 text-amber-900">
                    <Tag size={16} className="text-amber-700" />
                    <span className="font-black text-xs uppercase tracking-wide">
                      Termini della Convenzione Oxford:
                    </span>
                  </div>
                  <ul className="text-xs space-y-1.5 text-amber-950 font-medium pl-1">
                    <li className="flex items-start gap-2">
                      <span className="text-amber-600 font-black">✓</span>
                      <span><strong>Sconto del 20%</strong> applicato su tutti i preventivi.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-emerald-600 font-black">✓</span>
                      <span><strong>Rilegatura GRATIS</strong> su ordini superiori a 60 € già scontati.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-emerald-600 font-black">✓</span>
                      <span><strong>Spedizione SDA GRATIS</strong> su ordini superiori a 60 € già scontati.</span>
                    </li>
                  </ul>
                </div>
              )}

              <div className="w-full mt-6 space-y-3">
                {/* Input file multiplo nascosto per Caricamento Rapido */}
                <input 
                  type="file"
                  id="batch-landing-upload-input"
                  multiple
                  accept="application/pdf"
                  className="hidden"
                  onChange={e => {
                    if (e.target.files && e.target.files.length > 0) {
                      handleBatchUpload(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />

                {/* TASTO GEMELLO: Carica i tuoi File con Carrello Diretto & Rilegatura Consigliata */}
                <button 
                  type="button"
                  onClick={() => {
                    document.getElementById('batch-landing-upload-input')?.click();
                  }}
                  className={`relative overflow-hidden w-full py-3.5 px-4 ${isOxford ? 'bg-amber-600 hover:bg-amber-500 shadow-amber-900/20' : 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-900/20'} text-white rounded-2xl font-black shadow-lg active:scale-[0.98] transition-all cursor-pointer flex flex-col items-center justify-center`}
                >
                  <motion.div
                    className="absolute inset-0 w-[200%] h-full bg-gradient-to-r from-transparent via-white/30 to-transparent -skew-x-12 pointer-events-none"
                    initial={{ x: '-100%' }}
                    animate={{ x: '100%' }}
                    transition={{ repeat: Infinity, duration: 1.8, ease: 'linear', repeatDelay: 1 }}
                  />
                  <span className="relative z-10 flex items-center gap-2 text-base leading-tight">
                    <FileUp size={20} className="animate-pulse" />
                    Carica i tuoi File <Sparkles size={16} />
                  </span>
                  <span className="relative z-10 text-[11px] font-medium tracking-normal text-white/90 mt-0.5">
                    ( preventivo automatico )
                  </span>
                </button>

                {/* TASTO GEMELLO: Inizia Configurazione */}
                <button 
                  type="button"
                  onClick={() => {
                    setTimeout(() => {
                      document.getElementById('bindings-reel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 100);
                  }}
                  className="w-full h-12 bg-white hover:bg-slate-50 text-slate-800 border-2 border-slate-200/90 rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-xs active:scale-[0.98] transition-all cursor-pointer"
                >
                  Inizia Configurazione a Mano <ArrowDown size={16} className="text-slate-500" />
                </button>
              </div>
            </div>

            {/* Carosello orizzontale Rilegature */}
            <div id="bindings-reel" className="space-y-3 relative group/carousel">
              <div className="flex items-center justify-between px-2">
                <span className="text-[11px] font-black uppercase tracking-widest text-slate-400">
                  Tipologie di Rilegatura Disponibili
                </span>
                <span className="text-[10px] font-bold text-slate-400">
                  Scorri 👉
                </span>
              </div>

              {/* Frecce Desktop */}
              <button
                type="button"
                onClick={() => carouselRef.current?.scrollBy({ left: -310, behavior: 'smooth' })}
                className="absolute left-2 top-[160px] z-30 bg-white/90 hover:bg-white text-brandBlue p-2 rounded-full border border-gray-200 shadow-md active:scale-90 transition-all md:flex hidden items-center justify-center cursor-pointer"
                aria-label="Precedente"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                onClick={() => carouselRef.current?.scrollBy({ left: 310, behavior: 'smooth' })}
                className="absolute right-2 top-[160px] z-30 bg-white/90 hover:bg-white text-brandBlue p-2 rounded-full border border-gray-200 shadow-md active:scale-90 transition-all md:flex hidden items-center justify-center cursor-pointer"
                aria-label="Successivo"
              >
                <ChevronRight size={18} />
              </button>

              <div 
                ref={carouselRef} 
                className="overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar -mx-4 px-4 py-2 flex flex-row gap-4"
              >
                {BINDING_TYPES.map(b => (
                  <motion.div 
                    key={b.id} 
                    className="w-[82vw] max-w-[290px] snap-center snap-always flex flex-col bg-white rounded-3xl overflow-hidden shadow-xl border border-gray-100 shrink-0"
                  >
                    <div className="w-full aspect-[4/3] relative bg-gray-900 overflow-hidden shrink-0">
                      <img 
                        src={b.imageUrl} 
                        alt={b.title} 
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                      <div className="absolute bottom-2 right-2 bg-black/70 backdrop-blur-md px-2.5 py-1 rounded-full border border-white/20 text-white text-[9px] font-black uppercase">
                        {isOxford ? 'Sconto 20% + Gratis >60€' : b.priceInfo}
                      </div>
                    </div>

                    <div className="p-4 flex flex-col justify-between flex-1 space-y-3 bg-white">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <h4 className="font-black text-slate-900 text-sm tracking-wide uppercase leading-tight">
                            {b.title}
                          </h4>
                          <span className="text-[9px] font-bold text-slate-400">
                            {b.minPages}-{b.maxPages} pag
                          </span>
                        </div>
                        <p className="text-emerald-700 font-extrabold text-[10px] uppercase">
                          {isOxford ? 'Inclusa gratis per ordini > 60 €' : b.subtitle}
                        </p>
                        <p className="text-gray-500 text-[11px] font-normal line-clamp-2 pt-1 leading-normal">
                          {b.description}
                        </p>
                      </div>

                      {/* Promo Rilegatura Gratuita per rilegature con soglia omaggio su singola copia */}
                      {b.promoThreshold > 0 && (
                        <div className="p-2.5 bg-gradient-to-r from-emerald-500/10 via-emerald-500/15 to-emerald-500/10 border border-emerald-200/90 rounded-2xl flex items-center gap-2.5 text-left">
                          <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                            <Gift size={15} className="animate-bounce" />
                          </div>
                          <div className="text-[10px] leading-tight">
                            <p className="font-black text-emerald-900 uppercase tracking-wide text-[10px]">Promo Rilegatura Gratuita</p>
                            <p className="text-emerald-700 font-medium text-[10px] mt-0.5 leading-snug">
                              {isOxford
                                ? 'Rilegatura gratis per ordini oltre € 60 già scontati!'
                                : `Rilegatura in omaggio da € ${b.promoThreshold} di stampa per singola copia!`}
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="space-y-2 pt-2 border-t border-gray-100">
                        <button
                          type="button"
                          onClick={() => setSelectedBindingDetail(b)}
                          className="w-full py-1.5 text-center text-slate-500 hover:text-slate-800 text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <BookOpen size={12} /> Dettagli Rilegatura
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectBindingFromCarousel(b.id)}
                          className={`w-full h-11 ${isOxford ? 'bg-amber-600 hover:bg-amber-500' : 'bg-emerald-600 hover:bg-emerald-500'} text-white font-black text-xs uppercase rounded-xl shadow-md active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer`}
                        >
                          Seleziona & Configura <ArrowRight size={14} />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>
          </motion.div>
        )}

        {/* STEP 1: CONFIGURAZIONE STAMPE & PAGINE */}
        {isStarted && currentStep === 1 && (
          <motion.div
            key="screen-step1-calc"
            custom={direction}
            variants={slideVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            ref={detailsRef}
            className="space-y-6"
          >
            {/* Tasto Torna alle rilegature */}
            <button
              onClick={() => {
                if (jobs.length > 0) {
                  setActiveEditingJobId(jobs[0].id);
                }
                setDirection('down');
                setIsStarted(false);
              }}
              className="w-full h-11 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-xs uppercase rounded-2xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] border border-slate-200 cursor-pointer shadow-sm"
            >
              <ArrowUp size={16} /> Torna a Tutte le Rilegature
            </button>

            {/* Banner Oxford Convenzione in cima allo Step 1 */}
            {isOxford && (
              <div className="bg-amber-50 border border-amber-300 rounded-3xl p-4 space-y-2 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase text-amber-900 tracking-wider flex items-center gap-1.5">
                    <Tag size={14} className="text-amber-600" />
                    Convenzione Oxford (-20%)
                  </span>
                  <span className="text-xs font-black text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded-lg">
                    {calculated.isOver60 ? 'Soglia 60€ Raggiunta!' : `Soglia 60€`}
                  </span>
                </div>

                {calculated.isOver60 ? (
                  <div className="bg-emerald-100/80 border border-emerald-300 rounded-2xl p-2.5 text-xs text-emerald-900 font-black flex items-center gap-2">
                    <Gift size={16} className="text-emerald-700 shrink-0" />
                    <span>Complimenti! Rilegatura e Spedizione SDA sono ora GRATIS per il tuo ordine!</span>
                  </div>
                ) : (
                  <div className="text-[11px] text-amber-900 font-medium">
                    Totale già scontato: <strong>{fmt(round5(calculated.grossTotal * 0.8))}</strong>. 
                    Mancano solo <strong className="text-emerald-700">{fmt(calculated.missingForOver60)}</strong> per azzerare Rilegatura e Spedizione SDA!
                  </div>
                )}
              </div>
            )}

            {jobs.length > 0 ? (
              <div className="space-y-6">
                {jobs.map((j, idx) => {
                  const currentBinding = BINDING_TYPES.find(b => b.id === j.bindingId) || BINDING_TYPES[0];
                  const detail = calculated.jobDetails.find(d => d.job.id === j.id);
                  const bwRateHint = detail?.isCartoncino
                    ? (detail.isA3 ? '€ 1,00 / facciata (A3 Cartoncino)' : '€ 0,50 / facciata (Cartoncino)')
                    : (detail?.isA3 ? '€ 0,25 / facciata (A3)' : '€ 0,10 (1-14 pag) • € 0,07 (da 15ª)');

                  return (
                    <div key={j.id} className="bg-white rounded-4xl p-5 sm:p-6 card-shadow space-y-5 border border-gray-100 relative">
                      {/* Header Fascicolo */}
                      <div className="flex justify-between items-start border-b border-gray-100 pb-3 gap-2">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 rounded-xl overflow-hidden border border-gray-200 shrink-0 bg-slate-900">
                            <img src={currentBinding.imageUrl} referrerPolicy="no-referrer" className="w-full h-full object-cover" alt="" />
                          </div>
                          <div>
                            <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest block">
                              Documento #{idx + 1}
                            </span>
                            <input 
                              type="text" 
                              value={j.name} 
                              onChange={e => setJobs(prev => prev.map(x => x.id === j.id ? { ...x, name: e.target.value } : x))}
                              placeholder="Nome documento o file"
                              className="font-black text-sm uppercase text-brandBlue focus:outline-none border-b border-transparent focus:border-brandBlue bg-transparent"
                            />
                            
                            {/* Rilegatura assegnata */}
                            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                              <span className="text-[10px] font-bold text-gray-500">Rilegatura:</span>
                              <select 
                                value={j.bindingId}
                                onChange={e => updateJobOptions(j.id, { bindingId: e.target.value })}
                                className="text-[10px] font-black uppercase text-gray-800 bg-gray-50 border border-gray-200 rounded-lg px-2 py-0.5 focus:outline-none"
                              >
                                {BINDING_TYPES.map(bt => (
                                  <option key={bt.id} value={bt.id}>
                                    {bt.title} ({bt.minPages}-{bt.maxPages} pag)
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveEditingJobId(j.id);
                                  setDirection('down');
                                  setIsStarted(false);
                                }}
                                className="text-[9px] font-black uppercase text-brandBlue hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-2 py-0.5 rounded-md border border-blue-200 transition-colors cursor-pointer"
                                title="Sfoglia tutte le rilegature nel carosello con foto e dettagli"
                              >
                                🖼️ Catalogo
                              </button>
                            </div>
                          </div>
                        </div>

                        <button 
                          onClick={() => setJobs(prev => prev.filter(x => x.id !== j.id))} 
                          className="text-gray-300 p-1.5 hover:text-red-500 transition-colors cursor-pointer"
                          aria-label="Rimuovi"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>

                      {/* Tasto Carica & Analizza PDF */}
                      <div>
                        <button 
                          onClick={() => {
                            const el = document.getElementById(`file-input-${j.id}`) as HTMLInputElement;
                            el?.click();
                          }} 
                          className="w-full h-12 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-2xl font-black text-xs uppercase flex items-center justify-center gap-2.5 active:scale-[0.98] transition-all border border-emerald-200 cursor-pointer shadow-sm" 
                        >
                          {analyzingId === j.id ? <Loader2 className="animate-spin" size={18} /> : <FileScan size={18} />}
                          {analyzingId === j.id ? 'Analisi PDF in corso...' : 'Carica & Analizza PDF'}
                        </button>
                        <input 
                          id={`file-input-${j.id}`} 
                          type="file" 
                          className="hidden" 
                          accept="application/pdf" 
                          onChange={e => {
                            if (e.target.files?.[0]) analyzePdf(j.id, e.target.files[0]);
                          }} 
                        />
                        {j.fileName && (
                          <div className="mt-1.5 text-center text-[10px] text-emerald-600 font-extrabold uppercase tracking-wide flex items-center justify-center gap-1.5">
                            <Check size={12} className="text-emerald-500" />
                            File analizzato: {j.fileName}
                          </div>
                        )}
                      </div>

                      {/* Opzioni Stampa Listino 2027 (Formato, Supporto, Qualità, 2 su 1, Tutto B&N) */}
                      {detail && (
                        <div className="bg-slate-50/90 border border-slate-200/80 rounded-2xl p-3.5 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-600">
                              Opzioni di Stampa (Listino 2027)
                            </span>
                            {detail.a3BindMultiplier === 2 && (
                              <span className="text-[9px] font-black uppercase bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-md">
                                Rilegatura A3 ×2
                              </span>
                            )}
                          </div>

                          {/* Formato A4 / A3 */}
                          <div className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-slate-500 block">Formato</span>
                            <div className="grid grid-cols-2 gap-1.5">
                              {(['A4', 'A3'] as PrintFormat[]).map(f => (
                                <button
                                  key={f}
                                  type="button"
                                  onClick={() => updateJobOptions(j.id, { format: f })}
                                  className={`py-2 px-3 rounded-xl text-xs font-black uppercase transition-all cursor-pointer ${
                                    detail.formatLabel === f
                                      ? 'bg-slate-900 text-white shadow-xs'
                                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  Formato {f}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Supporto Carta / Cartoncino */}
                          <div className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-slate-500 block">Supporto</span>
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() => updateJobOptions(j.id, { paperType: 'carta' })}
                                className={`py-2 px-2.5 rounded-xl text-[11px] font-black uppercase transition-all cursor-pointer ${
                                  !detail.isCartoncino
                                    ? 'bg-slate-900 text-white shadow-xs'
                                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {detail.isHighDef && !detail.isCartoncino ? 'Carta 100gr' : 'Carta 80gr'}
                              </button>
                              <button
                                type="button"
                                onClick={() => updateJobOptions(j.id, { paperType: 'cartoncino' })}
                                className={`py-2 px-2.5 rounded-xl text-[11px] font-black uppercase transition-all cursor-pointer ${
                                  detail.isCartoncino
                                    ? 'bg-slate-900 text-white shadow-xs'
                                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                Cartoncino 200/300g
                              </button>
                            </div>
                          </div>

                          {/* Qualità Stampa: Standard 600 dpi / Alta Definizione 1200 dpi */}
                          <div className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-slate-500 block">Qualità Stampa</span>
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                disabled={detail.forcedHdForCartoncino}
                                onClick={() => updateJobOptions(j.id, { quality: '600' })}
                                className={`py-2 px-2.5 rounded-xl text-[11px] font-black uppercase transition-all ${
                                  !detail.isHighDef
                                    ? 'bg-slate-900 text-white shadow-xs cursor-pointer'
                                    : detail.forcedHdForCartoncino
                                      ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 cursor-pointer'
                                }`}
                                title={detail.forcedHdForCartoncino ? 'Su cartoncino le stampe a colori sono disponibili solo in Alta Definizione 1200 dpi' : 'Standard 600 dpi'}
                              >
                                Standard 600 dpi
                              </button>
                              <button
                                type="button"
                                onClick={() => updateJobOptions(j.id, { quality: '1200' })}
                                className={`py-2 px-2.5 rounded-xl text-[11px] font-black uppercase transition-all cursor-pointer ${
                                  detail.isHighDef
                                    ? 'bg-amber-600 text-white shadow-xs'
                                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                Alta Def. 1200 dpi
                              </button>
                            </div>
                            {detail.forcedHdForCartoncino && (
                              <p className="text-[10px] text-amber-800 font-bold bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                                Su Cartoncino 200g/300g le pagine a colori vengono stampate in Alta Definizione 1200 dpi.
                              </p>
                            )}
                          </div>

                          {/* Toggle Tutto B&N e 2 Pagine su 1 */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                            <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-3 py-2">
                              <div>
                                <span className="text-[10px] font-black uppercase text-slate-800 block">Tutto B&N</span>
                                <span className="text-[9px] text-slate-400 font-medium">Forza 600 dpi B/N</span>
                              </div>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={detail.isJobBw}
                                onClick={() => updateJobOptions(j.id, { isBwOnly: !detail.isJobBw })}
                                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${detail.isJobBw ? 'bg-slate-900' : 'bg-slate-300'}`}
                                title="Stampa tutte le pagine in bianco e nero"
                              >
                                <span
                                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${detail.isJobBw ? 'translate-x-5' : 'translate-x-0'}`}
                                />
                              </button>
                            </div>

                            <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-3 py-2">
                              <div>
                                <span className="text-[10px] font-black uppercase text-slate-800 block">2 Pagine su 1</span>
                                <span className="text-[9px] text-slate-400 font-medium">
                                  {detail.twoUp ? `Facciate: ${detail.b} B&N + ${detail.c} Col.` : 'Dimezza facciate'}
                                </span>
                              </div>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={detail.twoUp}
                                onClick={() => updateJobOptions(j.id, { twoUp: !detail.twoUp })}
                                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${detail.twoUp ? 'bg-emerald-600' : 'bg-slate-300'}`}
                                title="Stampa 2 pagine su 1 facciata"
                              >
                                <span
                                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${detail.twoUp ? 'translate-x-5' : 'translate-x-0'}`}
                                />
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Inputs Pagine e Copie */}
                      <div className="space-y-3 pt-1">
                        <div className="flex items-center justify-between gap-4 bg-gray-50/70 p-3 rounded-2xl border border-gray-100 hover:bg-gray-50">
                          <div className="flex flex-col">
                            <span className="text-xs font-black text-gray-800 uppercase tracking-tight">Pagine B&N</span>
                            <span className="text-[10px] text-gray-400 font-bold leading-tight">{bwRateHint}</span>
                          </div>
                          <div className="w-32 shrink-0">
                            <NumIn 
                              v={j.bwPages} 
                              onChange={v => updateJobOptions(j.id, { bwPages: v as number })} 
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-4 bg-gray-50/70 p-3 rounded-2xl border border-gray-100 hover:bg-gray-50">
                          <div className="flex flex-col">
                            <span className="text-xs font-black text-gray-800 uppercase tracking-tight">Pagine a Colori</span>
                            <span className="text-[10px] text-gray-400 font-bold leading-tight">
                              {detail?.isJobBw
                                ? 'Conteggiate in B&N (Tutto B&N attivo)'
                                : `${fmt(detail?.colUnit ?? PRICING_CONFIG.std600.carta.a4ColorRate)} / facciata • ${detail?.qualityLabel || 'Standard 600 dpi'}`}
                            </span>
                          </div>
                          <div className="w-32 shrink-0">
                            <NumIn 
                              v={j.colorPages} 
                              onChange={v => updateJobOptions(j.id, { colorPages: v as number })} 
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-4 bg-gray-50/70 p-3 rounded-2xl border border-gray-100 hover:bg-gray-50">
                          <div className="flex flex-col">
                            <span className="text-xs font-black text-gray-800 uppercase tracking-tight">Numero Copie</span>
                            <span className="text-[10px] text-gray-400 font-bold leading-tight">Fascicoli da produrre</span>
                          </div>
                          <div className="w-32 shrink-0">
                            <NumIn 
                              v={j.cps} 
                              min={1} 
                              onChange={v => setJobs(prev => prev.map(x => x.id === j.id ? { ...x, cps: v as number } : x))} 
                            />
                          </div>
                        </div>
                      </div>

                      {/* Box promozionale OMAGGIO e Subtotale per fascicolo */}
                      {detail && (
                        <div className="space-y-2 pt-1">
                          {detail.isOmaggio && (
                            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 flex items-center justify-between text-emerald-800 text-xs font-black uppercase">
                              <span className="flex items-center gap-1.5">
                                <Gift size={16} className="text-emerald-600" />
                                {isOxford
                                  ? 'Rilegatura in Omaggio (Oxford > 60€)!'
                                  : `Rilegatura in Omaggio (Promo € ${detail.binding.promoThreshold}/copia)!`}
                              </span>
                              <span className="text-emerald-700 font-black">-{fmt(detail.discount)}</span>
                            </div>
                          )}

                          {!detail.isOmaggio && detail.missingForPromo > 0 && !isOxford && (
                            <div className="bg-emerald-50/50 border border-emerald-200/60 rounded-2xl p-2.5 flex items-center justify-between gap-2 text-emerald-800 text-[11px] font-medium">
                              <span className="flex items-center gap-1.5 shrink-0">
                                <Gift size={14} className="text-emerald-600 shrink-0" />
                                <span>Promo Rilegatura:</span>
                              </span>
                              <span className="text-right">
                                Aggiungi <strong>{fmt(detail.missingForPromo)}</strong> di stampa per copia per rilegatura GRATIS (soglia € {detail.binding.promoThreshold})!
                              </span>
                            </div>
                          )}

                          {/* Subtotale Fascicolo con dettaglio Servizio File (€ 0,30) */}
                          <div className="p-3.5 bg-yellow-50/90 rounded-2xl border border-yellow-200 space-y-1.5 text-xs">
                            <div className="flex justify-between items-center text-[11px] text-slate-600">
                              <span>Stampe ({detail.formatLabel} • {detail.paperLabel}):</span>
                              <span className="font-bold text-slate-800">{fmt(detail.jobPrintCost)}</span>
                            </div>
                            <div className="flex justify-between items-center text-[11px] text-slate-600">
                              <span>Rilegatura ({detail.binding.title}{detail.a3BindMultiplier === 2 ? ' A3 ×2' : ''}):</span>
                              <span className="font-bold text-slate-800">
                                {detail.isOmaggio ? 'OMAGGIO (€ 0,00)' : fmt(detail.totalBindCost)}
                              </span>
                            </div>
                            <div className="flex justify-between items-center text-[11px] text-slate-600">
                              <span>Servizio gestione file:</span>
                              <span className="font-bold text-slate-800">+{fmt(detail.fileServiceFee)}</span>
                            </div>
                            <div className="pt-1.5 border-t border-yellow-200 flex justify-between items-center">
                              <span className="font-bold text-slate-700 uppercase text-[10px]">
                                Subtotale {isOxford ? 'Fascicolo (scontato 20%)' : 'Fascicolo'}
                              </span>
                              <span className="text-brandBlue font-black text-base">{fmt(detail.jobFinalCost)}</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Pulsante aggiungi altro documento */}
                <button 
                  onClick={() => {
                    const newJob = createDefaultJob({
                      id: Date.now().toString(),
                      name: `Fascicolo #${jobs.length + 1}`,
                      bindingId: 'plastic'
                    });
                    setJobs([...jobs, newJob]);
                  }}
                  className="w-full py-4 border-2 border-dashed border-gray-200 hover:border-gray-300 text-gray-600 hover:text-gray-800 rounded-3xl font-black text-xs uppercase flex items-center justify-center gap-2 transition-all cursor-pointer bg-gray-50 active:scale-[0.98]"
                >
                  ➕ Aggiungi un altro file / documento
                </button>

                {/* Banner Totale Provvisorio */}
                <div className="bg-yellow-50/90 rounded-3xl p-5 border border-yellow-200 flex justify-between items-center mt-6">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-black uppercase text-amber-900/70 tracking-wider">Totale Preventivo</span>
                    {isOxford ? (
                      <span className="text-[11px] text-emerald-700 font-black">
                        Convenzione Oxford (-20% applicato)
                      </span>
                    ) : (
                      calculated.totalDiscounts > 0 && (
                        <span className="text-[11px] text-emerald-700 font-black">
                          Include {fmt(calculated.totalDiscounts)} di sconti!
                        </span>
                      )
                    )}
                  </div>
                  <span className="text-3xl font-black text-emerald-700">{fmt(calculated.netTotal)}</span>
                </div>

                {/* Pulsante Unico: Apri Carrello Riassuntivo e Concludi Ordine */}
                <button
                  type="button"
                  onClick={() => setIsCartOpen(true)}
                  className={`relative overflow-hidden w-full h-16 ${isOxford ? 'bg-amber-600 hover:bg-amber-500 shadow-amber-900/20' : 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-900/20'} text-white rounded-2xl font-bold text-lg flex items-center justify-center gap-3 btn-touch shadow-lg cursor-pointer mt-4`}
                >
                  <motion.div
                    className="absolute inset-0 w-[200%] h-full bg-gradient-to-r from-transparent via-white/30 to-transparent -skew-x-12 pointer-events-none"
                    initial={{ x: '-100%' }}
                    animate={{ x: '100%' }}
                    transition={{ repeat: Infinity, duration: 1.8, ease: 'linear', repeatDelay: 1 }}
                  />
                  <span className="relative z-10 flex items-center gap-3">
                    <ShoppingCart size={20} />
                    Vai al Carrello e Concludi ({jobs.length}) <ArrowRight size={20} />
                  </span>
                </button>
              </div>
            ) : (
              <div className="bg-gray-50 border border-gray-200 rounded-4xl p-8 text-center space-y-4">
                <p className="text-gray-500 text-sm">Nessun documento configurato.</p>
                <button 
                  onClick={() => setIsStarted(false)}
                  className="bg-brandBlue text-white font-bold text-xs uppercase px-5 py-3 rounded-xl cursor-pointer"
                >
                  Scegli Rilegatura
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Footer listino */}
      <div className="pt-6 pb-10 text-center space-y-1">
        <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.25em]">
          {isOxford 
            ? 'convenzione oxford college mita • stampe e rilegature' 
            : 'sudpen listino stampe e rilegature • ostuni'}
        </p>
        {isOxford && (
          <p className="text-amber-600/70 text-[9px] font-extrabold uppercase tracking-wider">
            Sconto 20% applicato automaticamente • Rilegatura & Spedizione SDA gratis &gt; 60€
          </p>
        )}
      </div>

      {/* Toast Conferma */}
      <AnimatePresence>
        {showSavedToast && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.9 }}
            className="fixed bottom-6 left-4 right-4 md:left-auto md:right-6 md:w-96 z-50 bg-slate-900 border border-emerald-500/30 text-white rounded-3xl p-4 shadow-2xl flex items-center gap-3 backdrop-blur-md"
          >
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
              <CheckCircle2 size={20} />
            </div>
            <div className="flex-1">
              <p className="font-extrabold text-xs text-emerald-400 uppercase tracking-wider">Preventivo Salvato!</p>
              <p className="text-white/70 text-[11px] font-medium">Documento scaricato con successo sul tuo dispositivo.</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <Analytics />
    </div>
  );
};

export default App;
