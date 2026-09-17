import React, { useState } from 'react';
import { doc, getDoc, setDoc, Timestamp } from 'firebase/firestore';
import { db } from '../FirebaseConfig';
import TicketScanner from './TicketScanner';

// ✅ Vincoli ticket
const TICKET_LENGTH = 22;

// ✅ Normalizzazione: salva/valida SOLO cifre
const normalizeTicketCode = (raw) => String(raw || '').trim().replace(/\D/g, '');

const TicketLoginFirebase = ({ onLoginSuccess }) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [isChecking, setChecking] = useState(false);
  const [isScanning, setScanning] = useState(false);

  const saveToken = (data) => {
    localStorage.setItem('ticketToken', JSON.stringify(data));
  };

  /**
   * Regole:
   * - accetta SOLO codici che matchano prefisso + lunghezza
   * - se il documento ESISTE => biglietto già usato => negato
   * - se NON esiste => crea e marca used => concesso
   */
  const validateTicketCode = async (inputCodeRaw) => {
    try {
      const inputCode = normalizeTicketCode(inputCodeRaw);

      // ✅ validazione formato
      if (inputCode.length !== TICKET_LENGTH) {
        return {
          valid: false,
          message: `Codice non valido. Deve essere di ${TICKET_LENGTH} cifre.`
        };
      }

      const ticketRef = doc(db, 'biglietti', inputCode);
      const ticketSnap = await getDoc(ticketRef);

      // ✅ se esiste -> già usato
      if (ticketSnap.exists()) {
        return { valid: false, message: 'Biglietto già usato. Accesso negato.' };
      }

      // ✅ al primo uso: crea e marca used
      // Scadenza: mezzanotte del giorno corrente (fine giornata del biglietto)
      const now = new Date();
      const expDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);

      await setDoc(ticketRef, {
        code: inputCode,
        status: 'used',
        usedAt: Timestamp.now(),
        expiration: Timestamp.fromDate(expDate)
      });

      saveToken({ code: inputCode, expiresAt: expDate.toISOString() });

      return { valid: true };
    } catch (err) {
      console.error('Errore validazione ticket:', err);
      return { valid: false, message: 'Errore di sistema, riprova più tardi.' };
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const normalized = normalizeTicketCode(code);
    if (!normalized) {
      setError('Inserisci un codice.');
      return;
    }

    setChecking(true);
    const { valid, message } = await validateTicketCode(normalized);
    setChecking(false);

    if (valid) {
      onLoginSuccess?.();
    } else {
      setError(message);
    }
  };

  const handleScanSuccess = async (scannedCodeRaw) => {
    setError('');
    setScanning(false);

    const normalized = normalizeTicketCode(scannedCodeRaw);
    // Mostro comunque il codice normalizzato nell’input (utile per debug/trasparenza)
    setCode(normalized);

    const { valid, message } = await validateTicketCode(normalized);

    if (valid) {
      onLoginSuccess?.();
    } else {
      setError(message);
    }
  };

  const handleScanError = () => {
    setError('Errore scanner. Riprova.');
    setScanning(false);
  };

  const handleCancelScan = () => {
    setScanning(false);
  };

  return (
    <div className="container vh-100 d-flex align-items-center justify-content-center">
      <div className="card shadow-sm" style={{ maxWidth: '420px', width: '100%' }}>
        <div className="card-body">
          {/* Logo Fondazione Cavour */}
          <div className="text-center mb-2">
            <img
              src="https://francescor65.sg-host.com/wp-content/reactpress/apps/my-app/build/logo512.png"
              alt="Fondazione Cavour"
              className="img-fluid"
              style={{ maxWidth: '100px', margin: '0 auto' }}
            />
          </div>
          {/* Nome app bicolore — stesso stile dell'header */}
          <div className="text-center mb-4">
            <span className="app-title" style={{ fontSize: '1.4em' }}>
              Cavour<span className="app-title-explorer">explorer</span>
            </span>
          </div>

          {!isScanning ? (
            <>
              <h5 className="card-title text-center mb-3">Inserisci o scansiona il codice</h5>

              <form onSubmit={handleSubmit} noValidate>
                <div className="mb-2">
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Codice biglietto (22 cifre)"
                    autoFocus
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    disabled={isChecking}
                    inputMode="numeric"
                    autoComplete="off"
                    required
                  />
                </div>

                <button type="submit" className="btn btn-primary w-100 mt-2" disabled={isChecking}>
                  {isChecking ? 'Verifico…' : 'Accedi'}
                </button>
              </form>

              <button
                className="btn btn-outline-secondary w-100 mt-3"
                disabled={isChecking}
                onClick={() => {
                  setError('');
                  setScanning(true);
                }}
              >
                <i className="bi bi-qr-code-scan me-2" />
                Scansiona QR/Barcode
              </button>

              {error && (
                <div className="alert alert-danger mt-3" role="alert">
                  {error}
                </div>
              )}
            </>
          ) : (
            <TicketScanner
              onScanSuccess={handleScanSuccess}
              onError={handleScanError}
              onCancel={handleCancelScan}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default TicketLoginFirebase;
