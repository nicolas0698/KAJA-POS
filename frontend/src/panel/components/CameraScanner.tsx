import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './ui';

/* Escáner por cámara. Usa BarcodeDetector cuando el navegador lo expone
   (Chromium/Android); si no, deja al usuario leer el código y usarlo en
   el campo de texto manual. */
export function CameraScanner({ onCodigo }: { onCodigo: (codigo: string) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  const cerrar = () => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setAbierto(false);
  };

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
  }, []);

  const abrir = async () => {
    setMensaje('');
    setAbierto(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite acceso a cámara.');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const Detector = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
      if (!Detector) {
        setMensaje('Cámara activa, pero este navegador no tiene BarcodeDetector. Usa el campo manual.');
        return;
      }
      const detector = new Detector({ formats: ['code_128', 'ean_13', 'ean_8', 'upc_a', 'qr_code'] });
      setMensaje('Apunta la cámara al código de barras...');
      timerRef.current = window.setInterval(async () => {
        if (!videoRef.current) return;
        try {
          const resultados = await detector.detect(videoRef.current);
          if (resultados[0]?.rawValue) {
            onCodigo(resultados[0].rawValue);
            cerrar();
          }
        } catch {
          /* frame descartado */
        }
      }, 400);
    } catch (error) {
      setMensaje(error instanceof Error ? error.message : 'No se pudo abrir la cámara.');
    }
  };

  return (
    <>
      <Button size="sm" variant="secondary" onClick={abrir} title="Escanear con la cámara">
        <i className="fa-solid fa-camera" aria-hidden="true" />
      </Button>
      {abierto ? createPortal(
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-label="Escanear código">
          <div className="w-full max-w-md rounded-kaja border border-slate-700 bg-slate-950 p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Escanear código de barras</h2>
              <button type="button" onClick={cerrar} className="text-slate-400 hover:text-white" aria-label="Cerrar cámara">
                <i className="fa-solid fa-xmark" />
              </button>
            </div>
            <video ref={videoRef} className="mt-3 aspect-video w-full rounded bg-black" muted playsInline />
            <p className="mt-2 text-xs text-slate-400">{mensaje}</p>
            <div className="mt-3 flex justify-end">
              <Button size="sm" variant="secondary" onClick={cerrar}>Cerrar</Button>
            </div>
          </div>
        </div>,
        document.body
      ) : null}
    </>
  );
}
