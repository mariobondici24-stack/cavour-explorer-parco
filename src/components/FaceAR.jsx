import React, { useEffect, useRef, useState } from 'react';

// --- COSTANTE PER IL PERCORSO DEL LOGO ---
// Assicurati che il file esista in public/assets/logos/logobianco.png
const LOGO_PATH = '/assets/logos/logobianco.png';
// -----------------------------------------

const FaceAR = ({ modelUrl }) => {
  const containerRef = useRef(null);     // Contenitore principale (per la UI dritta)
  const arContainerRef = useRef(null);   // Contenitore SOLO per MindAR (da specchiare)
  const logoImageRef = useRef(null);     // Riferimento per l'immagine del logo (screenshot)
  const [isReady, setIsReady] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const mindarRef = useRef(null); 

  // --- RILEVAMENTO DISPOSITIVO ---
  // Rileviamo se è un dispositivo mobile basandoci sullo User Agent
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  
  // --- CONFIGURAZIONE POSIZIONAMENTO ---
  // Qui regoliamo i valori separatamente per PC e Telefono
  const config = isMobile ? {
    // SETTAGGI PER SMARTPHONE
    scale: 0.10,
    y: -0.18, // Abbassato per il telefono
    x: 0,
    z: 0.05   // Spostato in avanti
  } : {
    // SETTAGGI PER PC / DESKTOP
    // Su PC la webcam ha spesso un FOV diverso. Alziamo la Y.
    scale: 0.10, 
    y: -0.25,
    x: 0,    
    z: -0.02      
  };
  // -------------------------------------

  // Pre-caricamento Logo per lo screenshot
  useEffect(() => {
    const img = new Image();
    img.src = LOGO_PATH;
    img.onload = () => {
      logoImageRef.current = img;
    };
    img.onerror = () => {
      console.warn("Logo non trovato al percorso:", LOGO_PATH);
    };
  }, []);

  useEffect(() => {
    // 1. Controllo librerie caricate da index.html
    const checkLibs = setInterval(() => {
      if (window.THREE && window.MINDAR && window.GLTFLoader) {
        clearInterval(checkLibs);
        setIsReady(true);
      }
    }, 100);
    return () => clearInterval(checkLibs);
  }, []);

  useEffect(() => {
    if (!isReady) return;

    const THREE = window.THREE;
    const MindARThree = window.MINDAR.FACE.MindARThree;
    const loader = new window.GLTFLoader(); 

    // 2. Setup MindAR nel container dedicato (arContainerRef)
    const mindarThree = new MindARThree({
      container: arContainerRef.current,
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
        glassesMesh.rotation.set(0, 0, 0);

        const noseAttachment = new THREE.Object3D();
        
        // Posizionamento dinamico
        noseAttachment.position.set(0, config.y, config.z); 
        
        noseAttachment.add(glassesMesh);
        anchor.group.add(noseAttachment);
        
        // Fix per la profondità (trasparenze lenti)
        glassesMesh.traverse((child) => {
          if (child.isMesh) {
            child.renderOrder = 1;
            child.material.depthTest = true;
            child.material.depthWrite = true;
          }
        });
      });
    }

    // 6. Avvio
    const start = async () => {
      await mindarThree.start();
      renderer.setAnimationLoop(() => {
        renderer.render(scene, camera);
      });
    };
    start();

    return () => {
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
        const captureCanvas = document.createElement('canvas');
        captureCanvas.width = video.videoWidth;
        captureCanvas.height = video.videoHeight;
        const ctx = captureCanvas.getContext('2d');

        // FASE 1: Disegno specchiato (Video + Occhiali AR)
        // Salviamo lo stato "pulito" del context
        ctx.save();
        // Spostiamo l'origine a destra e ribaltiamo l'asse X
        ctx.translate(captureCanvas.width, 0);
        ctx.scale(-1, 1); 

        // Disegniamo il video e il 3D (che verranno specchiati)
        ctx.drawImage(video, 0, 0, captureCanvas.width, captureCanvas.height);
        renderer.render(scene, camera);
        ctx.drawImage(renderer.domElement, 0, 0, captureCanvas.width, captureCanvas.height);
        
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

        const dataUrl = captureCanvas.toDataURL('image/png', 1.0);
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        const file = new File([blob], "selfie-occhiali-cavour.png", { type: "image/png" });

        // Condivisione nativa o Download
        if (navigator.share && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'VTO Occhiali Fondazione Cavour',
            text: 'Guarda i miei nuovi occhiali AR!'
          });
        } else {
          const link = document.createElement('a');
          link.download = `selfie-cavour-${Date.now()}.png`;
          link.href = dataUrl;
          link.click();
        }
      } catch (err) {
        console.error("Errore selfie:", err);
      } finally {
        setIsCapturing(false);
      }
    });
  };

  return (
    <div ref={containerRef} style={{ 
      width: '100%', height: '100%', position: 'fixed', top: 0, left: 0, overflow: 'hidden', zIndex: 1, backgroundColor: 'black'
    }}>
      
      {/* Container AR Specchiato visivamente via CSS */}
      <div 
        ref={arContainerRef} 
        style={{ width: '100%', height: '100%', transform: 'scaleX(-1)' }} 
      />

      {/* Logo Overlay (Inquadratura Live) - Fuori dal div specchiato, così si legge bene */}
      {isReady && (
        <img 
          src={LOGO_PATH} 
          alt="Logo Fondazione Cavour"
          style={{
            position: 'absolute',
            bottom: '30px',  // Modificato
            right: '10px',   // Modificato
            width: isMobile ? '90px' : '160px', // Modificato
            height: 'auto',
            zIndex: 1001,   
            pointerEvents: 'none' 
          }}
        />
      )}

      {!isReady && (
        <div style={{ color: 'white', position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', fontFamily: 'sans-serif' }}>Caricamento...</div>
      )}

      {/* Effetto Flash allo scatto */}
      <div style={{
          position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', backgroundColor: 'white', 
          opacity: isCapturing ? 0.8 : 0, 
          zIndex: 9999, 
          transition: 'opacity 0.1s ease-out',
          pointerEvents: 'none'
        }}></div>

      {/* Pulsante Scatto */}
      {isReady && (
        <button 
          onClick={takeScreenshot}
          disabled={isCapturing}
          style={{
            position: 'absolute', bottom: '40px', left: '50%', transform: 'translateX(-50%)',
            width: '80px', height: '80px', borderRadius: '50%',
            backgroundColor: 'rgba(0,0,0,0.6)', border: '2px solid rgba(255,255,255,0.4)', 
            zIndex: 1002, 
            cursor: 'pointer', outline: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 4px 10px rgba(0,0,0,0.5)', padding: 0, transition: 'transform 0.1s'
          }}
          onTouchStart={(e) => e.currentTarget.style.transform = 'translateX(-50%) scale(0.95)'}
          onTouchEnd={(e) => e.currentTarget.style.transform = 'translateX(-50%) scale(1)'}
          onMouseDown={(e) => e.currentTarget.style.transform = 'translateX(-50%) scale(0.95)'}
          onMouseUp={(e) => e.currentTarget.style.transform = 'translateX(-50%) scale(1)'}
        >
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
            <circle cx="12" cy="13" r="4"></circle>
          </svg>
        </button>
      )}
    </div>
  );
};

export default FaceAR;
