import React, { useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';

// --- COSTANTE PER IL PERCORSO DEL LOGO ---
// Assicurati che il file esista in public/assets/logos/logobianco.png
const LOGO_PATH = '/assets/logos/logobianco.png';
// -----------------------------------------

const FaceAR = ({ modelUrl, onClose }) => {
  const containerRef = useRef(null);     // Contenitore principale (per la UI dritta)
  const arContainerRef = useRef(null);   // Contenitore SOLO per MindAR (da specchiare)
  const logoImageRef = useRef(null);     // Riferimento per l'immagine del logo (screenshot)
  const [isReady, setIsReady] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [debugInfo, setDebugInfo] = useState('wait...');
  const mindarRef = useRef(null);

  // --- RILEVAMENTO DISPOSITIVO ---
  // Rileviamo se è un dispositivo mobile basandoci sullo User Agent
  const ua = navigator.userAgent;
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);

  // --- FEATURE DETECTION ---
  // Verifichiamo supporto getUserMedia, WebGL2 e rileviamo webview in-app
  // (Facebook/Instagram/TikTok bloccano getUserMedia).
  const checkCompatibility = () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return 'Il tuo browser non supporta l\'accesso alla fotocamera.';
    }
    try {
      const c = document.createElement('canvas');
      if (!c.getContext('webgl2') && !c.getContext('webgl')) {
        return 'Il tuo browser non supporta WebGL, necessario per la realtà aumentata.';
      }
    } catch (_) {
      return 'Il tuo browser non supporta WebGL.';
    }
    if (/FBAN|FBAV|Instagram|Line\/|TikTok|MicroMessenger/i.test(ua)) {
      return 'Questa funzione non è supportata nei browser integrati nelle app social. Apri il sito in Chrome o Safari.';
    }
    // iOS < 14.5 ha problemi noti con MindAR/WebGL2.
    const iosMatch = ua.match(/OS (\d+)_(\d+)/);
    if (iosMatch) {
      const major = parseInt(iosMatch[1], 10);
      const minor = parseInt(iosMatch[2], 10);
      if (major < 14 || (major === 14 && minor < 5)) {
        return 'Il tuo iPhone/iPad ha una versione di iOS troppo vecchia. Aggiorna iOS oppure usa un altro dispositivo.';
      }
    }
    return null;
  };
  const [incompatMsg] = useState(checkCompatibility);
  
  // --- CONFIGURAZIONE POSIZIONAMENTO ---
  // Qui regoliamo i valori separatamente per PC e Telefono
  const config = isMobile ? {
    // SETTAGGI PER SMARTPHONE
    scale: 1.30,
    y: -0.18, // Abbassato per il telefono
    x: 0,
    z: 0.05   // Spostato in avanti
  } : {
    // SETTAGGI PER PC / DESKTOP
    // Su PC la webcam ha spesso un FOV diverso. Alziamo la Y.
    scale: 1.30,
    y: -0.25,
    x: 0,
    z: -0.02
  };
  // -------------------------------------

  // Pre-caricamento Logo per lo screenshot + CSS spinner
  useEffect(() => {
    const img = new Image();
    img.src = LOGO_PATH;
    img.onload = () => { logoImageRef.current = img; };
    img.onerror = () => { console.warn("Logo non trovato al percorso:", LOGO_PATH); };

    // Inietta il keyframe per lo spinner di caricamento (una sola volta)
    if (!document.querySelector('style[data-facear-style]')) {
      const style = document.createElement('style');
      style.setAttribute('data-facear-style', '1');
      style.textContent = '@keyframes facear-spin { to { transform: rotate(360deg); } }';
      document.head.appendChild(style);
    }
  }, []);

  useEffect(() => {
    if (incompatMsg) return; // Dispositivo non compatibile: non caricare MindAR
    // Se le librerie sono già state caricate in precedenza, siamo pronti subito
    if (window.THREE && window.MINDAR && window.GLTFLoader) {
      setIsReady(true);
      return;
    }

    // Inietta uno script type="module" che importa THREE, GLTFLoader e MindAR
    // e segnala il completamento tramite evento custom
    if (!document.querySelector('script[data-mindar-loader]')) {
      const s = document.createElement('script');
      s.type = 'module';
      s.setAttribute('data-mindar-loader', '1');
      s.textContent = `
        import * as THREE from 'https://unpkg.com/three@0.147.0/build/three.module.js';
        import { GLTFLoader } from 'https://unpkg.com/three@0.147.0/examples/jsm/loaders/GLTFLoader.js';
        import { MindARThree } from 'https://cdn.jsdelivr.net/npm/mind-ar@1.2.2/dist/mindar-face-three.prod.js';
        window.THREE = THREE;
        window.GLTFLoader = GLTFLoader;
        window.MINDAR = { FACE: { MindARThree } };
        window.dispatchEvent(new Event('mindar-ready'));
      `;
      document.head.appendChild(s);
    }

    const onReady = () => setIsReady(true);
    window.addEventListener('mindar-ready', onReady);
    return () => window.removeEventListener('mindar-ready', onReady);
  }, []);

  useEffect(() => {
    if (!isReady) return;

    const THREE = window.THREE;
    const MindARThree = window.MINDAR.FACE.MindARThree;
    const loader = new window.GLTFLoader(); 

    // 2. Setup MindAR nel container dedicato (arContainerRef)
    // Imposta dimensioni esplicite PRIMA di MindARThree, altrimenti il renderer si inizializza a 0×0
    const initContainer = arContainerRef.current;
    initContainer.style.width  = window.innerWidth  + 'px';
    initContainer.style.height = window.innerHeight + 'px';

    const mindarThree = new MindARThree({
      container: initContainer,
    });
    
    mindarRef.current = mindarThree;
    const { renderer, scene, camera } = mindarThree;

    // Fondamentale per poter fare lo screenshot del canvas WebGL
    renderer.preserveDrawingBuffer = true;

    // 3. Luci
    const ambientLight = new THREE.AmbientLight(0xffffff, 1);
    scene.add(ambientLight);
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
    dirLight.position.set(0, 1, 1);
    scene.add(dirLight);

    const anchor = mindarThree.addAnchor(168); // Anchor 168 = ponte del naso
    const faceMesh = mindarThree.addFaceMesh();
    faceMesh.material = new THREE.MeshBasicMaterial({ colorWrite: false }); // Occlusore invisibile
    faceMesh.renderOrder = 0; 

    // 5. Caricamento Occhiali con Configurazione Dinamica
    if (modelUrl) {
      loader.load(modelUrl, (gltf) => {
        const glassesMesh = gltf.scene;
        
        // Usa i valori definiti in 'config' (Mobile vs PC)
        glassesMesh.scale.set(config.scale, config.scale, config.scale);
        glassesMesh.rotation.set(0.35, 0, 0); // ~20° tilt back per correggere aste verso le orecchie

        const noseAttachment = new THREE.Object3D();
        
        // Posizionamento dinamico
        noseAttachment.position.set(0, config.y, config.z); 
        
        noseAttachment.add(glassesMesh);
        anchor.group.add(noseAttachment);
        
        // Attiva trasparenza alpha dalla texture PNG su tutti i mesh
        glassesMesh.traverse((child) => {
          if (child.isMesh) {
            child.renderOrder = 1;
            child.material.transparent = true;
            child.material.alphaTest = 0.05;
            child.material.depthTest = true;
            child.material.depthWrite = false;
            child.material.needsUpdate = true;
          }
        });
      });
    }

    // 6. Avvio
    let cleanupResize = () => {};

    const start = async () => {
      // Patch getUserMedia: forza risoluzione 1280×720 (ideal) prima che MindAR chiami
      // la camera — su Android Chrome il default è spesso 640×480, troppo basso.
      const origGUM = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = function(constraints) {
        if (constraints && constraints.video) {
          const vc = constraints.video === true ? {} : { ...constraints.video };
          constraints.video = {
            ...vc,
            width:  { ideal: 1280, min: 640 },
            height: { ideal: 720,  min: 480 },
          };
        }
        return origGUM(constraints);
      };

      await mindarThree.start();

      // Ripristina getUserMedia originale
      navigator.mediaDevices.getUserMedia = origGUM;

      // Dimensioni target per il video (aggiornate da applyLayout)
      let videoTarget = { w: 0, h: 0, el: null };

      const applyLayout = () => {
        const container = arContainerRef.current;
        if (!container) return;
        const video = container.querySelector('video');
        if (!video || !video.videoWidth) {
          setDebugInfo(`no video`);
          return;
        }

        const vidW = video.videoWidth;
        const vidH = video.videoHeight;
        const W    = window.innerWidth;
        const H    = window.innerHeight;

        const coverScale = Math.max(W / vidW, H / vidH);

        // Container e renderer restano a risoluzione video nativa,
        // così le pose di MindAR mappano 1:1 al canvas.
        container.style.width  = vidW + 'px';
        container.style.height = vidH + 'px';
        renderer.setSize(vidW, vidH);

        videoTarget = { w: vidW, h: vidH, el: video };

        setDebugInfo(`vid:${vidW}x${vidH} win:${W}x${H} s:${coverScale.toFixed(3)}`);

        Object.assign(container.style, {
          position:        'fixed',
          top:             '50%',
          left:            '50%',
          transform:       `translate(-50%, -50%) scale(${coverScale}) scaleX(-1)`,
          transformOrigin: 'center center',
          zIndex:          '99999',
        });
      };

      applyLayout();
      [100, 300, 700].forEach(ms => setTimeout(applyLayout, ms));

      window.addEventListener('resize', applyLayout);
      cleanupResize = () => window.removeEventListener('resize', applyLayout);

      // MindAR aggiorna le pose degli anchor tramite un callback interno
      // (controller.onUpdate), ma il rendering tocca a noi. Nel loop
      // forziamo anche lo style del video e lo z-index del canvas.
      renderer.setAnimationLoop(() => {
        const { w, h, el } = videoTarget;
        if (el && w > 0) {
          el.setAttribute('style',
            `position:absolute!important;left:0!important;top:0!important;` +
            `width:${w}px!important;height:${h}px!important;` +
            `max-width:none!important;max-height:none!important;` +
            `object-fit:fill!important;transform:none!important;z-index:0!important;`
          );
        }
        renderer.domElement.setAttribute('style',
          `position:absolute!important;left:0!important;top:0!important;` +
          `width:${w}px!important;height:${h}px!important;z-index:1!important;`
        );
        renderer.render(scene, camera);
      });
    };
    start();

    return () => {
      cleanupResize();
      renderer.setAnimationLoop(null);
      if (mindarThree) {
        mindarThree.stop();
        mindarThree.renderer.dispose();
      }
    };
  }, [isReady, modelUrl, config.scale, config.y, config.z]); 

  // --- FUNZIONE SELFIE ---
  const takeScreenshot = async () => {
    if (!mindarRef.current || isCapturing) return;
    setIsCapturing(true);

    const { renderer, scene, camera } = mindarRef.current;
    const video = arContainerRef.current.querySelector('video');

    if (!video) {
        setIsCapturing(false);
        return;
    }

    requestAnimationFrame(async () => {
      try {
        const vidW = video.videoWidth;
        const vidH = video.videoHeight;

        // Render alla risoluzione nativa del video: non tocchiamo il renderer
        // perché la proiezione MindAR è calibrata su vidW×vidH e su Android
        // un resize del renderer sposta gli occhiali fuori posizione.
        // L'upscaling 2× avviene solo sul canvas di output (foto più grande),
        // la qualità base viene dal getUserMedia constraint 1280×720.
        renderer.render(scene, camera);

        const capScale = 2;
        const capW = vidW * capScale;
        const capH = vidH * capScale;

        const captureCanvas = document.createElement('canvas');
        captureCanvas.width = capW;
        captureCanvas.height = capH;
        const ctx = captureCanvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        // FASE 1: Disegno specchiato — video e occhiali scalati 2× insieme:
        // la posizione relativa occhiali/volto rimane identica al live view.
        ctx.save();
        ctx.translate(captureCanvas.width, 0);
        ctx.scale(-1, 1);

        ctx.drawImage(video, 0, 0, capW, capH);
        ctx.drawImage(renderer.domElement, 0, 0, capW, capH);

        // Ripristiniamo lo stato normale (non specchiato) per il logo
        ctx.restore();

        // FASE 2: Disegno Logo (NON specchiato, altrimenti le scritte sono al contrario)
        if (logoImageRef.current) {
            const logoTargetWidth = captureCanvas.width * 0.2; // Larghezza logo = 20% della foto
            const scaleFactor = logoTargetWidth / logoImageRef.current.width;
            const logoTargetHeight = logoImageRef.current.height * scaleFactor;
            
            const margin = captureCanvas.width * 0.05; // Margine 5%
            const x = captureCanvas.width - logoTargetWidth - margin;
            const y = captureCanvas.height - logoTargetHeight - margin;
            
            ctx.drawImage(logoImageRef.current, x, y, logoTargetWidth, logoTargetHeight);
        }

        const dataUrl = captureCanvas.toDataURL('image/jpeg', 0.92);
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        const file = new File([blob], "selfie-occhiali-cavour.jpg", { type: "image/jpeg" });

        // Condivisione nativa o Download
        if (navigator.share && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'VTO Occhiali Fondazione Cavour',
            text: 'Guarda i miei occhiali alla Camillo Cavour!'
          });
        } else {
          const link = document.createElement('a');
          link.download = `selfie-cavour-${Date.now()}.jpg`;
          link.href = dataUrl;
          link.click();
        }
      } catch (err) {
        console.error("Errore selfie:", err);
      } finally {
        // Dopo share/download il browser può aver messo in pausa
        // il <video>: lo facciamo ripartire per evitare il freeze.
        try { await video.play(); } catch (_) {}
        setIsCapturing(false);
      }
    });
  };

  // arContainerRef in portal separato: React re-render dell'UI non tocca il DOM di MindAR
  // → il ResizeObserver di MindAR non scatta quando appaiono logo/pulsanti
  const arPortal = ReactDOM.createPortal(
    <div ref={arContainerRef} data-facear-container="" />,
    document.body
  );

  const uiOverlay = (
    <div ref={containerRef} style={{
      width: '100vw', height: '100dvh', position: 'fixed', top: 0, left: 0,
      overflow: 'hidden', zIndex: 100000, pointerEvents: 'none'
    }}>
      {!isReady && (
        <div style={{
          position: 'absolute', inset: 0,
          background: 'rgba(0,0,0,0.88)',
          display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
          pointerEvents: 'none'
        }}>
          <div style={{
            width: '52px', height: '52px', borderRadius: '50%',
            border: '4px solid rgba(255,255,255,0.25)',
            borderTopColor: '#fff',
            animation: 'facear-spin 0.8s linear infinite',
            marginBottom: '20px'
          }} />
          <p style={{
            margin: 0, color: '#fff', fontFamily: 'sans-serif',
            fontSize: '16px', fontWeight: 500, textAlign: 'center'
          }}>Preparazione fotocamera AR…</p>
          <p style={{
            margin: '8px 0 0', color: 'rgba(255,255,255,0.6)',
            fontFamily: 'sans-serif', fontSize: '13px', textAlign: 'center'
          }}>Attendi qualche secondo</p>
        </div>
      )}

      {/* Effetto Flash allo scatto */}
      <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', backgroundColor: 'white', opacity: isCapturing ? 0.8 : 0, zIndex: 9999, transition: 'opacity 0.1s ease-out', pointerEvents: 'none' }} />

      {/* Logo Overlay: nascosto durante l'inquadratura, viene stampato
          comunque sullo screenshot in takeScreenshot() */}

      {/* Pulsante Chiudi */}
      {onClose && (
        <button
          onClick={onClose}
          style={{ position: 'absolute', top: '16px', left: '16px', width: '44px', height: '44px', borderRadius: '50%', backgroundColor: 'rgba(0,0,0,0.6)', border: '2px solid rgba(255,255,255,0.4)', zIndex: 1002, cursor: 'pointer', outline: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, pointerEvents: 'auto' }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      )}

      {/* Pulsante Scatto */}
      {isReady && (
        <button
          onClick={takeScreenshot}
          disabled={isCapturing}
          style={{ position: 'absolute', bottom: '100px', left: '50%', transform: 'translateX(-50%)', width: '80px', height: '80px', borderRadius: '50%', backgroundColor: 'rgba(0,0,0,0.6)', border: '2px solid rgba(255,255,255,0.4)', zIndex: 1002, cursor: 'pointer', outline: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 10px rgba(0,0,0,0.5)', padding: 0, transition: 'transform 0.1s', pointerEvents: 'auto' }}
          onTouchStart={(e) => e.currentTarget.style.transform = 'translateX(-50%) scale(0.95)'}
          onTouchEnd={(e) => e.currentTarget.style.transform = 'translateX(-50%) scale(1)'}
          onMouseDown={(e) => e.currentTarget.style.transform = 'translateX(-50%) scale(0.95)'}
          onMouseUp={(e) => e.currentTarget.style.transform = 'translateX(-50%) scale(1)'}
        >
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
            <circle cx="12" cy="13" r="4" />
          </svg>
        </button>
      )}
    </div>
  );

  // Se il dispositivo non è compatibile mostriamo un messaggio di fallback
  // al posto dell'AR (non montiamo MindAR, niente richiesta fotocamera).
  if (incompatMsg) {
    const fallback = (
      <div style={{
        position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
        background: 'rgba(0,0,0,0.92)', color: 'white', zIndex: 100000,
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center', padding: '24px', textAlign: 'center',
        fontFamily: 'sans-serif'
      }}>
        <img src={LOGO_PATH} alt="Logo" style={{ width: '120px', marginBottom: '24px' }} />
        <h2 style={{ margin: '0 0 12px', fontSize: '20px' }}>Dispositivo non compatibile</h2>
        <p style={{ margin: '0 0 24px', maxWidth: '420px', lineHeight: 1.5, fontSize: '15px' }}>
          {incompatMsg}
        </p>
        {onClose && (
          <button
            onClick={onClose}
            style={{
              padding: '12px 24px', borderRadius: '8px', border: 'none',
              background: 'white', color: 'black', fontSize: '15px',
              fontWeight: 600, cursor: 'pointer'
            }}
          >
            Chiudi
          </button>
        )}
      </div>
    );
    return ReactDOM.createPortal(fallback, document.body);
  }

  return (
    <>
      {arPortal}
      {ReactDOM.createPortal(uiOverlay, document.body)}
    </>
  );
};

export default FaceAR;
