import React, { useState, useRef, useEffect } from 'react';
import { FaCamera } from 'react-icons/fa';
import { getPlantScanCount, incrementPlantScanCount, PLANT_SCAN_LIMIT } from '../FirebaseConfig';

/**
 * PlantScanner
 * Componente per scattare o fare l’upload di una foto di una pianta
 * e inviare l’immagine a Plant.id (API v2) per l’identificazione.
 * Props:
 *   - apiKey: string (chiave API di Plant.id)
 *   - scanLabel: string (testo da mostrare sul pulsante)
 *   - loadingLabel: string (testo da mostrare durante il caricamento)
 *   - onResult: function(suggestion) => void  callback invocato con il risultato
 *   - onError?: function(error) => void  callback invocato in caso di errore
 *   - maxScans?: number (limite riconoscimenti per biglietto, default PLANT_SCAN_LIMIT)
 */

// Legge il codice biglietto salvato al login (localStorage).
const getTicketCode = () => {
  try {
    const token = JSON.parse(localStorage.getItem('ticketToken'));
    return token?.code || null;
  } catch {
    return null;
  }
};

export default function PlantScanner({ apiKey, scanLabel, lang, loadingLabel, onResult, onError, maxScans = PLANT_SCAN_LIMIT }) {
  const [loading, setLoading] = useState(false);
  const [remaining, setRemaining] = useState(null); // null = ancora in caricamento
  const fileInputRef = useRef(null);

  // Messaggi utente bilingue
  const msg = lang === 'en'
    ? {
        limit: `You have reached the limit of ${maxScans} plant identifications for this ticket.`,
        apiError: 'Recognition failed. Please try again.',
        noResult: 'No plant recognized. Try another photo.',
        remaining: (n) => `Identifications left: ${n} of ${maxScans}`,
      }
    : {
        limit: `Hai raggiunto il limite di ${maxScans} riconoscimenti per questo biglietto.`,
        apiError: 'Riconoscimento non riuscito. Riprova.',
        noResult: 'Nessuna pianta riconosciuta. Prova con un\'altra foto.',
        remaining: (n) => `Riconoscimenti rimasti: ${n} di ${maxScans}`,
      };

  // All'apertura del popup legge quanti riconoscimenti restano per questo biglietto.
  useEffect(() => {
    let active = true;
    (async () => {
      const count = await getPlantScanCount(getTicketCode());
      if (active) setRemaining(Math.max(0, maxScans - count));
    })();
    return () => { active = false; };
  }, [maxScans]);

  const limitReached = remaining === 0;

  // Apri picker/camera
  const openCamera = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = null;
      fileInputRef.current.click();
    }
  };

  // Gestisce file change
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64data = reader.result.split(',')[1];
      identifyPlant(base64data);
    };
    reader.readAsDataURL(file);
  };

  // Chiamata all’API Plant.id
  const identifyPlant = async (base64Image) => {
    setLoading(true);
    try {
      // Limite riconoscimenti per biglietto: controlla PRIMA di chiamare l'API
      // (così un tentativo bloccato non consuma un credito Plant.id).
      const code = getTicketCode();
      const count = await getPlantScanCount(code);
      if (count >= maxScans) {
        throw new Error(msg.limit);
      }

      const response = await fetch('https://api.plant.id/v2/identify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Api-Key': apiKey,
        },
        body: JSON.stringify({
          images: [base64Image],
          modifiers: ['crops_fast', 'similar_images'],
          plant_language: lang,
          plant_details: ['common_names', 'wiki_description', 'url'],
        }),
      });
      if (!response.ok) {
        throw new Error(msg.apiError);
      }
      // La chiamata è andata a buon fine → credito consumato → conta lo scatto.
      await incrementPlantScanCount(code);
      setRemaining((r) => (r === null ? r : Math.max(0, r - 1)));
      const data = await response.json();
      const suggestion = Array.isArray(data.suggestions) ? data.suggestions[0] : null;
      if (!suggestion) throw new Error(msg.noResult);
      onResult && onResult(suggestion);
    } catch (err) {
      onError && onError(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="plant-scanner">
      <input
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        ref={fileInputRef}
        onChange={handleFileChange}
      />

      {/* Riconoscimenti rimasti per il biglietto (aggiornati ad ogni apertura) */}
      {remaining !== null && (
        <p className="plant-scanner-remaining" style={{
          margin: '0 0 10px',
          fontSize: '0.9em',
          fontWeight: 600,
          color: limitReached ? '#c0392b' : '#555',
          textAlign: 'center',
        }}>
          {limitReached ? msg.limit : msg.remaining(remaining)}
        </p>
      )}

      <button
        className="btn-scan"
        onClick={openCamera}
        disabled={loading || limitReached}
      >
        <FaCamera size={20} style={{ marginRight: 8 }} />
        {(loading ? loadingLabel : scanLabel)}
      </button>
    </div>
  );
}