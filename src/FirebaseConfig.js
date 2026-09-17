// src/FirebaseConfig.js
import { initializeApp } from 'firebase/app';
import {
  getFirestore,
  enableIndexedDbPersistence,
  collection,
  addDoc,
  getDocs,
  query,
  where,
  doc,
  getDoc,
  setDoc,
  increment
} from 'firebase/firestore';
import axios from 'axios';

// Configurazione Firebase per la tua app web
type FirebaseConfigType = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
};

const firebaseConfig: FirebaseConfigType = {
  apiKey: 'AIzaSyCyYfHgJ5V1j1-EkEaU7tVPiCyPh_xfw',
  authDomain: 'cloudb-37bb2.firebaseapp.com',
  projectId: 'cloudb-37bb2',
  storageBucket: 'cloudb-37bb2.appspot.com',
  messagingSenderId: '291613674572',
  appId: '1:291613674572:web:32faeb2ccb0928ac44b8e9'
};

// Inizializza Firebase
const app = initializeApp(firebaseConfig);
// Inizializza Firestore
const db = getFirestore(app);

// Abilita la persistence offline su IndexedDB
enableIndexedDbPersistence(db)
  .catch((err) => {
    if (err.code === 'failed-precondition') {
      console.warn(
        'La persistence offline non può essere abilitata: più tab aperte.'
      );
    } else if (err.code === 'unimplemented') {
      console.warn(
        'Il browser non supporta le caratteristiche necessarie per la persistence offline.'
      );
    }
  });

// Funzione per popolare la raccolta 'cronologia_cavour' con i dati della pagina 'cronologia'
const populateFirestoreWithCronologia = async () => {
  try {
    // Recupera il contenuto della pagina cronologia da WordPress
    const response = await axios.get(
      'https://francescor65.sg-host.com/wp-json/wp/v2/pages?slug=cronologia'
    );

    if (response.data.length > 0) {
      const cronologiaContent = response.data[0].content.rendered;

      // Parso il contenuto HTML e lo strutturo in Firestore
      const parser = new DOMParser();
      const doc = parser.parseFromString(cronologiaContent, 'text/html');
      const events = Array.from(doc.querySelectorAll('li')).map((li) => {
        const text = li.innerText;
        const year = li.getAttribute('data-anno');
        return { event: text, year: year };
      });

      // Aggiungo ogni evento come un documento separato nella raccolta 'cronologia_cavour'
      for (const { event, year } of events) {
        const q = query(
          collection(db, 'cronologia_cavour'),
          where('event', '==', event)
        );
        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty) {
          await addDoc(collection(db, 'cronologia_cavour'), { event, year });
        }
      }

      console.log('Dati della cronologia caricati con successo su Firestore.');
    } else {
      console.error('Pagina cronologia non trovata.');
    }
  } catch (error) {
    console.error('Errore durante il caricamento dei dati della cronologia:', error);
  }
};

// Popola Firestore automaticamente
populateFirestoreWithCronologia();

// Funzione per ottenere i dati dalla raccolta 'cronologia_cavour'
const getFromCollection = async () => {
  const querySnapshot = await getDocs(collection(db, 'cronologia_cavour'));
  return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
};

// ── Contatore riconoscimenti Plant.id per biglietto ─────────────────────────
// Ogni biglietto può fare al massimo PLANT_SCAN_LIMIT riconoscimenti.
// Il contatore è salvato nel campo `plantScans` del documento del biglietto
// (collezione 'biglietti'), così segue il codice e non il dispositivo.
const PLANT_SCAN_LIMIT = 50;

// Legge quanti riconoscimenti ha già fatto il biglietto. Fail-open a 0 in caso
// di errore, per non bloccare il visitatore se Firestore non risponde.
const getPlantScanCount = async (code) => {
  if (!code) return 0;
  try {
    const snap = await getDoc(doc(db, 'biglietti', code));
    if (!snap.exists()) return 0;
    return snap.data().plantScans || 0;
  } catch (e) {
    console.warn('Errore lettura contatore riconoscimenti:', e);
    return 0;
  }
};

// Incrementa atomicamente il contatore del biglietto (merge: crea il campo se assente).
const incrementPlantScanCount = async (code) => {
  if (!code) return;
  try {
    await setDoc(doc(db, 'biglietti', code), { plantScans: increment(1) }, { merge: true });
  } catch (e) {
    console.warn('Errore incremento contatore riconoscimenti:', e);
  }
};

// Esportiamo Firestore e le funzioni necessarie
export { db, getFromCollection, getPlantScanCount, incrementPlantScanCount, PLANT_SCAN_LIMIT };
