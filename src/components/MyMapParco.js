import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import axios from 'axios';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../FirebaseConfig';
import ModalAlbero from './ModalAlbero';

// Icone personalizzate
const castleIcon = L.icon({
  iconUrl: "/images/castle-marker.png",
  iconSize: [40, 40],
  iconAnchor: [20, 40],
  popupAnchor: [0, -40],
});

const visitorIcon = L.icon({
  iconUrl: "/images/visitor-marker.png",
  iconSize: [30, 30],
  iconAnchor: [15, 30],
  popupAnchor: [0, -30],
});

const treeIcon = L.icon({
  iconUrl: "/images/tree-marker.png",
  iconSize: [30, 30],
  iconAnchor: [15, 30],
  popupAnchor: [0, -30],
});

const MyMapParco = ({ currentLang }) => {
  const mapRef = useRef(null);
  const userMarkerRef = useRef(null);
  const treesLayerRef = useRef(null);
  const firstFixRef = useRef(true);       // centra la mappa solo al primo fix GPS
  const loadingTimerRef = useRef(null);   // fallback per togliere l'overlay di caricamento
  const [isLoading, setIsLoading] = useState(true);
  const [trees, setTrees] = useState([]);
  const [selectedTree, setSelectedTree] = useState(null);
  const [treeDetails, setTreeDetails] = useState(null);

  useEffect(() => {
    if (!mapRef.current) {
      // Centro di default (Castello di Cavour): evita la mappa vuota quando la
      // geolocalizzazione è negata o non disponibile.
      const DEFAULT_CENTER = [44.94966489416002, 7.773272699380522];
      const map = L.map('map-container').setView(DEFAULT_CENTER, 15);

      const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      });

      tileLayer.on('load', () => {
        setIsLoading(false);
      });
      tileLayer.addTo(map);

      // Fallback: se l'evento 'load' dei tile non scatta (rete lenta), togli
      // comunque l'overlay di caricamento dopo 5s per non lasciarlo bloccato.
      loadingTimerRef.current = setTimeout(() => setIsLoading(false), 5000);

      L.marker([44.94966489416002, 7.773272699380522], { icon: castleIcon })
        .addTo(map)
        .bindPopup('<b>Castello di Cavour</b><br>Parco storico di Cavour.');

      mapRef.current = map;
    }

    const fetchTrees = async () => {
      try {
        const treesCollection = collection(db, "alberi_parco");
        const querySnapshot = await getDocs(treesCollection);
        const treeData = querySnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
        }));
        setTrees(treeData);
      } catch (error) {
        console.error("Errore nel caricamento degli alberi da Firestore:", error);
      }
    };

    fetchTrees();

    let watchId = null;
    if (navigator.geolocation) {
      watchId = navigator.geolocation.watchPosition(updateUserPosition, onLocationError, {
        enableHighAccuracy: true,
        maximumAge: 30000,
        timeout: 10000,
      });
    }

    // Cleanup allo smontaggio: ferma il tracking, azzera il timer e distrugge la
    // mappa Leaflet (evita "Map container is already initialized" al rientro).
    return () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      if (loadingTimerRef.current) clearTimeout(loadingTimerRef.current);
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (trees.length > 0 && mapRef.current) {
      // Ripulisci i marker precedenti prima di ridisegnarli: evita i duplicati
      // che si impilavano ad ogni cambio lingua.
      if (treesLayerRef.current) {
        treesLayerRef.current.clearLayers();
      } else {
        treesLayerRef.current = L.layerGroup().addTo(mapRef.current);
      }

      trees.forEach(tree => {
        // Salta gli alberi senza coordinate valide (evita marker rotti)
        if (tree.latitudine == null || tree.longitudine == null) return;

        // Preleva i campi localizzati in base a currentLang
        const treeName = tree[`nome_${currentLang}`] || tree.nome;
        const treeDesc = tree[`descrizione_${currentLang}`] || tree.descrizione;
        const treeSlug = tree[`slug_${currentLang}`] || tree.slug;

        const marker = L.marker([tree.latitudine, tree.longitudine], { icon: treeIcon })
          .addTo(treesLayerRef.current);

        marker.bindPopup(`
          <b>${treeName}</b><br>
          ${treeDesc}<br>
          <button type="button" class="scopri-di-piu" data-tree-slug="${treeSlug}">
            🌱 ${currentLang === 'en' ? 'Read More' : 'Scopri di più'}
          </button>
        `);
        marker.on("popupopen", (e) => {
          setTimeout(() => {
            const popupElement = e.popup._contentNode;
            if (popupElement) {
              const button = popupElement.querySelector(".scopri-di-piu");
              if (button) {
                button.addEventListener("click", (event) => {
                  event.preventDefault();
                  const slug = button.getAttribute("data-tree-slug");
                  openTreeDetails(slug);
                });
              }
            }
          }, 100);
        });
      });

      setTimeout(() => {
        if (mapRef.current) {
          mapRef.current.invalidateSize();
          mapRef.current.eachLayer((layer) => {
            if (layer instanceof L.Marker && layer.redraw) {
              layer.redraw();
            }
          });
        }
      }, 500);
    }
  }, [trees, currentLang]);

  const openTreeDetails = async (treeSlug) => {
    try {
      const response = await axios.get(
        `https://francescor65.sg-host.com/wp-json/wp/v2/pages?slug=${treeSlug}&_embed`
      );
      if (response.data && response.data.length > 0) {
        const treeData = response.data[0];
        setTreeDetails(treeData);
        setSelectedTree({ nome: treeData.title.rendered });
      } else {
        console.error("Nessuna pagina trovata con lo slug:", treeSlug);
      }
    } catch (error) {
      console.error("Errore nel recupero dei dettagli della pagina:", error);
    }
  };

  const updateUserMarker = (latlng, accuracy = 10) => {
    const hereText = currentLang === 'en'
      ? `You are here. Accuracy: ${Math.round(accuracy)} m.`
      : `Sei qui. Precisione: ${Math.round(accuracy)} metri.`;
    if (!userMarkerRef.current) {
      userMarkerRef.current = L.marker(latlng, { icon: visitorIcon })
        .addTo(mapRef.current)
        .bindPopup(hereText);
    } else {
      userMarkerRef.current.setLatLng(latlng);
    }
  };

  const updateUserPosition = (position) => {
    const { latitude, longitude, accuracy } = position.coords;
    const newLatLng = [latitude, longitude];
    updateUserMarker(newLatLng, accuracy);
    // Centra la mappa sulla posizione dell'utente solo al PRIMO fix GPS,
    // così poi non "strappa" la vista mentre l'utente esplora la mappa.
    if (firstFixRef.current && mapRef.current) {
      firstFixRef.current = false;
      mapRef.current.setView(newLatLng, 15);
      setTimeout(() => mapRef.current && mapRef.current.invalidateSize(), 300);
    }
  };

  const onLocationError = (error) => {
    console.error("Errore nella geolocalizzazione:", error.message);
  };

  return (
    <div style={{ position: 'relative' }}>
      <div id="map-container"></div>
      {isLoading && (
        <div style={{
          position: 'absolute',
          top: 0, left: 0,
          width: '100%', height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(255,255,255,0.8)',
          zIndex: 1000,
        }}>
          <div>Loading map...</div>
        </div>
      )}
      {selectedTree && (
        <ModalAlbero
          tree={selectedTree}
          details={treeDetails}
          onClose={() => setSelectedTree(null)}
        />
      )}
    </div>
  );
};

export default MyMapParco;
