'use client';

import { Minus, Plus, ScanSearch } from 'lucide-react';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

const ASSETS = '/pdfjs';
const ZOOMS = [0.75, 1, 1.25, 1.5, 2];

type LoadState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; pdf: PDFDocumentProxy; ratio: number };

/** Charge pdf.js à la demande : la bibliothèque n'alourdit que la page du sujet. */
async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = `${ASSETS}/pdf.worker.min.mjs`;
  return pdfjs;
}

/**
 * Visionneuse PDF : les pages sont dessinées à mesure qu'elles approchent de
 * l'écran, et le fichier est lu par morceaux (requêtes HTTP Range) : sur une
 * connexion lente, la première page s'affiche sans attendre tout le fichier.
 * Une couche de texte invisible permet de sélectionner, copier, chercher dans
 * la page (Ctrl+F) et de faire lire le texte par un lecteur d'écran.
 */
export function PdfViewer({ url, title, fallback }: { url: string; title: string; fallback: React.ReactNode }) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => Promise<void>) | undefined;
    loadPdfJs()
      .then(async (pdfjs) => {
        const task = pdfjs.getDocument({
          url,
          withCredentials: true,
          rangeChunkSize: 128 * 1024,
          disableAutoFetch: true,
          disableStream: true,
          cMapUrl: `${ASSETS}/cmaps/`,
          cMapPacked: true,
          standardFontDataUrl: `${ASSETS}/standard_fonts/`,
          wasmUrl: `${ASSETS}/wasm/`,
          iccUrl: `${ASSETS}/iccs/`,
        });
        destroy = () => task.destroy();
        const pdf = await task.promise;
        const first = await pdf.getPage(1);
        const viewport = first.getViewport({ scale: 1 });
        if (!cancelled) setState({ kind: 'ready', pdf, ratio: viewport.height / viewport.width });
      })
      .catch(() => {
        if (!cancelled) setState({ kind: 'error' });
      });
    return () => {
      cancelled = true;
      void destroy?.();
    };
  }, [url]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const pageWidth = Math.round(width * zoom);
  const zoomIndex = ZOOMS.indexOf(zoom);

  return (
    <section aria-label={`Visionneuse : ${title}`} className="rounded-fiche border border-trait bg-brume">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-trait bg-papier px-3 py-2">
        <p className="text-petit text-texte-doux" aria-live="polite">
          {state.kind === 'ready'
            ? `${state.pdf.numPages} page${state.pdf.numPages > 1 ? 's' : ''}`
            : state.kind === 'loading'
              ? 'Ouverture du document…'
              : 'Aperçu indisponible'}
        </p>
        <div className="flex items-center gap-1">
          <Button
            variant="discret"
            size="compact"
            aria-label="Réduire"
            disabled={state.kind !== 'ready' || zoomIndex <= 0}
            onClick={() => setZoom(ZOOMS[zoomIndex - 1])}
          >
            <Minus aria-hidden />
          </Button>
          <Button
            variant="discret"
            size="compact"
            disabled={state.kind !== 'ready' || zoom === 1}
            onClick={() => setZoom(1)}
          >
            <ScanSearch aria-hidden />
            Pleine largeur
          </Button>
          <Button
            variant="discret"
            size="compact"
            aria-label="Agrandir"
            disabled={state.kind !== 'ready' || zoomIndex >= ZOOMS.length - 1}
            onClick={() => setZoom(ZOOMS[zoomIndex + 1])}
          >
            <Plus aria-hidden />
          </Button>
        </div>
      </div>
      <div ref={frameRef} className="max-h-[85dvh] overflow-auto p-2 sm:p-4">
        {state.kind === 'error' && <div className="p-4">{fallback}</div>}
        {state.kind === 'loading' && <div aria-hidden className="aspect-[1/1.41] w-full animate-pulse bg-trait/50" />}
        {state.kind === 'ready' && pageWidth > 0 && (
          <div className="mx-auto flex flex-col gap-3" style={{ width: pageWidth }}>
            {Array.from({ length: state.pdf.numPages }, (_, i) => (
              <PdfPage
                key={i + 1}
                pdf={state.pdf}
                number={i + 1}
                total={state.pdf.numPages}
                width={pageWidth}
                defaultRatio={state.ratio}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function PdfPage({
  pdf,
  number,
  total,
  width,
  defaultRatio,
}: {
  pdf: PDFDocumentProxy;
  number: number;
  total: number;
  width: number;
  defaultRatio: number;
}) {
  const boxRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(number === 1);
  const [ratio, setRatio] = useState(defaultRatio);
  const [failed, setFailed] = useState(false);

  // Dessiner la page seulement quand elle approche de la zone visible.
  useEffect(() => {
    const box = boxRef.current;
    if (!box || visible) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let renderTask: RenderTask | undefined;
    let textLayer: { cancel(): void } | undefined;
    let page: PDFPageProxy | undefined;
    (async () => {
      const pdfjs = await import('pdfjs-dist');
      page = await pdf.getPage(number);
      const base = page.getViewport({ scale: 1 });
      const scale = width / base.width;
      const viewport = page.getViewport({ scale });
      if (cancelled) return;
      setRatio(base.height / base.width);
      const canvas = canvasRef.current;
      const text = textRef.current;
      if (!canvas || !text) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      renderTask = page.render({ canvas, viewport, transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0] });
      await renderTask.promise;
      if (cancelled) return;
      text.replaceChildren();
      text.style.setProperty('--scale-factor', String(scale));
      text.style.setProperty('--total-scale-factor', String(scale));
      const layer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport });
      textLayer = layer;
      await layer.render();
    })().catch((error: unknown) => {
      if (!cancelled && (error as { name?: string })?.name !== 'RenderingCancelledException') setFailed(true);
    });
    return () => {
      cancelled = true;
      renderTask?.cancel();
      textLayer?.cancel();
    };
  }, [visible, pdf, number, width]);

  return (
    <figure
      ref={boxRef}
      aria-label={`Page ${number} sur ${total}`}
      className="relative bg-papier shadow-fiche"
      style={{ width, height: Math.round(width * ratio) }}
    >
      {failed ? (
        <p className="p-4 text-petit text-erreur">Cette page n’a pas pu être affichée.</p>
      ) : (
        <>
          <canvas ref={canvasRef} aria-hidden className="block h-full w-full" />
          <div ref={textRef} className="textLayer" />
        </>
      )}
    </figure>
  );
}
