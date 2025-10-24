import React, { useState, useEffect, useRef } from 'react';
import { X, Search, Camera, ZapOff, Zap } from 'lucide-react';
import { Html5Qrcode } from 'html5-qrcode';

// --- Interfaces (Définition des types de données) ---
interface FoodItem {
    nom: string;
    kcal_100g: number;
    proteines_100g: number;
    glucides_100g: number;
    lipides_100g: number;
    fibres_100g?: number;
    sodium_100mg?: number;
    potassium_100mg?: number;
    source_type?: 'off';
    source_id?: string;
}

interface FoodSearchModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSelectFood: (food: FoodItem, quantite_g: number, tag_moment?: string) => void;
}

// --- Composant Principal ---
export function FoodSearchModal({ isOpen, onClose, onSelectFood }: FoodSearchModalProps) {
    // --- États (useState) ---
    const [searchTerm, setSearchTerm] = useState('');
    const [suggestions, setSuggestions] = useState<FoodItem[]>([]);
    const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
    const [quantity, setQuantity] = useState(100);
    const [tagMoment, setTagMoment] = useState('');
    const [isScanning, setIsScanning] = useState(false);
    const [scannerError, setScannerError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [searchError, setSearchError] = useState('');
    const [isFlashOn, setIsFlashOn] = useState(false);

    // --- Références (useRef) ---
    const searchInputRef = useRef<HTMLInputElement>(null);
    const scannerRef = useRef<Html5Qrcode | null>(null);
    const scannerElementId = 'barcode-scanner';

    // --- Fonction stopScanner ---
    const stopScanner = async () => {
        if (scannerRef.current && scannerRef.current.isScanning) {
            try {
                const track = (scannerRef.current.getRunningTrack() as any)?.getTracks()?.[0];
                if (track && track.getCapabilities().torch) {
                    await track.applyConstraints({ advanced: [{ torch: false }] });
                }
                await scannerRef.current.stop();
                console.log("Scanner arrêté.");
            } catch (err) {
                console.error("Erreur lors de l'arrêt du scanner:", err);
            }
        }
        setIsScanning(false);
        setScannerError('');
        setIsFlashOn(false);
    };

    // --- Effets (useEffect) ---

    useEffect(() => {
        return () => {
            if (scannerRef.current) {
                stopScanner();
            }
        };
    }, []);

    useEffect(() => {
        if (!isOpen) {
            stopScanner();
        }
    }, [isOpen]);

    useEffect(() => {
        const startScannerLogic = async () => {
            if (!document.getElementById(scannerElementId)) {
                console.error("L'élément de rendu du scanner est introuvable.");
                setScannerError("L'élément de rendu du scanner est introuvable.");
                return;
            }

            try {
                if (!scannerRef.current) {
                    scannerRef.current = new Html5Qrcode(scannerElementId, { verbose: false });
                }

                const cameras = await Html5Qrcode.getCameras();
                if (cameras && cameras.length) {
                    const config = { fps: 10, qrbox: { width: 250, height: 250 }, aspectRatio: 1.0 };
                    await scannerRef.current.start(
                        { facingMode: "environment" },
                        config,
                        (decodedText) => {
                           if(isScanning){
                               handleBarcodeScanned(decodedText);
                           }
                        },
                        (errorMessage) => { /* Ignore */ }
                    );
                } else {
                    setScannerError("Aucune caméra détectée.");
                    setIsScanning(false);
                }
            } catch (err: any) {
                console.error('Erreur au démarrage du scanner:', err);
                setScannerError(`Impossible d'accéder à la caméra: ${err.message || 'Vérifiez les permissions.'}`);
                setIsScanning(false);
            }
        };

        if (isScanning) {
            startScannerLogic();
        }
    }, [isScanning]);

    // Effet pour la recherche texte avec debounce
    useEffect(() => {
        if (searchTerm.length < 2) {
            setSuggestions([]);
            setSearchError('');
            return;
        }

        const handler = setTimeout(() => {
            searchFoodOnOFF(searchTerm);
        }, 300);

        return () => {
            clearTimeout(handler);
        };
    }, [searchTerm]);


    // --- Logique Recherche Texte sur Open Food Facts ---
    const searchFoodOnOFF = async (term: string) => {
        setIsLoading(true);
        setSearchError('');
        setSuggestions([]);
        try {
            const response = await fetch(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${term}&search_simple=1&action=process&json=1&page_size=20`);
            if (!response.ok) throw new Error('Erreur réseau.');
            const data = await response.json();

            if (data.products && data.products.length > 0) {
                const mappedProducts: FoodItem[] = data.products
                    .filter((p: any) => p.product_name_fr || p.product_name)
                    .map((p: any) => ({
                        nom: p.product_name_fr || p.product_name,
                        kcal_100g: p.nutriments['energy-kcal_100g'] || 0,
                        proteines_100g: p.nutriments.proteins_100g || 0,
                        glucides_100g: p.nutriments.carbohydrates_100g || 0,
                        lipides_100g: p.nutriments.fat_100g || 0,
                        source_type: 'off',
                        source_id: p.code,
                    }));
                mappedProducts.sort((a, b) => a.nom.localeCompare(b.nom));
                setSuggestions(mappedProducts);
            } else {
                setSearchError('Aucun produit trouvé.');
            }
        } catch (error) {
            console.error("Erreur de recherche:", error);
            setSearchError('Une erreur est survenue.');
        } finally {
            setIsLoading(false);
        }
    };

    // --- Logique Scanner ---
    const handleStartScanning = () => {
        setSearchTerm('');
        setSuggestions([]);
        setSearchError('');
        setIsScanning(true);
    };

    const handleBarcodeScanned = async (barcode: string) => {
        await stopScanner();
        setIsLoading(true);
        try {
            const response = await fetch(`https://world.openfoodfacts.org/api/v0/product/${barcode}.json`);
            if (!response.ok) throw new Error(`Erreur réseau: ${response.statusText}`);
            const data = await response.json();

            if (data.status === 1 && data.product) {
                const p = data.product;
                const food: FoodItem = {
                    nom: p.product_name_fr || p.product_name || 'Produit sans nom',
                    kcal_100g: p.nutriments['energy-kcal_100g'] || 0,
                    proteines_100g: p.nutriments.proteins_100g || 0,
                    glucides_100g: p.nutriments.carbohydrates_100g || 0,
                    lipides_100g: p.nutriments.fat_100g || 0,
                    source_type: 'off',
                    source_id: barcode,
                };
                handleSelectFood(food);
            } else {
                alert('Produit non trouvé.');
            }
        } catch (error: any) {
            alert(`Erreur: ${error.message}`);
        } finally {
            setIsLoading(false);
        }
    };

    const toggleFlash = async () => {
        if (scannerRef.current && scannerRef.current.isScanning) {
            try {
                const track = (scannerRef.current.getRunningTrack() as any)?.getTracks()?.[0];
                if (track && track.getCapabilities().torch) {
                    await track.applyConstraints({ advanced: [{ torch: !isFlashOn }] });
                    setIsFlashOn(!isFlashOn);
                } else {
                    console.warn("Le flash n'est pas supporté.");
                }
            } catch (err) {
                console.error("Erreur du flash:", err);
            }
        }
    };

    // --- Logique Sélection & Confirmation ---
    const handleSelectFood = (food: FoodItem) => {
        setSelectedFood(food);
        setSearchTerm('');
        setSuggestions([]);
    };

    const handleConfirmSelection = () => {
        if (selectedFood && quantity > 0) {
            onSelectFood(selectedFood, quantity, tagMoment || undefined);
            setSelectedFood(null);
            setQuantity(100);
            setTagMoment('');
            onClose();
        }
    };

    const handleBack = () => {
        setSelectedFood(null);
        setQuantity(100);
        setTagMoment('');
    };

    // --- Calcul Macros ---
    const calculateMacros = (food: FoodItem | null, qty: number) => {
        if (!food || qty <= 0) return { kcal: 0, proteines: 0, glucides: 0, lipides: 0 };
        const ratio = qty / 100;
        return {
            kcal: Math.round(food.kcal_100g * ratio),
            proteines: Math.round(food.proteines_100g * ratio * 10) / 10,
            glucides: Math.round(food.glucides_100g * ratio * 10) / 10,
            lipides: Math.round(food.lipides_100g * ratio * 10) / 10,
        };
    };

    // --- Rendu JSX ---
    if (!isOpen) return null;

    // *** AMÉLIORATION COULEURS : Classes pour le thème ***
    const theme = {
        bg: 'bg-white dark:bg-gray-800',
        text: 'text-gray-900 dark:text-gray-100',
        textMuted: 'text-gray-500 dark:text-gray-400',
        border: 'border-gray-200 dark:border-gray-700',
        inputBg: 'bg-gray-100 dark:bg-gray-700',
        cardBg: 'bg-white dark:bg-gray-700',
        cardHover: 'hover:bg-gray-50 dark:hover:bg-gray-600/50',
        primaryButton: 'bg-blue-600 hover:bg-blue-700 text-white',
        secondaryButton: 'bg-gray-200 hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600',
    };

    return (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex justify-center items-center z-50 p-4">
            <div className={`${theme.bg} rounded-lg shadow-xl w-full max-w-md max-h-[90vh] flex flex-col`}>
                {/* Header */}
                <div className={`flex items-center justify-between p-4 border-b ${theme.border}`}>
                    <button onClick={() => { if (isScanning) { stopScanner(); } else if (selectedFood) { handleBack(); } else { onClose(); }}} className={`p-2 rounded-lg ${theme.secondaryButton}`}>
                        <X className="w-6 h-6" />
                    </button>
                    {!selectedFood ? (
                        <div className="flex-grow mx-4"><div className="relative"><Search className={`absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 ${theme.textMuted}`} /><input ref={searchInputRef} type="text" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Rechercher un aliment..." className={`w-full pl-10 pr-4 py-2 border rounded-lg ${theme.inputBg} ${theme.border} ${theme.text} focus:outline-none focus:ring-2 focus:ring-blue-500`}/></div></div>
                    ) : (
                        <h2 className={`text-xl font-semibold truncate ${theme.text}`}>{selectedFood.nom}</h2>
                    )}
                    <button onClick={isScanning ? stopScanner : handleStartScanning} className={`p-3 rounded-lg ${isScanning ? 'bg-red-100 dark:bg-red-900/40 text-red-500' : 'bg-blue-100 dark:bg-blue-900/40 text-blue-500'}`}>
                        {isScanning ? <ZapOff className="w-6 h-6" /> : <Camera className="w-6 h-6" />}
                    </button>
                </div>

                {/* Contenu principal */}
                <div className="flex-grow overflow-y-auto p-4">
                    {!selectedFood ? (
                        <>
                            {isScanning && (
                                <div className="flex flex-col items-center justify-center h-full text-center">
                                    <div id={scannerElementId} className="w-full max-w-xs aspect-square border-2 border-dashed border-gray-400 dark:border-gray-600 rounded-lg overflow-hidden mb-4"></div>
                                    <p className={theme.textMuted}>Placez le code-barres dans le cadre.</p>
                                    <button onClick={toggleFlash} className={`mt-4 p-3 rounded-full ${isFlashOn ? 'bg-yellow-400 text-black' : theme.secondaryButton}`}>
                                        {isFlashOn ? <Zap className="w-6 h-6" /> : <ZapOff className="w-6 h-6" />}
                                    </button>
                                    {scannerError && <p className="text-red-500 mt-2">{scannerError}</p>}
                                </div>
                            )}
                            {!isScanning && (
                                <>
                                    {isLoading && <div className={`text-center p-8 ${theme.textMuted}`}>Chargement...</div>}
                                    {searchError && <div className="text-center p-8 text-red-500">{searchError}</div>}
                                    {!isLoading && !searchError && suggestions.length === 0 && searchTerm.length < 2 && (
                                        <div className={`text-center p-8 ${theme.textMuted}`}>Entrez au moins 2 caractères.</div>
                                    )}
                                    <div className="space-y-3">
                                        {suggestions.map((food, idx) => (
                                            <div key={food.source_id || idx} className={`${theme.cardBg} p-4 rounded-lg border ${theme.border} cursor-pointer ${theme.cardHover} transition-colors`} onClick={() => handleSelectFood(food)}>
                                                <h3 className={`font-semibold ${theme.text}`}>{food.nom}</h3>
                                                <p className={`text-sm ${theme.textMuted}`}>{Math.round(food.kcal_100g)} kcal | P: {food.proteines_100g}g | G: {food.glucides_100g}g | L: {food.lipides_100g}g</p>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}
                        </>
                    ) : (
                        <div className="space-y-4">
                            <div className={`p-4 rounded-lg bg-gray-100 dark:bg-gray-900/50`}>
                                <h3 className={`font-semibold mb-2 ${theme.text}`}>Pour 100g</h3>
                                <div className={`grid grid-cols-2 gap-2 text-sm ${theme.textMuted}`}><p>Calories: {Math.round(selectedFood.kcal_100g)} kcal</p><p>Protéines: {selectedFood.proteines_100g} g</p><p>Glucides: {selectedFood.glucides_100g} g</p><p>Lipides: {selectedFood.lipides_100g} g</p></div>
                            </div>
                            <div>
                                <label className={`block text-sm font-medium mb-1 ${theme.text}`}>Quantité (g)</label>
                                <input type="number" value={quantity} onChange={(e) => setQuantity(Math.max(0, Number(e.target.value)))} className={`w-full px-3 py-2 border rounded-lg ${theme.inputBg} ${theme.border} ${theme.text} focus:outline-none focus:ring-2 focus:ring-blue-500`} />
                            </div>
                            <div>
                                <label className={`block text-sm font-medium mb-1 ${theme.text}`}>Moment</label>
                                <select value={tagMoment} onChange={(e) => setTagMoment(e.target.value)} className={`w-full px-3 py-2 border rounded-lg ${theme.inputBg} ${theme.border} ${theme.text} focus:outline-none focus:ring-2 focus:ring-blue-500`}>
                                    <option value="">Sélectionner...</option><option value="Pré-Entraînement">Pré-Entraînement</option><option value="Post-Entraînement">Post-Entraînement</option><option value="Petit déjeuner">Petit déjeuner</option><option value="Déjeuner">Déjeuner</option><option value="Dîner">Dîner</option><option value="Collation">Collation</option><option value="Pré-Sommeil">Pré-Sommeil</option><option value="Autres">Autres</option>
                                </select>
                            </div>
                            <div className="p-4 bg-blue-50 dark:bg-blue-900/30 rounded-lg">
                                <h3 className="font-semibold mb-2 text-blue-800 dark:text-blue-200">Apport pour {quantity}g</h3>
                                <div className="grid grid-cols-2 gap-2 text-sm text-blue-700 dark:text-blue-300"><p>Calories: {calculateMacros(selectedFood, quantity).kcal} kcal</p><p>Protéines: {calculateMacros(selectedFood, quantity).proteines} g</p><p>Glucides: {calculateMacros(selectedFood, quantity).glucides} g</p><p>Lipides: {calculateMacros(selectedFood, quantity).lipides} g</p></div>
                            </div>
                            <div className={`pt-4`}>
                                <button onClick={handleConfirmSelection} className={`w-full py-3 rounded-lg font-semibold transition-colors ${theme.primaryButton}`}>Ajouter au journal</button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
